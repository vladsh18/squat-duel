import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.js';
import { Roster } from '../src/roster.js';

// like a browser with room for `room` characters
function browser(room){
  const kept = new Map(), used = () => [...kept.values()].join('').length;
  return { kept, getItem: k => kept.get(k) ?? null, removeItem: k => kept.delete(k),
    setItem(k, v){ if (used() - (kept.get(k)?.length ?? 0) + v.length > room) throw new Error('full'); kept.set(k, v); } };
}
test('a browser that refuses to keep anything does not stop the game', () => {
  for (const find of [() => { throw new Error('blocked'); }, () => undefined]){
    const roster = new Roster(openStore(find)); roster.add('Dana', [[1, 0]], '');
    assert.equal(roster.save(), true); assert.equal(roster.players.length, 1);
  }
});
test('when the browser is full, the old debug log makes room for a player', () => {
  const b = browser(1000), s = openStore(() => b);
  s.setItem('sd_log', 'x'.repeat(950));
  new Roster(s).add('Dana', [[1, 0]], '');
  assert.equal(new Roster(s).players[0].name, 'Dana'); assert.equal(s.getItem('sd_log'), null);
});
test('a log never pushes anything else out', () => {
  const b = browser(1000), s = openStore(() => b);
  s.setItem('sd_players', 'p'.repeat(500)); s.setItem('sd_log', 'old');
  assert.throws(() => s.setItem('sd_log', 'x'.repeat(900)));
  assert.equal(s.getItem('sd_players').length, 500);
});
test('a damaged list of players is an empty one', () => {
  for (const text of ['{}', '"x"', '7', 'null', '{bad'])
    assert.deepEqual(new Roster({ getItem: () => text, setItem(){} }).players, []);
});
