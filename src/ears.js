// Listens to the microphone and cuts out short pieces of speech. The sound stays
// in memory, goes to the speech model on this computer, and is then dropped.
export const RATE = 16000;
const STEP = RATE / 50;                                  // 20 ms
const CUT = { quietest: 0.006, over: 3, begin: 3, before: 15, pause: 12, silence: 24, shortest: 7, longest: 180 };   // in steps
const LONGEST_COMMAND = 125;                             // also in steps
// While the game plays music, only the sound above 1.5 kHz decides whether someone speaks: words are strong
// there and the music, on purpose, is not. Measured with src/music.js: 15 dB more music before words get lost.
// Those sounds come late in a word like "pause", so more of what came before is kept, without the bass and drums.
// It goes on for a second after the music: a wireless speaker is late, and a room rings. A paused game took that for "let's go".
const MUSIC = { above: 1500, quietest: 0.002, over: 2.5, up: 0.02, down: 0.05, before: 30, bass: 250, after: 50 };

// keeps only what is higher than `hz`
class Above {
  constructor(hz, sharp){
    const w = 2 * Math.PI * hz / RATE, a = Math.sin(w) / 2 / sharp, c = Math.cos(w);
    this.gain = (1 + c) / 2 / (1 + a); this.one = 2 * c / (1 + a); this.two = (a - 1) / (1 + a);
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  pass(x){
    const y = this.gain * (x - 2 * this.x1 + this.x2) + this.one * this.y1 + this.two * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
const steep = hz => [new Above(hz, .541), new Above(hz, 1.307)];

export class Cutter {
  constructor(cut = CUT){ this.cut = cut; this.floor = 0.004; this.highFloor = 0.001; this.high = steep(MUSIC.above); this.bass = steep(MUSIC.bass); this.near = 0; this.drop(); }
  drop(){ this.steps = []; this.voiced = 0; this.quiet = 0; this.run = 0; this.talking = false; }
  // Someone is in the middle of a word. The game's own beeps are shorter than a word, or too low to be noticed during
  // music. Noise that lasts longer than any command is cheering.
  get word(){ return this.talking && (this.near > 0 || this.voiced >= this.cut.shortest) && this.steps.length < LONGEST_COMMAND; }
  // Takes 20 ms of sound, and whether the game plays music. Returns { early: sound } at a short pause, so that recognizing can start,
  // then { whole: sound } when it stays quiet, or { whole: null } when they go on; otherwise null.
  add(step, music = false){
    const C = this.cut;
    this.near = music ? MUSIC.after : Math.max(0, this.near - 1); music = this.near > 0;
    let sum = 0, high = 0;
    for (const v of step){ sum += v * v; const h = this.high[1].pass(this.high[0].pass(v)); high += h * h; }
    const all = Math.sqrt(sum / step.length), above = Math.sqrt(high / step.length), level = music ? above : all;
    const loud = music ? above > Math.max(MUSIC.quietest, this.highFloor * MUSIC.over) : all > Math.max(C.quietest, this.floor * C.over);
    this.level = music ? above * 3 : all;                       // for the meter: about as lively either way
    this.steps.push(music ? step.map(v => this.bass[1].pass(this.bass[0].pass(v))) : step);
    if (!this.talking){
      // the room's own noise. Music has a beat, so it is followed more evenly than a fan.
      if (!music) this.floor += (all - this.floor) * (all < this.floor ? 0.2 : 0.01);
      this.highFloor += (above - this.highFloor) * (above < this.highFloor ? MUSIC.down : MUSIC.up);
      this.run = loud ? this.run + 1 : 0;
      if (this.run >= C.begin){ this.talking = true; this.voiced = this.run; this.quiet = 0; this.sum = 0; }
      else while (this.steps.length > (music ? MUSIC.before : C.before)) this.steps.shift();
      return null;
    }
    const paused = this.quiet >= C.pause && this.voiced >= C.shortest;
    this.sum += level;
    if (loud){ this.voiced++; this.quiet = 0; } else this.quiet++;
    if (this.steps.length > C.longest){                                            // music or a long talk, not a command
      const long = this.sum / this.steps.length / 2;
      if (music) this.highFloor = Math.max(this.highFloor, long); else this.floor = Math.max(this.floor, long);
      this.drop();
      return paused ? { whole: null } : null;
    }
    if (loud) return paused ? { whole: null } : null;
    if (this.voiced >= C.shortest && this.quiet === C.pause) return { early: this.#piece() };
    if (this.quiet < C.silence) return null;
    const news = paused ? { whole: this.#piece() } : null;
    this.drop();
    return news;
  }
  #piece(){
    const pcm = new Float32Array(this.steps.length * STEP);
    this.steps.forEach((s, i) => pcm.set(s, i * STEP));
    let top = 0; for (const v of pcm) top = Math.max(top, Math.abs(v));
    return top ? pcm.map(v => v * 0.7 / top) : pcm;
  }
}

export class Ears {
  // deaf(): true while the game itself is talking, so it never obeys its own voice.
  // music(): true while the game plays music.
  // onSpeech(early, whole): whole is a promise of all the sound, or null if they were not finished
  constructor({ onSpeech, deaf, music = () => false }){ Object.assign(this, { onSpeech, deaf, music }); this.cutter = new Cutter(); this.level = 0; }
  // Made once, before the microphone is switched on, and kept. Making it while the microphone is on blocked the page
  // for 3.4 seconds on a Mac, each time the camera was turned on.
  static #audio = null;
  static prepare(){
    return Ears.#audio ??= (async () => {
      const audio = new AudioContext({ sampleRate: RATE });
      await audio.audioWorklet.addModule(new URL('./ear-worklet.js', import.meta.url)); return audio;
    })().catch(problem => { Ears.#audio = null; throw problem; });
  }
  async open(stream){
    this.stream = stream;
    this.audio = await Ears.prepare();
    if (!this.stream) return;                                                      // closed again meanwhile
    const tap = this.tap = new AudioWorkletNode(this.audio, 'tap', { numberOfOutputs: 0, processorOptions: { step: STEP } });
    tap.port.onmessage = ({ data }) => {
      if (this.deaf()){ this.cutter.drop(); this.level = 0; this.settle?.(null); return; }
      const news = this.cutter.add(data, this.music());
      this.level = this.cutter.level;
      if (news?.early) this.onSpeech(news.early, new Promise(settle => { this.settle = settle; }));
      else if (news) this.settle(news.whole);
    };
    this.source = this.audio.createMediaStreamSource(stream); this.source.connect(tap);
    await this.audio.resume();
  }
  close(){
    this.settle?.(null); this.stream?.getTracks().forEach(t => t.stop());
    this.source?.disconnect(); if (this.tap) this.tap.port.onmessage = null;
    this.audio?.suspend(); this.stream = this.audio = null;
  }
}
