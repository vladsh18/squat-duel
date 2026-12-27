import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cutter } from '../src/ears.js';
import { melPicture, shortlist, Tokens } from '../src/whisper.js';
import { fit, strongestFace } from '../src/faces.js';

const step = loud => Float32Array.from({ length: 320 }, (_, i) => loud * Math.sin(i / 3));
const news = (cutter, ...parts) => parts.flatMap(([steps, loud]) => Array.from({ length: steps }, () => cutter.add(step(loud)))).filter(Boolean);
const play = (...all) => news(...all).map(n => n.whole).filter(Boolean);              // the finished pieces

test('one spoken word becomes one piece, with a little sound before it', () => {
  const heard = play(new Cutter(), [50, .001], [25, .2], [40, .001]);
  assert.equal(heard.length, 1);
  assert.ok(heard[0].length > 40 * 320 && heard[0].length < 70 * 320);
  assert.ok(Math.max(...heard[0]) > .6, 'quiet speech is made louder');
});
test('a click, silence and long music are ignored', () => {
  assert.equal(play(new Cutter(), [50, .001], [3, .3], [60, .001]).length, 0);
  assert.equal(play(new Cutter(), [300, .001]).length, 0);
  assert.equal(play(new Cutter(), [50, .001], [400, .2]).length, 0);
});
test('a word over steady noise is still heard', () => {
  assert.equal(play(new Cutter(), [500, .02], [25, .3], [40, .02]).length, 1);
});
test('words can follow each other', () => {
  assert.equal(play(new Cutter(), [50, .001], [20, .2], [40, .001], [20, .2], [40, .001]).length, 2);
});
test('recognizing starts at a short pause and is called off when the speaker goes on', () => {
  const kinds = list => list.map(n => n.early ? 'maybe' : n.whole ? 'over' : 'goes on');
  assert.deepEqual(kinds(news(new Cutter(), [50, .001], [20, .2], [40, .001])), ['maybe', 'over']);
  assert.deepEqual(kinds(news(new Cutter(), [50, .001], [20, .2], [16, .001], [20, .2], [40, .001])), ['maybe', 'goes on', 'maybe', 'over']);
  assert.deepEqual(kinds(news(new Cutter(), [50, .001], [20, .2], [8, .001], [20, .2], [40, .001])), ['maybe', 'over'], 'a gap inside a word is nothing');
});
test('a word in progress is noticed until it is over, a beep or long cheering is not', () => {
  const during = (...parts) => { const cutter = new Cutter(); return parts.map(([steps, loud]) => { news(cutter, [steps, loud]); return cutter.word; }); };
  assert.deepEqual(during([50, .001], [4, .2], [10, .2], [20, .001], [10, .001]), [false, false, true, true, false]);
  assert.deepEqual(during([50, .001], [5, .2], [10, .001]), [false, false, false]);
  assert.deepEqual(during([50, .001], [50, .2], [80, .2]), [false, true, false]);
});
test('the mel picture shows a tone in one band', () => {
  const pcm = Float32Array.from({ length: 16000 }, (_, i) => Math.sin(2 * Math.PI * 1000 * i / 16000)), pic = melPicture(pcm, 400);
  const column = Array.from({ length: 80 }, (_, m) => pic[m * 400 + 50]);
  const top = column.indexOf(Math.max(...column));
  assert.ok(top > 20 && top < 32, `band ${top}`);
});
test('text survives the trip through tokens, in both languages', () => {
  const t = new Tokens(readFileSync(new URL('../vendor/whisper/pieces.txt', import.meta.url), 'utf8'));
  for (const text of ['Start the game', '30 seconds', 'להתחיל', 'עוד פעם']) assert.equal(t.decode(t.encode(text)), text);
});
test('phrases that begin alike stay together, so many of them cannot push the others out', () => {
  const ranked = [...Array(9).fill('sh'), 's', 's', 'a', 'b', 'c'].map((head, i) => ({ text: head + i, head }));
  assert.equal(shortlist(ranked, 10, 4).length, 13);
  assert.deepEqual(shortlist(ranked.slice(9), 1, 2), ['s9', 's10', 'a11']);
  assert.equal(shortlist(ranked, 99, 4).length, 14);
});
test('face marks give back the turn and scale that made them', () => {
  const places = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
  const m = fit(places.map(([x, y]) => [2 * x - .5 * y + 30, .5 * x + 2 * y - 7]));
  for (const [k, v] of [['a', 2], ['b', .5], ['x', 30], ['y', -7]]) assert.ok(Math.abs(m[k] - v) < 1e-6, k);
});
test('no face in the picture gives nothing', () => {
  const out = {};
  for (const [cell, n] of [[8, 6400], [16, 1600], [32, 400]])
    for (const [k, w] of [['cls', 1], ['obj', 1], ['bbox', 4], ['kps', 10]]) out[`${k}_${cell}`] = { data: new Float32Array(n * w) };
  assert.equal(strongestFace(out), null);
});
// Deep music in the pretend microphone, as loud as the word that is spoken over it. A word also has high sounds.
const beat = i => .05 * Math.sin(i * 2 * Math.PI * 130 / 16000) * (i % 9600 < 5000 ? 1 : .1), word = i => .05 * Math.sin(i * 2 * Math.PI * 300 / 16000) + .02 * Math.sin(i * 2 * Math.PI * 2300 / 16000);
const hear = (cutter, music, words) => { let pieces = 0, talking = 0; const steps = 1500;
  for (let s = 0; s < steps; s++){ const spoken = words.some(w => s >= w && s < w + 25);
    if (cutter.add(Float32Array.from({ length: 320 }, (_, k) => beat(s * 320 + k) + (spoken ? word(s * 320 + k) : 0)), music)?.whole) pieces++; if (cutter.talking) talking++; }
  return { pieces, talking: talking / steps }; };
test('music with a beat does not pass for a person, and words over it are heard', () => {
  assert.ok(hear(new Cutter(), false, []).talking > .3, 'without knowing about the music, it does');
  assert.equal(hear(new Cutter(), true, []).talking, 0);
  assert.equal(hear(new Cutter(), true, [300, 600, 900, 1200]).pieces, 4);
});
test('the end of the music, still in the room for a moment, does not pass for a person either', () => {
  const cutter = new Cutter(); let talked = false;
  for (let s = 0; s < 600; s++){
    const left = s < 510 ? 1 : Math.exp(-(s - 510) / 12);                          // a wireless speaker is 200 ms late, then it fades
    cutter.add(Float32Array.from({ length: 320 }, (_, k) => 4 * left * beat(s % 25 * 320 + k)), s < 500); talked ||= cutter.talking;
  }
  assert.ok(!talked);
});
