// The music of a round, written down here as notes and played on the spot: no audio files.
//
// 96 beats a minute, so a bar takes exactly 2.5 seconds: every round is a whole number of bars,
// and its last ten seconds are one four-bar phrase that leads home. Two beats are one squat:
// the drum is down, the snap is up. That is 1.25 s, a touch quicker than most people squat.
//
// It is in C and never uses F, because the sounds in sound.js (B, F sharp, and C D E G A for the
// score) all fit those chords. The microphone hears it too: the band stays below and above the
// 1 to 4 kHz where words are told apart, and steps back while the game speaks.
export const BEAT = 60 / 96, BAR = 4 * BEAT, STEP = BEAT / 4;
export const LEVELS = ['off', 'low', 'normal'];
const LOUD = { off: 0, low: .32, normal: 1 };
const LIFT = 4;                                       // bars: the last ten seconds
const SWING = STEP * .14;                             // every second step comes a little late

/* ------------------------------ the score ------------------------------ */
const NAMES = { C: 0, D: 2, E: 4, 'F#': 6, G: 7, A: 9, B: 11 };
export const pitch = note => { const [, name, octave] = /^([A-G]#?)(\d)$/.exec(note); return 440 * 2 ** ((NAMES[name] - 9) / 12 + Number(octave) - 4); };

// bass note, the fifth above or below it, and the hand
export const CHORDS = {
  C:  ['C3', 'G2', 'B3 D4 E4 G4'],  Am: ['A2', 'E2', 'B3 C4 E4 G4'],  Em: ['E2', 'B2', 'A3 B3 D4 G4'],
  G:  ['G2', 'D3', 'B3 D4 E4 A4'],  D:  ['D3', 'A2', 'A3 C4 E4 F#4'], Gs: ['G2', 'D3', 'A3 C4 D4 G4'],
};
// Three tunes that belong together. Melodies are [step, note, length in steps], 16 steps to a bar:
// a short phrase over two bars, then two bars of rest. hand, bass, drum: where they fall in one bar.
export const TUNES = [
  { verse: 'C Am Em G', answer: 'Am D Em Gs', lift: 'C D Em Gs',
    hand: [[0, 5], [6, 3], [11, 2]], bass: [[0, 3, 0], [7, 1, 1], [8, 2.4, 0], [14, 1.6, 1]], drum: [[6, 1], [7, 1], [14, 0], [15, 1]],
    sing: { verse: [[2, 'G4', 2], [4, 'A4', 2], [6, 'C5', 3], [10, 'E5', 5], [18, 'D5', 2], [20, 'C5', 3], [24, 'A4', 6]],
            answer: [[4, 'E5', 3], [8, 'D5', 2], [10, 'C5', 4], [22, 'A4', 2], [24, 'D5', 6]],
            lift: [[0, 'E5', 3], [3, 'G4', 3], [6, 'C5', 6], [16, 'E5', 3], [19, 'D5', 3], [22, 'A4', 6], [34, 'B4', 2], [36, 'D5', 2], [38, 'E5', 8], [56, 'D5', 7]] } },
  { verse: 'C Em Am G', answer: 'Em Am D Gs', lift: 'Em Am D Gs',
    hand: [[2, 2], [6, 2], [10, 2], [14, 1.5]], bass: [[0, 1.8, 0], [3, 1, 0], [6, 1.6, 1], [10, 2, 0], [14, 1.4, 1]], drum: [[3, 1], [10, 0], [11, 1]],
    sing: { verse: [[0, 'E5', 3], [3, 'D5', 2], [6, 'G4', 5], [20, 'B4', 2], [22, 'D5', 7]],
            answer: [[6, 'G4', 2], [8, 'B4', 2], [10, 'D5', 4], [18, 'E5', 2], [20, 'D5', 2], [22, 'C5', 6]],
            lift: [[0, 'B4', 3], [3, 'D5', 3], [6, 'G5', 6], [16, 'E5', 3], [19, 'D5', 3], [22, 'C5', 6], [32, 'D5', 3], [35, 'E5', 3], [38, 'A4', 6], [56, 'D5', 7]] } },
  { verse: 'Am Em C G', answer: 'Am D C Gs', lift: 'Am D Em Gs',
    hand: [[0, 2.5], [3, 2.5], [6, 4], [12, 3]], bass: [[0, 2.4, 0], [6, 1.6, 0], [8, 2.4, 1], [11, 1, 1], [14, 1.6, 0]], drum: [[4, 0], [6, 1], [12, 0], [14, 1], [15, 1]],
    sing: { verse: [[3, 'A4', 3], [6, 'C5', 3], [10, 'D5', 2], [12, 'E5', 4], [22, 'G5', 3], [26, 'D5', 5]],
            answer: [[0, 'C5', 3], [6, 'E5', 3], [10, 'A4', 5], [22, 'E5', 3], [26, 'D5', 6]],
            lift: [[0, 'C5', 3], [3, 'D5', 3], [6, 'E5', 6], [18, 'E5', 2], [20, 'A5', 6], [32, 'G5', 5], [38, 'E5', 2], [40, 'D5', 6], [56, 'D5', 7]] } },
];
const BREATH = { chords: 'C Am C G', sing: [[8, 'G4', 4], [24, 'E5', 7]] };       // only a few drums, to come back fresh
const ORDER = ['verse', 'answer', 'verse', 'breath', 'answer', 'verse', 'answer', 'breath'];

// The bars of one round. turn: how many rounds were played, so the next one has another tune.
export function plan(secs, turn = 0){
  const bars = Math.max(1, Math.round(secs / BAR)), tune = turn % TUNES.length;
  const before = Math.max(0, bars - LIFT), short = (4 - before % 4) % 4;            // a short round starts in the middle of a part
  return Array.from({ length: bars }, (_, i) => {
    const lift = i >= before, at = lift ? i - before + LIFT - Math.min(bars, LIFT) : i + short;
    const nth = Math.floor(at / 4), part = lift ? 'lift' : ORDER[(nth + (Math.floor(turn / 3) % 2 && before > 4 ? 1 : 0)) % ORDER.length];
    const chords = (part === 'breath' ? BREATH.chords : TUNES[tune][part]).split(' ');
    return { part, tune, bar: at % 4, nth, chord: chords[at % 4], next: chords[at % 4 + 1] ?? 'C' };
  });
}
// always the same "random" number for the same place, so a round can be picked up in the middle
const chance = (...seeds) => { let n = 7; for (const s of seeds) n = Math.imul(n ^ s + 0x9e37, 0x5bd1e995) ^ n >>> 13; return (n >>> 0) / 2 ** 32; };

// The notes of one bar: { who, at: seconds into the bar, note, long: seconds, loud }
export function notesOf({ part, tune, bar, nth, chord }, i = 0, turn = 0){
  const list = [], T = TUNES[tune], lift = part === 'lift', calm = part === 'breath', last = lift && bar === 3, turnaround = bar === 3 && !lift;
  const luck = (step, k) => chance(turn, i, step, k);
  const add = (who, step, loud, note, long = 1) =>
    list.push({ who, at: step * STEP + (step % 2 ? SWING : 0) + luck(step, 1) * .006, note, long: long * STEP, loud: loud * (.9 + luck(step, 2) * .2) });
  const [root, fifth, hand] = CHORDS[chord], keys = hand.split(' ');

  for (const s of calm ? [0] : lift ? [0, 4, 8, ...last ? [] : [12]] : luck(0, 3) < .35 ? [0, 7, 8] : [0, 8]) add('kick', s, lift && s % 8 ? .7 : s === 7 ? .45 : 1);
  if (!calm || bar > 1) for (const s of [4, 12]) add('snap', s, lift ? 1.15 : .75);
  for (let s = calm || last ? 2 : 0; s < 16; s += calm || last ? 2 : 1) add('shaker', s, [.55, .22, 1, .32][s % 4] * (lift ? 1.3 : calm ? .7 : 1));
  for (const [s, high] of turnaround ? [[10, 1], [12, 0], [13, 1], [14, 0], [15, 1]] : T.drum) if (luck(s, 4) < .85) add('hand', s, .8, high ? 'D4' : 'A3');

  if (calm) add('bass', 0, .8, root, 12);
  else for (const [s, long, up] of T.bass) if (!last || s < 9) add('bass', s, up ? .75 : 1, up ? fifth : root, long);
  // the keys leave gaps now and then, like someone who listens to the others
  for (const [k, [s, long]] of (calm ? [[0, 12]] : last ? [[0, 6], [8, 7]] : T.hand).entries())
    if (!k || lift || luck(s, 5) < .8) keys.forEach((n, j) => add('keys', s + j * .06, (k ? .72 : 1) * (j === 3 ? 1.1 : .9) * (lift ? 1.2 : 1), n, long));
  if (lift || calm) keys.forEach(n => add('pad', 0, lift ? 1.3 : 1, n, 16));

  const song = calm ? BREATH.sing : T.sing[part], again = nth > 1 && !calm && !lift;        // the second time only half of it
  for (const [s, note, long] of song) if (Math.floor(s / 16) === bar && !(again && bar === nth % 2)) add('sing', s % 16, (s % 16 % 4 ? .85 : 1) * (lift ? 1.2 : 1), note, long);
  return list.sort((a, b) => a.at - b.at);
}
// How it stops. home: the round is over, a warm last chord under the closing sound. open: a tie, so not finished yet.
const ENDS = { home: ['C3', 'G3 B3 D4 E4 G4', 2], open: ['G2', 'A3 C4 D4 G4', 1.1] };
export const ending = kind => {
  const [root, hand, long] = ENDS[kind];
  return [{ who: 'kick', at: 0, loud: .8 }, { who: 'bass', at: 0, note: root, long: long * .7, loud: .9, ring: .2 },
    ...hand.split(' ').flatMap((note, j) => [{ who: 'keys', at: j * .028, note, long, loud: 1, ring: .45 }, { who: 'pad', at: 0, note, long: long * .6, loud: 1, ring: .5 }])];
};

/* ------------------------------ the players ------------------------------ */
// How strong each overtone is. Few of them: soft, and little in the range of speech.
const WAVES = { bass: [1, .8, .45, .2, .08], keys: [1, .5, .24, .1, .05], pad: [1, .3, .12], sing: [1, .16, .05, .08] };
const PLACE = { hand: .35, keys: -.18, sing: .15, shaker: -.3 };

export class Band {
  constructor(audio, to){
    this.audio = audio; this.playing = new Set();
    const at = (type, frequency, gain = 0, Q = .7) => new BiquadFilterNode(audio, { type, frequency, gain, Q });
    this.out = new GainNode(audio);
    this.room = at('peaking', 2200, -8, .6);                                      // leaves the consonants to the people
    this.out.connect(this.room).connect(to);
    this.waves = Object.fromEntries(Object.entries(WAVES).map(([who, parts]) =>
      [who, audio.createPeriodicWave(new Float32Array(parts.length + 1), Float32Array.from([0, ...parts]), { disableNormalization: true })]));
    this.desk = Object.fromEntries(['kick', 'snap', 'shaker', 'hand', 'bass', 'keys', 'pad', 'sing'].map(who => {
      const input = PLACE[who] ? new StereoPannerNode(audio, { pan: PLACE[who] }) : new GainNode(audio);
      input.connect(this.out); return [who, input];
    }));
    // a quiet echo behind the melody
    const echo = new DelayNode(audio, { delayTime: 3 * STEP }), again = new GainNode(audio, { gain: .3 }), soft = at('lowpass', 1100), wet = new GainNode(audio, { gain: .22 });
    this.desk.sing.connect(echo); echo.connect(soft).connect(again).connect(echo); soft.connect(wet).connect(this.out);
    this.noise = new AudioBuffer({ length: audio.sampleRate / 2, sampleRate: audio.sampleRate });
    const hiss = this.noise.getChannelData(0); for (let i = 0; i < hiss.length; i++) hiss[i] = chance(i, 5) * 2 - 1;
  }
  // one sound: source -> filters -> its loudness over time -> the desk
  #sound(who, source, start, stop, shape, ...filters){
    const loud = new GainNode(this.audio, { gain: 0 });
    shape(loud.gain);
    [...filters, loud].reduce((from, to) => from.connect(to), source).connect(this.desk[who]);
    this.playing.add(source);
    source.onended = () => { this.playing.delete(source); loud.disconnect(); this.#clear(); };
    source.start(start); source.stop(stop);
  }
  #tone(who, wave, frequency, when, long, loud, { rise = .006, sink, rest = .25, slide }){
    const source = new OscillatorNode(this.audio, wave ? { periodicWave: wave, frequency } : { type: 'sine', frequency });
    if (slide){ source.frequency.setValueAtTime(frequency, when); source.frequency.exponentialRampToValueAtTime(slide[0], when + slide[1]); }
    this.#sound(who, source, when, when + long + rest * 5, gain => {
      gain.setValueAtTime(0, when); gain.linearRampToValueAtTime(loud, when + rise);
      if (sink) gain.setTargetAtTime(loud * sink[0], when + rise, sink[1]);
      gain.setTargetAtTime(0, when + Math.max(long, rise + .01), rest);
    });
  }
  #brush(who, when, loud, fade, ...filters){
    const source = new AudioBufferSourceNode(this.audio, { buffer: this.noise, loop: true, loopEnd: this.noise.duration });
    this.#sound(who, source, when, when + fade * 6, gain => {
      gain.setValueAtTime(0, when); gain.linearRampToValueAtTime(loud, when + .003); gain.setTargetAtTime(0, when + .004, fade);
    }, ...filters.map(([type, frequency, Q = .7]) => new BiquadFilterNode(this.audio, { type, frequency, Q })));
  }
  play({ who, note, long, loud, ring }, when){
    const hz = note && pitch(note), wave = this.waves[who];
    ({
      kick: () => this.#tone(who, null, 170, when, .05, .115 * loud, { rise: .003, rest: .06, slide: [58, .09] }),
      snap: () => { this.#brush(who, when, .04 * loud, .03, ['highpass', 8500], ['highpass', 8500]); this.#tone(who, null, 260, when, .012, .062 * loud, { rise: .002, rest: .035, slide: [190, .05] }); },
      shaker: () => this.#brush(who, when, .028 * loud, .018, ['highpass', 9000], ['highpass', 9000]),
      hand: () => this.#tone(who, null, hz * 1.12, when, .02, .05 * loud, { rise: .002, rest: .045, slide: [hz, .03] }),
      bass: () => this.#tone(who, wave, hz, when, long * .92, .036 * loud, { rise: .009, sink: [.6, .25], rest: ring ?? .035 }),
      keys: () => this.#tone(who, wave, hz, when, long * .9, .024 * loud, { rise: .005, sink: [.28, .35], rest: ring ?? .09 }),
      pad: () => this.#tone(who, wave, hz, when, long, .008 * loud, { rise: .35, rest: ring ?? .3 }),
      sing: () => this.#tone(who, wave, hz, when, long * .8, .046 * loud, { rise: .005, sink: [.18, .3], rest: .12 }),
    })[who]();
  }
  // quiet within `fade` seconds, then taken apart
  leave(fade){
    const now = this.audio.currentTime;
    this.out.gain.setTargetAtTime(0, now, fade / 4);
    for (const source of this.playing) source.stop(now + fade * 1.5);
    this.finish();
  }
  // no more notes: taken apart after the last one
  finish(){ this.over = true; this.#clear(); }
  #clear(){ if (this.over && !this.playing.size) setTimeout(() => this.room.disconnect(), 1500); }          // the echo fades first
}

/* ------------------------------ the evening ------------------------------ */
const AHEAD = 1.1;                                    // seconds written ahead: finding the players can hold up the page for a moment
const UNDER_VOICE = .38;                              // how far it steps back while the game speaks

export class Music {
  // audio(): the sound system, once the browser allows it. See Sound.wake.
  constructor(audio){
    this.audio = audio; this.level = 'normal'; this.now = null; this.until = 0;
    this.turn = Math.floor(Math.random() * TUNES.length * 2);                     // not the same tune first every evening
  }
  set(level){
    this.level = LEVELS.includes(level) ? level : 'normal';
    this.volume?.gain.setTargetAtTime(LOUD[this.level], this.audio().currentTime, .08);
    if (this.level === 'off') this.#stop(.3);
  }
  // whether any of it can be heard right now, the last chord included
  get playing(){ return !!this.now || performance.now() < this.until; }
  // Told on every picture, and whenever the phase changes, what the match is doing. The rest follows from that:
  // there is no clock of its own, so it cannot run on when the game does not.
  // at: seconds played of this round. of: its length. talking: the game is saying something.
  follow({ phase, at, of, talking }){
    const audio = this.audio();
    if (audio?.state !== 'running') return;
    this.#duck(talking);
    if (phase !== 'PLAY'){
      if (!this.now) return;
      this.#stop(phase === 'RESULT' || phase === 'COUNT' ? .12 : .5);
      if (phase === 'RESULT') this.#end('home'); else if (phase === 'COUNT') this.#end('open');
      return;
    }
    if (this.now && Math.abs(audio.currentTime - this.now.from - at) > .3) this.#stop(.15);          // lost its place
    if (!this.now && this.level !== 'off' && of - at > .5){
      this.#stopTaste();
      if (at < .5) this.turn++;                       // going on after a pause keeps the tune
      this.now = { band: this.#band(), from: audio.currentTime + .03 - at, bars: plan(of, this.turn), next: Math.floor(at / BAR) };
    }
    if (this.now) this.#write();
  }
  // One bar and a chord, to hear how loud it is now.
  taste(){
    if (this.now || this.level === 'off' || this.audio()?.state !== 'running') return;
    this.#stopTaste();
    this.tasting = this.#band();
    const from = this.audio().currentTime + .12;
    for (const note of notesOf(plan(30, this.turn)[3])) this.tasting.play(note, from + note.at);
    this.#end('home', this.tasting, from + BAR);
  }
  #stopTaste(){ this.tasting?.leave(.15); this.tasting = null; }

  #band(){
    const audio = this.audio();
    if (!this.volume){
      this.volume = new GainNode(audio, { gain: LOUD[this.level] }); this.under = new GainNode(audio, { gain: this.ducked ? UNDER_VOICE : 1 });
      this.under.connect(this.volume).connect(audio.destination);
    }
    return new Band(audio, this.under);
  }
  #duck(talking){
    if (talking === this.ducked) return;
    this.ducked = talking;
    this.under?.gain.setTargetAtTime(talking ? UNDER_VOICE : 1, this.audio().currentTime, talking ? .05 : .3);
  }
  // Hands the coming notes to the sound system, which keeps the time by itself.
  #write(){
    const { band, from, bars } = this.now, now = this.audio().currentTime;
    for (; this.now.next < bars.length && from + this.now.next * BAR < now + AHEAD; this.now.next++)
      for (const note of notesOf(bars[this.now.next], this.now.next, this.turn)){
        const when = from + this.now.next * BAR + note.at;
        if (when > now - .04) band.play(note, Math.max(now, when));                                   // late is worse than missing
      }
  }
  #stop(fade){ if (this.now) this.until = performance.now() + fade * 1000; this.now?.band.leave(fade); this.now = null; }
  #end(kind, band = this.#band(), when = this.audio().currentTime + .01){
    if (this.level === 'off') return;
    for (const note of ending(kind)) band.play(note, when + note.at);
    this.until = performance.now() + (when - this.audio().currentTime + 3.5) * 1000;
    band.finish();
  }
}
