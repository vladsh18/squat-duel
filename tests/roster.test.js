import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster, likeness } from '../src/roster.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const unit = v => { const n = Math.hypot(...v); return v.map(x => x / n); };
// a face, and other looks at the same face
const face = (k, wobble = 0, seed = 0) => unit(Array.from({ length: 32 }, (_, i) => (i === k ? 1 : 0) + wobble * Math.sin(i * 7 + seed)));
const looks = k => [1, 2, 3].map(s => face(k, .08, s));

test('a saved player is recognised, a stranger is not', () => {
  const r = new Roster(memory()), dana = r.add('Dana', looks(1), 'photo');
  assert.equal(r.recognise(looks(1)).player, dana);
  assert.equal(r.recognise(looks(5)), null);
  assert.equal(r.recognise([]), null);
});
test('someone between two saved players stays unnamed', () => {
  const r = new Roster(memory()); r.add('Dana', [face(1)], ''); r.add('Tom', [face(2)], '');
  assert.equal(r.recognise([unit(face(1).map((v, i) => v + face(2)[i]))]), null);
});
test('a face that is only similar is asked about, not decided', () => {
  const mix = share => [unit(face(1).map((v, i) => share * v + face(5)[i]))];
  const r = new Roster(memory()), dana = r.add('Dana', [face(1)], '');
  assert.equal(r.recognise(mix(.5)), null);
  assert.equal(r.guess(mix(.5)), dana);
  assert.equal(r.guess(mix(.5), p => p === dana), null);      // "no, not me"
  assert.equal(r.guess(mix(.2)), null);
  assert.equal(r.guess([]), null);
});
test('players survive a reload and can be deleted', () => {
  const store = memory(), r = new Roster(store), dana = r.add('Dana', looks(1), '');
  assert.equal(new Roster(store).recognise(looks(1)).player.name, 'Dana');
  r.remove(dana.id);
  assert.equal(new Roster(store).players.length, 0);
});
test('the same name: same face is one player, another face is a second one', () => {
  const r = new Roster(memory()), a = r.add('Dana', looks(1), '');
  assert.equal(r.add('Dana', looks(1), ''), a);
  assert.equal(r.add('Dana', looks(9), '').name, 'Dana 2');
});
test('wins and bests; bests are kept per round length', () => {
  const r = new Roster(memory()), a = r.add('Dana', looks(1), ''), b = r.add('Tom', looks(9), '');
  assert.equal(r.record(a, { won: false, secs: 60, squats: 20 }), true);
  assert.equal(r.record(a, { won: false, secs: 60, squats: 18 }), false);
  assert.equal(r.record(a, { won: false, secs: 30, squats: 9 }), true);
  r.record(b, { won: true, secs: 60, squats: 12 });
  assert.deepEqual(a.best, { 60: 20, 30: 9 }); assert.equal(a.duels, 3);
  assert.deepEqual(r.board(60).map(p => p.name), ['Tom', 'Dana']);
});
test('damaged or blocked storage does not stop the game', () => {
  assert.equal(new Roster({ getItem: () => '{oops', setItem(){} }).players.length, 0);
  const full = new Roster({ getItem: () => null, setItem(){ throw new Error('full'); } });
  assert.equal(full.add('Dana', looks(1), '').name, 'Dana');
  assert.ok(likeness(face(1), face(1)) > .99);
});
