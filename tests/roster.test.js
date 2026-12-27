import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster, Refusals, likeness } from '../src/roster.js';
import { ANIMALS, madeName } from '../src/names.js';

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
test('a face that is only similar is someone new', () => {
  const r = new Roster(memory()); r.add('Dana', [face(1)], '');
  assert.equal(r.recognise([unit(face(1).map((v, i) => .5 * v + face(5)[i]))]), null);
});
test('someone new is saved only after a game, and then recognised', () => {
  const store = memory(), r = new Roster(store), fox = r.fresh('Fox', looks(3), 'photo', 'blue');
  assert.ok(!r.has(fox)); assert.equal(new Roster(store).players.length, 0);
  r.enroll(fox); r.enroll(fox); assert.equal(r.players.length, 1);
  const again = new Roster(store).recognise(looks(3)).player; assert.equal(again.name, 'Fox'); assert.equal(again.made, true);
});
test('a name someone chose is no longer a made-up one', () => {
  const store = memory(), r = new Roster(store), fox = r.fresh('Fox', looks(3), '', 'blue');
  r.rename(fox, 'Fox'); assert.ok(fox.made); r.rename(fox, ' '); assert.ok(fox.made);
  r.rename(fox, 'Dana'); assert.ok(!fox.made); assert.equal(new Roster(store).players[0].name, 'Dana');
});
test('made-up names are free ones, in either language, and never run out', () => {
  for (const lang of ['en', 'he']){
    const taken = []; for (let i = 0; i < ANIMALS.length + 5; i++) taken.push(madeName(lang, taken));
    assert.equal(new Set(taken).size, taken.length); assert.ok(taken.every(n => n.length <= 16)); assert.match(taken.at(-1), / 2$/);
  }
  assert.equal(new Set(ANIMALS.map(a => a[1])).size, ANIMALS.length);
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
test('whoever does not want to be saved is remembered while the page is open, and being unsure counts as a no', () => {
  const no = new Refusals(), at = turn => [Math.cos(turn), Math.sin(turn)];
  assert.equal(no.covers([at(0)]), false);
  no.add([]); assert.equal(no.covers([at(0)]), false);
  no.add([at(0)]);
  assert.equal(no.covers([]), false);
  assert.ok(no.covers([at(0), at(.2), at(-.2)]));
  assert.ok(likeness(at(0), at(1.2)) < .5 && no.covers([at(1.2)]));          // too unlike to recognize, still not saved
  assert.equal(no.covers([at(1.5), at(1.55), at(1.6)]), false);
});
