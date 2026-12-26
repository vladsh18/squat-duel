// Listens to the microphone and cuts out short pieces of speech. The sound stays
// in memory, goes to the speech model on this computer, and is then dropped.
export const RATE = 16000;
const STEP = RATE / 50;                                  // 20 ms
const CUT = { quietest: 0.006, over: 3, begin: 3, before: 15, pause: 12, silence: 24, shortest: 7, longest: 180 };   // in steps

export class Cutter {
  constructor(cut = CUT){ this.cut = cut; this.floor = 0.004; this.drop(); }
  drop(){ this.steps = []; this.voiced = 0; this.quiet = 0; this.run = 0; this.talking = false; }
  // Takes 20 ms of sound. Returns { early: sound } at a short pause, so that recognizing can start,
  // then { whole: sound } when it stays quiet, or { whole: null } when they go on; otherwise null.
  add(step){
    const C = this.cut;
    let sum = 0; for (const v of step) sum += v * v;
    const level = Math.sqrt(sum / step.length), loud = level > Math.max(C.quietest, this.floor * C.over);
    this.level = level;
    this.steps.push(step);
    if (!this.talking){
      this.floor += (level - this.floor) * (level < this.floor ? 0.2 : 0.01);      // the room's own noise
      this.run = loud ? this.run + 1 : 0;
      if (this.run >= C.begin){ this.talking = true; this.voiced = this.run; this.quiet = 0; this.sum = 0; }
      else if (this.steps.length > C.before) this.steps.shift();
      return null;
    }
    const paused = this.quiet >= C.pause && this.voiced >= C.shortest;
    this.sum += level;
    if (loud){ this.voiced++; this.quiet = 0; } else this.quiet++;
    if (this.steps.length > C.longest){                                            // music or a long talk, not a command
      this.floor = Math.max(this.floor, this.sum / this.steps.length / 2); this.drop();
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
  // onSpeech(early, whole): whole is a promise of all the sound, or null if they were not finished
  constructor({ onSpeech, deaf }){ Object.assign(this, { onSpeech, deaf }); this.cutter = new Cutter(); this.level = 0; }
  async open(stream){
    this.stream = stream;
    this.audio = new AudioContext({ sampleRate: RATE });
    await this.audio.audioWorklet.addModule(new URL('./ear-worklet.js', import.meta.url));
    const tap = new AudioWorkletNode(this.audio, 'tap', { numberOfOutputs: 0, processorOptions: { step: STEP } });
    tap.port.onmessage = ({ data }) => {
      if (this.deaf()){ this.cutter.drop(); this.level = 0; this.settle?.(null); return; }
      const news = this.cutter.add(data);
      this.level = this.cutter.level;
      if (news?.early) this.onSpeech(news.early, new Promise(settle => { this.settle = settle; }));
      else if (news) this.settle(news.whole);
    };
    this.audio.createMediaStreamSource(stream).connect(tap);
    await this.audio.resume();
  }
  close(){ this.settle?.(null); this.stream?.getTracks().forEach(t => t.stop()); this.audio?.close(); this.stream = this.audio = null; }
}
