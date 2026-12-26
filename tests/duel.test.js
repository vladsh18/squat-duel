import test from 'node:test';
import assert from 'node:assert/strict';
import { verdict } from '../src/duel.js';

test('most correct squats wins', () => {
  assert.deepEqual(verdict(12, 9, true), { winner: 0 });
  assert.deepEqual(verdict(3, 4, true), { winner: 1 });
});
test('a tie goes to sudden death', () => {
  assert.deepEqual(verdict(7, 7, true), { sudden: true });
});
test('a tie where nobody scored this round is a draw, not an endless loop', () => {
  assert.deepEqual(verdict(0, 0, false), { draw: true });
  assert.deepEqual(verdict(7, 7, false), { draw: true });
});
