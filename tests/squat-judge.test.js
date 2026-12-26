import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, SquatJudge, calibrate, measure } from '../src/squat-judge.js';
import { body } from './body.js';

// Plays a depth timeline of [depth, ms] targets through calibration + judge.
function play(steps, { shape = {}, fps = 30, lean = d => 30 * d, tweak } = {}){
  const ref = calibrate(Array.from({ length: 20 }, () => body(shape)));
  assert.ok(ref, 'calibration should succeed');
  const judge = new SquatJudge(), events = [];
  let now = 0, from = 0, frame = 0;
  const feed = pose => {
    const e = pose && judge.update(measure(pose, ref), now);
    if (e) events.push(e);
    now += 1000 / fps; frame++;
  };
  for (let i = 0; i < 10; i++) feed(body(shape));
  for (const [to, ms] of steps){
    const n = Math.max(1, Math.round(ms * fps / 1000));
    for (let i = 1; i <= n; i++){
      const depth = from + (to - from) * i / n;
      const knobs = { ...shape, depth, lean: lean(depth) };
      feed(tweak ? tweak(knobs, frame) : body(knobs));
    }
    from = to;
  }
  return { good: events.filter(e => e.ok).length, bad: events.filter(e => !e.ok).map(e => e.why), ...(events.some(e => e.deep) && { deep: events.filter(e => e.deep).length }) };
}
const rep = (d = 0.95) => [[d, 700], [d, 150], [0, 700], [0, 200]];
const reps = (n, d) => Array.from({ length: n }, () => rep(d)).flat();

test('counts ten clean squats', () => {
  assert.deepEqual(play(reps(10)), { good: 10, bad: [] });
});
test('still counts them at a slow 12 fps', () => {
  assert.deepEqual(play(reps(10), { fps: 12 }), { good: 10, bad: [] });
});
test('rejects shallow squats as too high', () => {
  assert.deepEqual(play(reps(3, 0.6)), { good: 0, bad: ['low', 'low', 'low'] });
});
test('a squat well below knee height counts, with a hint', () => {
  assert.deepEqual(play(reps(3, 1.3)), { good: 3, bad: [], deep: 3 });
});
test('counts squats on both edges of the target zone', () => {
  assert.deepEqual(play(reps(3, RULES.depth + 0.03)), { good: 3, bad: [] });
  assert.deepEqual(play(reps(3, RULES.deep - 0.03)), { good: 3, bad: [] });
});
test('rejects a squat with the chest folded over', () => {
  assert.deepEqual(play(rep(), { lean: d => 75 * d }), { good: 0, bad: ['lean'] });
});
test('needs a full stand between reps', () => {
  const r = play([[0.95, 700], [0.35, 500], [0.95, 500], [0, 700], [0, 200]]);
  assert.deepEqual(r, { good: 1, bad: ['stand'] });
});
test('a hesitation on the way down is still one squat', () => {
  assert.deepEqual(play([[0.45, 400], [0.38, 200], [0.95, 500], [0, 700], [0, 200]]), { good: 1, bad: [] });
});
test('rejects bounces too fast to be a squat', () => {
  assert.deepEqual(play([[0.95, 130], [0, 130], [0, 300]]), { good: 0, bad: ['fast'] });
});
test('stays quiet about small knee bends and shuffling', () => {
  assert.deepEqual(play(reps(3, 0.4)), { good: 0, bad: [] });
});
test('ignores high knees', () => {
  const tweak = (k, f) => body({ ...k, depth: 0, kneeUp: f % 30 < 15 });
  assert.deepEqual(play(reps(3), { tweak }), { good: 0, bad: [] });
});
test('ignores bending forward with straight legs', () => {
  const tweak = k => body({ ...k, depth: 0, lean: 85 * k.depth });
  assert.deepEqual(play(reps(3), { tweak }), { good: 0, bad: [] });
});
test('ignores one-frame tracking glitches', () => {
  const tweak = (k, f) => body({ ...k, depth: f % 12 === 0 ? 1 : 0 });
  assert.deepEqual(play(reps(3), { tweak }), { good: 0, bad: [] });
});
test('abandons a rep when the player disappears mid-squat', () => {
  // frames 25-55 cover the bottom of the first rep
  const tweak = (k, f) => f > 25 && f < 55 ? null : body(k);
  assert.equal(play(rep(), { tweak }).good, 0);
});
test('a player already down at the start must stand first', () => {
  const ref = calibrate(Array.from({ length: 20 }, () => body()));
  const judge = new SquatJudge(), got = [];
  for (let i = 0; i < 60; i++)
    got.push(judge.update(measure(body({ depth: Math.max(0, 0.95 - i / 30) }), ref), i * 33));
  assert.ok(got.every(e => !e));
});
test('same rules for any body size, proportion or camera tilt', () => {
  for (const shape of [{ size: 0.7 }, { size: 1.25 }, { thigh: 0.5, shin: 0.38 },
                       { thigh: 0.36, shin: 0.44, torso: 0.58 }, { tilt: 25 }, { tilt: -20 }]){
    const label = JSON.stringify(shape);
    assert.equal(play(reps(4, 0.9), { shape }).good, 4, label);
    assert.equal(play(reps(4, 0.65), { shape }).good, 0, label);
  }
});
test('will not calibrate on someone who is crouching or not enough frames', () => {
  assert.equal(calibrate(Array.from({ length: 20 }, () => body({ depth: 0.4 }))), null);
  assert.equal(calibrate([body()]), null);
});
