import test from 'node:test';
import assert from 'node:assert/strict';
import { DebugLog, replay } from '../src/debug-log.js';
import { SquatJudge, calibrate, measure } from '../src/squat-judge.js';
import { body } from './body.js';

// Records a fake duel the way the page does, and returns the saved file's data.
function recorded(depths, log = new DebugLog()){
  const ref = calibrate(Array.from({ length: 20 }, () => body()));
  log.event(0, 'calibrated', { refs: [ref, ref] });
  log.event(0, 'phase', { to: 'PLAY', round: 1 });
  const judge = new SquatJudge(); let now = 0;
  for (const deep of depths) for (let i = 0; i <= 40; i++){
    const w = body({ depth: deep * Math.sin(Math.PI * i / 40) });
    const r = judge.update(measure(w, ref), now);
    if (r) log.event(now, 'verdict', { player: 0, ...r });
    log.frame(now, 'PLAY', [w, null]);
    now += 33;
  }
  log.event(now, 'phase', { to: 'SUMMARY', round: 1 });
  return JSON.parse(log.toJSON());
}

test('a saved log replays to the same verdicts', () => {
  const [duel] = replay(recorded([0.95, 0.6, 0.95]));
  assert.deepEqual(duel.players[0].recorded, ['ok', 'low', 'ok']);
  assert.deepEqual(duel.players[0].replayed, ['ok', 'low', 'ok']);
  assert.equal(duel.players[1].replayed.length, 0);
});
test('verdicts carry the measurements behind them', () => {
  const v = recorded([0.6]).events.find(e => e.type === 'verdict');
  assert.equal(v.why, 'low');
  assert.ok(v.deepest > 0.5 && v.deepest < 0.65);
  assert.ok(v.ms > 500 && v.upright > 0);
});
test('replay can try different rules on the same recording', () => {
  const [duel] = replay(recorded([0.95, 0.6]), { depth: 0.55 });
  assert.deepEqual(duel.players[0].replayed, ['ok', 'ok']);
});
test('old frames are dropped so the log cannot grow forever', () => {
  const data = recorded([0.9, 0.9, 0.9], new DebugLog({ maxFrames: 50 }));
  assert.equal(data.frames.length, 50);
  assert.ok(data.droppedFrames > 0);
});
test('frames off the foot spot are skipped in replay, as in the game', () => {
  const log = new DebugLog(), ref = calibrate(Array.from({ length: 20 }, () => body()));
  log.event(0, 'calibrated', { refs: [ref, ref] });
  let now = 0;
  for (const state of ['in', 'out', 'in']) for (let i = 0; i <= 40; i++, now += 33)
    log.frame(now, 'PLAY', [body({ depth: 0.95 * Math.sin(Math.PI * i / 40) }), null],
              [{ side: 0, near: state === 'out' ? -0.6 : 0, state }, null]);
  const [duel] = replay(JSON.parse(log.toJSON()));
  assert.deepEqual(duel.players[0].replayed, ['ok', 'ok']);
  assert.equal(duel.players[0].spot.out, 41);
  assert.equal(duel.players[0].spot.near, -0.6);
});
test('one game can be cut out of a long evening', () => {
  const log = new DebugLog(), w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const t of [100, 200, 300, 400]){ log.event(t, 'x'); log.frame(t, 'PLAY', [w, w]); }
  const one = JSON.parse(log.toJSON(250.4));
  assert.deepEqual(one.events.map(e => e.t), [300, 400]); assert.deepEqual(one.frames.map(f => f[0]), [300, 400]);
});
test('outside the match only every 4th look is kept, so a long evening fits', () => {
  const log = new DebugLog(), w = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const phase of ['SETUP', 'READY', 'COUNT', 'PLAY', 'PAUSE']) for (let i = 0; i < 40; i++) log.frame(i, phase, [w, w]);
  const kept = phase => log.frames.filter(f => f[1] === phase).length;
  assert.deepEqual(['SETUP', 'READY', 'COUNT', 'PLAY', 'PAUSE'].map(kept), [10, 10, 40, 40, 40]);
});
