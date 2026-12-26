import test from 'node:test';
import assert from 'node:assert/strict';
import { FootSpot, SPOT } from '../src/foot-spot.js';
import { calibrate, measure } from '../src/squat-judge.js';
import { body } from './body.js';

// A camera 1 m above the floor looking level at a player 3 m away.
// Moves are in metres: forward is towards the camera, right is image right.
function seen({ forward = 0, right = 0, depth = 0, height = 1, size = 1 } = {}){
  const k = 1.25 / (3 - forward), w = body({ depth, lean: 30 * depth, size });
  const mid = (a, b) => ({ x: (w[a].x + w[b].x) / 2, y: (w[a].y + w[b].y) / 2 });
  const at = p => ({ x: (p.x + right) * k, y: 0.48 + (height + p.y) * k });
  const sh = at(mid(11, 12)), ank = at(mid(27, 28));
  return { x: ank.x, y: ank.y, size: Math.hypot(sh.x - ank.x, sh.y - ank.y) };
}
const still = o => Array.from({ length: 20 }, () => seen(o));
function hold(spot, move, frames = 12){
  for (let i = 0; i < frames; i++) spot.update(seen(move), move.depth ?? 0);
  return spot;
}

test('standing on the spot is in', () => {
  const s = hold(new FootSpot(still()), {});
  assert.equal(s.state, 'in'); assert.equal(s.step, '');
});
test('squatting on the spot never counts as moving', () => {
  const s = new FootSpot(still());
  for (let rep = 0; rep < 5; rep++) for (let i = 0; i <= 40; i++){
    const depth = Math.sin(Math.PI * i / 40);
    s.update(seen({ depth }), depth);
    assert.equal(s.state, 'in', `rep ${rep} frame ${i}: ${s.away}`);
  }
});
test('a small shift is ignored', () => {
  for (const move of [{ forward: 0.15 }, { forward: -0.15 }, { right: 0.15 }])
    assert.equal(hold(new FootSpot(still()), move).state, 'in', JSON.stringify(move));
});
test('drifting shows which way to step', () => {
  for (const [move, step] of [[{ forward: 0.4 }, 'back'], [{ forward: -0.4 }, 'closer'],
                              [{ right: 0.4 }, 'right'], [{ right: -0.4 }, 'left']]){
    const s = hold(new FootSpot(still()), move);
    assert.equal(s.state, 'drift', JSON.stringify(move)); assert.equal(s.step, step);
  }
});
test('leaving is out until the player is back inside the ring', () => {
  const s = hold(new FootSpot(still()), { forward: -0.9 });
  assert.equal(s.state, 'out');
  assert.equal(hold(s, { forward: -0.4 }).state, 'out');
  assert.equal(hold(s, { forward: -0.05 }).state, 'in');
});
test('camera height does not change the forward reading', () => {
  for (const height of [0.1, 0.7, 1.4])
    assert.equal(hold(new FootSpot(still({ height })), { forward: 0.4, height }).state, 'drift', `camera at ${height} m`);
});
test('a short and a tall player get about the same room', () => {
  for (const size of [0.8, 1.15]){
    assert.equal(hold(new FootSpot(still({ size })), { forward: 0.15, size }).state, 'in');
    assert.equal(hold(new FootSpot(still({ size })), { forward: 0.45, size }).state, 'drift');
  }
});
test('one bad frame does not move the player', () => {
  const s = hold(new FootSpot(still()), {});
  s.update({ x: 0.5, y: 0.9, size: 0.3 }, 0);
  assert.equal(s.state, 'in');
});
test('the ring is smaller than the area where squats still count', () => assert.ok(SPOT.ring < SPOT.out));
test('a lunge does not look like stepping away', () => {
  const ref = calibrate(Array.from({ length: 20 }, () => body()));
  const lunge = body(); lunge[25] = { ...lunge[23], z: lunge[23].z - 0.42 };      // one thigh level, one leg straight
  const m = measure(lunge, ref);
  assert.ok(m.depth < 0.15 && m.bent > 0.9, JSON.stringify(m));
  const s = new FootSpot(still());
  for (let i = 0; i < 12; i++) s.update({ ...seen(), size: seen().size * 0.8 }, m.bent);
  assert.equal(s.state, 'in');
});
