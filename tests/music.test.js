import test from 'node:test';
import assert from 'node:assert/strict';
import { BAR, CHORDS, LEVELS, Music, TUNES, ending, notesOf, pitch, plan } from '../src/music.js';

const LENGTHS = [15, 30, 60, 90];                              // every round there is, the tiebreak included
const round = (secs, turn) => plan(secs, turn).flatMap((bar, i) => notesOf(bar, i, turn).map(n => ({ ...n, at: n.at + i * BAR, part: bar.part })));

test('a round is a whole number of bars, and its last ten seconds are the lift', () => {
  for (const secs of LENGTHS) for (let turn = 0; turn < 6; turn++){
    const bars = plan(secs, turn);
    assert.equal(bars.length * BAR, secs);
    assert.deepEqual(bars.map(b => b.part === 'lift'), bars.map((_, i) => (bars.length - i) * BAR <= 10));
    assert.deepEqual(bars.slice(-4).map(b => b.bar), [0, 1, 2, 3]);
  }
});
test('two drums and two snaps in a bar, so two beats are one squat', () => {
  for (const bar of plan(60, 0).filter(b => ['verse', 'answer'].includes(b.part))){
    const at = who => notesOf(bar).filter(n => n.who === who).map(n => Math.round(n.at / BAR * 4));
    assert.ok(at('kick').includes(0) && at('kick').includes(2)); assert.deepEqual(at('snap'), [1, 3]);
  }
});
test('every note fits the sounds of the game: no F, which would rub against their B and F sharp', () => {
  const fits = new Set(['C', 'D', 'E', 'F#', 'G', 'A', 'B']);
  const used = [...LENGTHS.flatMap(secs => [0, 1, 2].flatMap(turn => round(secs, turn))), ...ending('home'), ...ending('open')].map(n => n.note).filter(Boolean);
  for (const note of used) assert.ok(fits.has(note.slice(0, -1)) && pitch(note) > 60 && pitch(note) < 900, note);
  assert.ok(Math.abs(pitch('A4') - 440) < .01 && Math.abs(pitch('C5') - 523.25) < .01);
});
test('the melody rests at least half of the time', () => {
  for (const secs of [30, 60, 90]) for (let turn = 0; turn < 6; turn++)
    assert.ok(round(secs, turn).filter(n => n.who === 'sing').reduce((sum, n) => sum + n.long, 0) < secs / 2, `${secs} ${turn}`);
});
test('chords and melodies are complete', () => {
  for (const tune of TUNES) for (const part of ['verse', 'answer', 'lift']){
    const chords = tune[part].split(' '); assert.equal(chords.length, 4);
    for (const c of chords) assert.ok(CHORDS[c], c);
    assert.ok(tune.sing[part].every(([step, , long]) => step + long <= 64));
  }
});
test('ten rounds do not sound the same, but a round can be picked up where it stopped', () => {
  const tens = Array.from({ length: 10 }, (_, turn) => JSON.stringify(round(30, turn)));
  assert.equal(new Set(tens).size, 10);
  assert.equal(JSON.stringify(round(60, 4)), JSON.stringify(round(60, 4)));
});

// A pretend sound system, with a clock moved by hand. It counts what plays.
function pretend(){
  const audio = { currentTime: 0, state: 'running', sampleRate: 8000, destination: {}, createPeriodicWave: () => ({}) }, made = [];
  const param = () => ({ setValueAtTime(){}, linearRampToValueAtTime(){}, exponentialRampToValueAtTime(){}, setTargetAtTime(value, when){ this.goal = value; this.when = when; } });
  class Node { constructor(_, options = {}){ this.gain = Object.assign(param(), { value: options.gain }); this.frequency = param(); this.to = null; }
    connect(to){ this.to = to; return to; } disconnect(){ this.to = null; }
    start(at){ this.from = at; made.push(this); } stop(at){ this.until = at; } }
  for (const name of ['GainNode', 'BiquadFilterNode', 'StereoPannerNode', 'DelayNode', 'OscillatorNode', 'AudioBufferSourceNode']) globalThis[name] = Node;
  globalThis.AudioBuffer = class { constructor({ length, sampleRate }){ this.duration = length / sampleRate; this.data = new Float32Array(length); } getChannelData(){ return this.data; } };
  const music = new Music(() => audio);
  // the game's loop: a picture every 50 ms
  const run = (secs, state) => { for (let i = 0; i < secs * 20; i++){ music.follow({ of: 30, talking: false, ...state(i / 20) }); audio.currentTime += .05; } };
  const sounding = at => made.filter(n => n.from <= at && n.until > at).length;
  return { audio, music, made, run, sounding };
}
test('silent before and after a round, and nothing is left running', () => {
  const { audio, music, made, run, sounding } = pretend();
  run(3, () => ({ phase: 'READY', at: 0 })); assert.equal(made.length, 0);
  run(30, at => ({ phase: 'PLAY', at })); assert.ok(made.length > 300); assert.ok(music.playing);
  run(8, () => ({ phase: 'RESULT', at: 30 })); assert.equal(sounding(audio.currentTime), 0);
});
test('a pause ends the music within a second, and going on finds the same place', () => {
  const { audio, music, made, run, sounding } = pretend();
  run(7, at => ({ phase: 'PLAY', at })); const turn = music.turn;
  run(1, () => ({ phase: 'PAUSE', at: 7 })); assert.equal(sounding(audio.currentTime), 0);
  const before = made.length, from = audio.currentTime;
  run(2, at => ({ phase: 'PLAY', at: 7 + at })); assert.equal(music.turn, turn);
  const inRound = made.slice(before).map(n => n.from - from - .03 + 7);
  assert.ok(inRound.some(at => Math.abs(at - 3 * BAR) < .01), 'a new bar still starts at 7.5 s');
});
test('when the page stops telling, the notes run out by themselves', () => {
  const { audio, made, run, sounding } = pretend();
  run(5, at => ({ phase: 'PLAY', at })); audio.currentTime += 5; assert.equal(sounding(audio.currentTime), 0); assert.ok(made.length);
});
test('off means off, and it can come in during a round', () => {
  const { music, made, run } = pretend();
  music.set('off'); run(5, at => ({ phase: 'PLAY', at })); music.taste(); assert.equal(made.length, 0);
  music.set('low'); run(2, at => ({ phase: 'PLAY', at: 5 + at })); assert.ok(made.length > 10);
  music.set('nonsense'); assert.ok(LEVELS.includes(music.level));
});
test('it steps back while the game speaks', () => {
  const { music, run } = pretend();
  run(2, at => ({ phase: 'PLAY', at })); const open = music.under.gain;
  run(1, at => ({ phase: 'PLAY', at: 2 + at, talking: true })); assert.ok(open.goal < .5);
  run(1, at => ({ phase: 'PLAY', at: 3 + at })); assert.equal(open.goal, 1);
});
