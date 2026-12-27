import test from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO, best, usable, collect, enough, weigh, turned, crop, facing } from '../src/photo.js';
import { everyFace, strongestFace } from '../src/faces.js';

const look = (at, more = {}) => ({ at, high: 150, whole: true, light: 120, uneven: .1, edges: 10, blink: .1, smile: 0, frown: .1, open: 0, turn: 5, ...more });
const grey = (side, f) => Uint8ClampedArray.from({ length: side * side * 4 }, (_, i) => i % 4 === 3 ? 255 : f(i / 4 % side | 0, i / 4 / side | 0));

test('closed eyes, a cut-off head and a far face are never offered', () => {
  assert.deepEqual(best([look(0, { blink: .7 }), look(1000, { whole: false }), look(2000, { high: PHOTO.high - 1 })]), []);
  assert.ok(usable(look(0, { blink: .43 })), 'laughing eyes are not closed');
});
test('a smile wins between two good looks', () => {
  assert.equal(best([look(0), look(1000, { smile: .9 }), look(2000)])[0].at, 1000);
});
test('a strained face is not a smile', () => {                        // both measured on the same person
  assert.equal(best([look(0, { smile: .85, frown: .92, blink: .34, open: .13 }), look(1000, { smile: .82, frown: .21, blink: .14, open: .07 })])[0].at, 1000);
});
test('a blurred smile loses to a sharp neutral face', () => {
  assert.equal(best([look(0, { smile: .9, edges: 3 }), look(1000)])[0].at, 1000);
});
test('a turned or half-shadowed face comes last, but is still offered in a bad room', () => {
  const picks = best([look(0, { turn: 40, smile: 1 }), look(1000, { uneven: .8, smile: 1 }), look(2000)]);
  assert.equal(picks[0].at, 2000); assert.equal(picks.length, 3);
  assert.equal(best([look(0, { light: 20 })]).length, 1);
});
test('the choices are different moments, and at most three', () => {
  const picks = best(Array.from({ length: 20 }, (_, i) => look(i * 400, { smile: i / 20 })));
  assert.equal(picks.length, PHOTO.picks);
  for (const a of picks) for (const b of picks) assert.ok(a === b || Math.abs(a.at - b.at) >= PHOTO.apart);
});
const EVERY = PHOTO.every, all = looks => looks.reduce(collect, []);
const stream = (ms, more = () => ({})) => all(Array.from({ length: Math.floor(ms / EVERY) + 1 }, (_, i) => look(i * EVERY, more(i * EVERY))));
test('collecting starts with the first look worth keeping', () => {
  assert.deepEqual(all([look(0, { high: 60 }), look(150, { whole: false }), look(300, { blink: .9 })]), []);
  assert.equal(enough([], 60000), false, 'nobody close yet');
  assert.equal(all([look(0, { high: 60 }), look(150), look(300)])[0].at, 150);
});
test('someone still walking up starts the pictures over, so the photo is from close by', () => {
  const looks = all([look(0, { high: 100 }), look(150, { high: 125 }), look(300, { high: 160 }), look(450, { high: 165 })]);
  assert.deepEqual(looks.map(l => l.high), [160, 165]);
});
test('swaying back and forth cannot keep it going', () => {
  const looks = all(Array.from({ length: 60 }, (_, i) => look(i * EVERY, { high: 100 * 1.1 ** i })));
  assert.ok(looks[0].at <= PHOTO.walk, 'the last start is within the time to walk up');
  assert.ok(enough(looks.filter(l => l.at <= PHOTO.walk + PHOTO.most), PHOTO.walk + PHOTO.most));
});
test('three good smiles are enough', () => {
  const smiling = stream(1500, () => ({ smile: .8 })), done = smiling.findIndex((l, i) => enough(smiling.slice(0, i + 1), l.at));
  assert.ok(done > 0 && smiling[done].at <= 1350, 'well before the limit');
  assert.equal(best(smiling.slice(0, done + 1)).length, PHOTO.picks);
});
test('it waits for a smile, a sharp picture and open eyes, but never past the limit', () => {
  for (const more of [{ smile: .1 }, { smile: .8, turn: 40 }, { smile: .8, light: 20 }]){
    const looks = stream(PHOTO.most - EVERY, () => more);
    assert.equal(enough(looks, looks.at(-1).at), false);
    assert.equal(enough(looks, PHOTO.most), true);
  }
  const late = stream(1500, at => ({ smile: at < 1400 ? 0 : .9 }));       // the smile has only begun: give it a moment
  assert.equal(enough(late, 1500), false);
});
test('at the limit there are three to choose from, wherever the nicest ones were', () => {
  for (const nicest of [600, 900, 1200, 1500, 1800, 2100]) assert.equal(best(stream(PHOTO.most, at => ({ smile: 1 - Math.abs(at - nicest) / 9000 }))).length, PHOTO.picks, nicest);
});
test('light, shadow and sharpness are read from the pixels', () => {
  const flat = weigh(grey(32, () => 100), 32), half = weigh(grey(32, x => x < 16 ? 30 : 200), 32), fine = weigh(grey(32, (x, y) => (x + y) % 2 ? 60 : 140), 32);
  assert.ok(Math.abs(flat.light - 100) < 1); assert.ok(flat.uneven < .01); assert.equal(flat.edges, 0);
  assert.ok(half.uneven > .7); assert.ok(fine.edges > half.edges);
});
test('head turn is measured from straight ahead', () => {
  const turnedBy = d => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, -50, 1]; };
  assert.ok(turned(turnedBy(0)) < .01); assert.ok(Math.abs(turned(turnedBy(30)) - 30) < .01); assert.ok(Math.abs(turned(turnedBy(-30)) - 30) < .01);
});
test('the photo stays inside the picture and keeps the face in the middle', () => {
  const face = (x, y) => ({ x, y, wide: 110, high: 150, marks: [[x + 30, y + 55], [x + 80, y + 55]] });
  const mid = crop(face(600, 250), 1280, 720);
  assert.equal(mid.side, 300); assert.ok(Math.abs(mid.x + mid.side / 2 - 655) < 1); assert.equal(mid.tilt, 0);
  for (const [x, y] of [[5, 5], [1160, 560]]){
    const c = crop(face(x, y), 1280, 720);
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.side <= 1280 && c.y + c.side <= 720);
  }
});
test('everyone in the picture is found once', () => {
  const out = {};
  for (const cell of [8, 16, 32]){ const n = (640 / cell) ** 2;
    for (const [k, w] of [['cls', 1], ['obj', 1], ['bbox', 4], ['kps', 10]]) out[`${k}_${cell}`] = { data: new Float32Array(n * w) }; }
  const put = (col, row, sure) => { const i = row * 40 + col; out.cls_16.data[i] = out.obj_16.data[i] = sure; out.bbox_16.data.set([0, 0, Math.log(5), Math.log(6)], i * 4); };
  put(8, 10, .8); put(9, 10, .9); put(30, 10, .7);                   // two cells on one face, and a second face
  assert.deepEqual(everyFace(out).map(f => +f.sure.toFixed(1)), [.9, .7]);
  assert.equal(+strongestFace(out).sure.toFixed(1), .9);
});
test('a face that looks at the camera beats one that looks away', () => {
  const face = nose => ({ wide: 100, marks: [[30, 40], [70, 40], [nose, 60]] });
  assert.equal(facing(face(50)), 1); assert.ok(facing(face(56)) < 1 && facing(face(56)) > facing(face(62))); assert.equal(facing(face(80)), 0);
});
