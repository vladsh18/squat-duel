import test from 'node:test';
import assert from 'node:assert/strict';
import { Seats, onePerPerson, readBody, Sight } from '../src/people.js';

// a standing person whose middle is at `across` in the camera picture (not mirrored)
const points = (across, { feet = 0.9, sees = 0.9 } = {}) => {
  const p = Array.from({ length: 33 }, () => ({ x: across, y: 0.2, visibility: sees }));
  for (const [i, dx, y] of [[11, .05, .3], [12, -.05, .3], [23, .03, .55], [24, -.03, .55], [27, .03, feet], [28, -.03, feet]])
    p[i] = { x: across + dx, y, visibility: sees };
  return p;
};
const person = (across, o) => ({ body: readBody(points(across, o), 16 / 9) });
const at = (...list) => list.map(across => ({ body: { across } }));
const places = seats => seats.map(p => p && p.body.across);

test('the picture is mirrored: camera right is screen left', () => {
  assert.ok(person(0.8).body.across < 0.5);
  assert.ok(Math.abs(person(0.8).body.across - 0.2) < 1e-9);
});
test('feet must be in the picture and visible', () => {
  assert.equal(person(0.5).body.whole, true);
  assert.equal(person(0.5, { feet: 0.99 }).body.whole, false);
  assert.equal(person(0.5, { sees: 0.1 }).body.whole, false);
  assert.equal(person(0.5, { sees: 0 }).body.whole, true, 'zero everywhere means the tracker gives no confidence');
});
test('one person reported twice counts once; two people stay two', () => {
  assert.equal(onePerPerson([person(0.7), person(0.705)]).length, 1);
  assert.equal(onePerPerson([person(0.7), person(0.3)]).length, 2);
});
test('left is player 0 whatever order the tracker uses', () => {
  assert.deepEqual(places(new Seats().take(at(0.7, 0.3))), [0.3, 0.7]);
  assert.deepEqual(places(new Seats().take(at(0.3, 0.7))), [0.3, 0.7]);
  assert.deepEqual(places(new Seats().take(at(0.8))), [null, 0.8]);
});
test('players keep their score when they cross over', () => {
  const s = new Seats();
  for (const [a, b] of [[.3, .7], [.4, .6], [.44, .57]]) s.take(at(a, b));
  s.last = [0.58, 0.42];                                    // player 0 has walked to the right
  assert.deepEqual(places(s.take(at(0.4, 0.6))), [0.6, 0.4]);
});
test('a player who is alone in view keeps their seat', () => {
  const s = new Seats(); s.take(at(0.3, 0.7));
  assert.deepEqual(places(s.take(at(0.55))), [null, 0.55]);
  assert.deepEqual(places(s.take(at(0.45))), [null, 0.45], 'followed over the middle line');
  s.release();
  assert.deepEqual(places(s.take(at(0.45))), [0.45, null]);
});
test('nobody in view changes nothing', () => {
  const s = new Seats(); s.take(at(0.3, 0.7));
  assert.deepEqual(s.take([]), [null, null]);
  assert.deepEqual(places(s.take(at(0.7, 0.3))), [0.3, 0.7]);
});
test('feet that come and go do not make the player come and go', () => {
  const sight = new Sight(); let now = 0, changes = 0;
  const go = (ms, whole) => { for (const end = now + ms; now < end; now += 33){ const was = sight.is; if (sight.update(whole, now) !== was) changes++; } };
  go(600, true); assert.equal(sight.is, true);
  for (let i = 0; i < 50; i++){ go(100, false); go(100, true); }
  assert.equal(changes, 1); go(200, false); assert.equal(sight.is, true, 'a short gap'); go(500, false); assert.equal(sight.is, false);
  go(150, true); assert.equal(sight.is, false, 'a short look'); go(400, true); assert.equal(sight.is, true);
});
