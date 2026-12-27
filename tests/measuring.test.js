import test from 'node:test';
import assert from 'node:assert/strict';
import { Measuring, MEASURE } from '../src/measuring.js';
import { body } from './body.js';

// 30 looks a second. at(t): where the feet are, t from 0 to 1
function stand(ms, { depth = 0, at = () => ({}), m = new Measuring(), from = 0 } = {}){
  let now = from, got = null;
  for (; now <= from + ms && !got; now += 33){ m.add(now, body({ depth }), { x: .3, y: .9, size: .6, ...at((now - from) / ms) }); got = m.read(now); }
  return { got, m, now };
}
test('two seconds of standing still are enough', () => {
  const { got, now } = stand(4000); assert.ok(got.standing && got.spot); assert.ok(now >= MEASURE.ms && now < MEASURE.ms + 200, String(now));
  assert.ok(Math.abs(got.spot.home.x - .3) < 1e-9);
});
test('someone still walking is not measured, and gets their spot where they stop', () => {
  const m = new Measuring(), walk = stand(3000, { m, at: t => ({ x: .1 + .3 * t }) }); assert.equal(walk.got, null);
  const { got } = stand(4000, { m, from: walk.now, at: () => ({ x: .4 }) }); assert.ok(Math.abs(got.spot.home.x - .4) < .02, String(got.spot.home.x));
  assert.equal(stand(3000, { at: t => ({ size: .5 + .12 * t }) }).got, null, 'coming closer');
});
test('a picture that shakes a little is still, and nobody has to wait forever', () => {
  const shaky = by => stand(12000, { at: t => ({ x: .3 + by * Math.sin(t * 40) }) }).got;
  assert.ok(shaky(.01));
  assert.ok(stand(12000, { at: t => ({ x: .3 + .2 * t }) }).got, 'slow swaying');
});
test('sitting is told apart from standing a bit bent', () => {
  const chair = stand(3000, { depth: 1 }); assert.equal(chair.got, null); assert.equal(chair.m.low, 'sitting');
  const { got } = stand(4000, { m: chair.m, from: chair.now }); assert.ok(got); assert.equal(chair.m.low, '');
});
test('leaving the picture starts over', () => {
  const { m } = stand(1500); m.add(3000, body({}), { x: .3, y: .9, size: .6 }); assert.equal(m.held(3000), 0);
});
