import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGN, Hold, signOf } from '../src/signs.js';
import { POINT } from '../src/people.js';

// A person facing the camera. Their left is on the picture's right. Trunk .25, shoulders .1 wide.
function person(arms){
  const at = { nose: [.5, .22], leftShoulder: [.55, .3], rightShoulder: [.45, .3], leftHip: [.53, .55], rightHip: [.47, .55],
    leftElbow: [.57, .42], rightElbow: [.43, .42], leftWrist: [.57, .54], rightWrist: [.43, .54], ...arms };
  const points = [];
  for (const [name, [x, y]] of Object.entries(at)) points[POINT[name]] = { x, y, visibility: .9 };
  return points;
}
const LEFT_UP = { leftElbow: [.57, .19], leftWrist: [.57, .07] }, RIGHT_UP = { rightElbow: [.43, .19], rightWrist: [.43, .07] };

test('reads the three signs', () => {
  assert.equal(signOf(person({ ...LEFT_UP, ...RIGHT_UP })), 'go');
  assert.equal(signOf(person(LEFT_UP)), 'hand'); assert.equal(signOf(person(RIGHT_UP)), 'hand');
  assert.equal(signOf(person({ leftElbow: [.56, .42], leftWrist: [.46, .32], rightElbow: [.44, .42], rightWrist: [.54, .32] })), 'no');
});
test('what tired or squatting players do is not a sign', () => {
  const none = arms => assert.equal(signOf(person(arms)), '');
  none({});
  none({ leftElbow: [.62, .22], rightElbow: [.38, .22], leftWrist: [.53, .15], rightWrist: [.47, .15] });      // hands on the head
  none({ leftElbow: [.58, .42], rightElbow: [.42, .42], leftWrist: [.46, .41], rightWrist: [.54, .41] });      // folded arms
  none({ leftElbow: [.57, .4], rightElbow: [.43, .4], leftWrist: [.51, .32], rightWrist: [.49, .32] });        // hands together
  none({ leftElbow: [.62, .3], rightElbow: [.38, .3], leftWrist: [.6, .3], rightWrist: [.4, .3] });            // arms forward
  const hidden = person({ ...LEFT_UP, ...RIGHT_UP }); hidden[POINT.leftWrist].visibility = .1;
  assert.equal(signOf(hidden), '');
});
const run = (hold, sign, from, to) => { let fired = 0; for (let t = from; t <= to; t += 33) if (hold.update(sign, t) === sign) fired++; return fired; };
test('fires once per raise, and only after holding', () => {
  const h = new Hold();
  assert.equal(run(h, 'go', 0, SIGN.hold - 40), 0); assert.ok(h.done > .9);
  assert.equal(run(h, 'go', SIGN.hold - 20, 5000), 1);
  run(h, '', 5000, 5500); assert.equal(run(h, 'go', 5500, 8000), 1);
});
test('a short tracking gap does not start over, a real pause does', () => {
  const h = new Hold();
  run(h, 'go', 0, 800); run(h, '', 830, 960); assert.equal(run(h, 'go', 1000, 1300), 1);
  const g = new Hold();
  run(g, 'go', 0, 800); run(g, '', 830, 1300); assert.equal(run(g, 'go', 1330, 1900), 0);
});
test('arms still up when the screen changes do nothing until they come down', () => {
  const h = new Hold();
  run(h, 'go', 0, 600); h.wait(); assert.equal(run(h, 'go', 633, 4000), 0);
  run(h, '', 4033, 4500); assert.equal(run(h, 'go', 4533, 6000), 1);
});
test('a hand kept up moves along a list, one step per hold', () => {
  const h = new Hold(); let steps = 0;
  for (let t = 0; t <= 3000; t += 50) if (h.update('hand', t, 900)){ steps++; h.again(t); }
  assert.equal(steps, 3);
});
