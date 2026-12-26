import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster } from '../src/roster.js';
import { Games, KEPT } from '../src/games.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const face = k => Array.from({ length: 16 }, (_, i) => i === k ? 1 : 0);
function setup(){
  const store = memory(), gone = [], roster = new Roster(store), games = new Games(roster, { store, logs: { remove: id => gone.push(id) } });
  const [dana, tom, noa] = ['Dana', 'Tom', 'Noa'].map((n, i) => roster.add(n, [face(i)], ''));
  const play = (a, b, who, secs = 30) => games.add({ secs, squats: [a, b], main: [a, b], colors: ['blue', 'yellow'], misses: [{}, {}] }, who);
  return { store, gone, roster, games, dana, tom, noa, play };
}
const card = p => [p.duels, p.wins, p.best[30]];

test('a game counts for the players who were named, and for nobody else', () => {
  const { dana, tom, play } = setup(); play(14, 9, [dana, null]);
  assert.deepEqual(card(dana), [1, 1, 14]); assert.deepEqual(card(tom), [0, 0, undefined]);
});
test('naming a player after the game gives them the game', () => {
  const { dana, tom, games, play } = setup(), g = play(14, 9, [dana, null]);
  assert.deepEqual(games.assign(g, [dana, tom]), [true, true]);
  assert.deepEqual(card(dana), [1, 1, 14]); assert.deepEqual(card(tom), [1, 0, 9]);
});
test('swapped players: the win and the best move along', () => {
  const { dana, tom, games, play } = setup(), g = play(14, 9, [dana, tom]);
  games.assign(g, [tom, dana]);
  assert.deepEqual(card(dana), [1, 0, 9]); assert.deepEqual(card(tom), [1, 1, 14]);
});
test('taking a game away brings back the best from before it', () => {
  const { dana, noa, games, play } = setup();
  play(10, 2, [dana, null]); const g = play(20, 2, [dana, null]); play(15, 2, [dana, null]);
  games.assign(g, [noa, null]);
  assert.deepEqual(card(dana), [2, 2, 15]); assert.deepEqual(card(noa), [1, 1, 20]);
});
test('games can be corrected in any order', () => {
  const { dana, games, play } = setup(), g1 = play(10, 2, [dana, null]), g2 = play(20, 2, [dana, null]);
  games.assign(g1, [null, null]); assert.deepEqual(card(dana), [1, 1, 20]);
  games.assign(g2, [null, null]); assert.deepEqual(card(dana), [0, 0, undefined]);
});
test('only the last games are kept, with their logs, and totals stay', () => {
  const { dana, games, gone, play } = setup(), first = play(5, 1, [dana, null]);
  for (let i = 0; i < KEPT; i++) play(6, 1, [dana, null]);
  assert.equal(games.list.length, KEPT); assert.deepEqual(gone, [first.id]); assert.equal(dana.duels, KEPT + 1);
});
test('history survives a reload, follows a new name and forgets deleted players', () => {
  const { store, dana, tom, roster, play } = setup(); play(14, 9, [dana, tom]);
  roster.rename(dana, ' Daniela '); roster.remove(tom.id);
  const again = new Games(new Roster(store), { store }), [g] = again.list;
  assert.equal(again.player(g, 0).name, 'Daniela'); assert.equal(again.player(g, 1), null);
});
test('names stay different, and an empty name changes nothing', () => {
  const { roster, dana } = setup();
  assert.equal(roster.rename(dana, 'Tom'), 'Tom 2'); assert.equal(roster.rename(dana, 'Tom 2'), 'Tom 2'); assert.equal(roster.rename(dana, '  '), 'Tom 2');
});
test('a chosen player is learned unless the face cannot be theirs', () => {
  const { roster, dana } = setup(), near = face(0).map((v, i) => i === 1 ? .6 : v * .8);
  roster.learn(dana, [near]); assert.equal(dana.faces.length, 2);
  roster.learn(dana, [face(9)]); assert.equal(dana.faces.length, 2);
  assert.equal(roster.alike([near])[0], dana);
});
test('damaged or blocked storage does not stop the game', () => {
  const roster = new Roster(memory());
  assert.equal(new Games(roster, { store: { getItem: () => '{oops', setItem(){} } }).list.length, 0);
  const full = new Games(roster, { store: { getItem: () => null, setItem(){ throw new Error('full'); } } });
  assert.equal(full.add({ secs: 30, squats: [1, 0], main: [1, 0], colors: [], misses: [] }, [null, null]).squats[0], 1);
});
