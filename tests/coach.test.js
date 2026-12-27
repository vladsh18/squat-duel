import test from 'node:test';
import assert from 'node:assert/strict';
import { Coach } from '../src/coach.js';

// Runs the setup at 30 looks a second. see: 'ok', 'cut' (part of the body), 'gone' for each player.
function setup({ voice = () => true } = {}){
  const coach = new Coach(), said = []; let now = 1000;
  const say = (key, who) => { if (!voice(key)) return false; said.push(who === undefined ? key : `${key} ${who}`); return true; };
  const go = (ms, a, b, low = ['', '']) => { for (const end = now + ms; now < end; now += 33) coach.look(now, [a, b], low, say); return said; };
  return { coach, said, go };
}

test('nobody there: asks one player at a time, and then waits', () => {
  const t = setup(); t.go(1000, 'gone', 'gone'); assert.deepEqual(t.said, []);
  t.go(2000, 'gone', 'gone'); assert.deepEqual(t.said, ['enter 0']);
  t.go(5000, 'gone', 'gone'); assert.deepEqual(t.said, ['enter 0', 'enter 1']);
  t.go(5000, 'gone', 'gone'); assert.equal(t.said.length, 2);
});
test('someone walking into place is left alone', () => {
  const t = setup(); t.go(600, 'gone', 'gone'); t.go(900, 'cut', 'cut'); t.go(3000, 'ok', 'ok');
  assert.deepEqual(t.said, ['still']);
});
test('both in place: one "still", once', () => {
  const t = setup(); t.go(8000, 'ok', 'ok'); assert.deepEqual(t.said, ['still']);
});
test('flickering tracking does not make the voice change its mind', () => {
  const t = setup(); t.go(1500, 'ok', 'ok');
  for (let i = 0; i < 20; i++){ t.go(300, 'ok', 'cut'); t.go(300, 'ok', 'ok'); t.go(200, 'gone', 'ok'); t.go(300, 'ok', 'ok'); }
  assert.deepEqual(t.said, ['still']);
});
test('whoever steps back hears when it is enough, unless both are done', () => {
  const t = setup(); t.go(2000, 'cut', 'gone'); assert.deepEqual(t.said, ['stepBack 0']);
  t.go(2000, 'ok', 'gone'); assert.equal(t.said[1], 'wait 0');
  t.go(6000, 'ok', 'gone'); assert.deepEqual(t.said, ['stepBack 0', 'wait 0', 'enter 1']);
  t.go(3000, 'ok', 'ok'); assert.deepEqual(t.said, ['stepBack 0', 'wait 0', 'enter 1', 'still']);
});
test('someone who came by themselves is not told to wait', () => {
  const t = setup(); t.go(9000, 'ok', 'gone'); assert.deepEqual(t.said, ['enter 1']);
});
test('reminders come rarely, and ever more rarely', () => {
  const t = setup(); t.go(60000, 'ok', 'cut');
  assert.deepEqual(t.said, ['stepBack 1', 'stepBack 1', 'stepBack 1']);
});
test('a different correction for the same player gives them time first', () => {
  const t = setup(); t.go(1500, 'ok', 'gone'); assert.deepEqual(t.said, ['enter 1']);
  t.go(2500, 'ok', 'cut'); assert.equal(t.said.length, 1);
  t.go(3500, 'ok', 'cut'); assert.deepEqual(t.said, ['enter 1', 'stepBack 1']);
});
test('a line that could not be said yet is tried again', () => {
  let quiet = false; const t = setup({ voice: () => quiet });
  t.go(3000, 'cut', 'ok'); quiet = true; t.go(200, 'cut', 'ok'); assert.deepEqual(t.said, ['stepBack 0']);
});
test('standing bent while being measured gets its own advice', () => {
  const t = setup(); t.go(3000, 'ok', 'ok'); t.go(2000, 'ok', 'ok', ['', 'bent']); assert.deepEqual(t.said, ['still', 'tall 1']);
});
test('someone who stays on a chair hears it three times at most, also while the other one is away', () => {
  const t = setup(); t.go(90000, 'gone', 'ok', ['', 'sitting']);
  assert.equal(t.said.filter(s => s === 'tall 1').length, 3); assert.ok(t.said.includes('enter 0'));
});
test('an empty room is not talked to', () => {
  const t = setup(); t.go(600000, 'gone', 'gone'); assert.deepEqual(t.said, ['enter 0', 'enter 1']);
  t.go(8000, 'ok', 'gone'); assert.equal(t.said.filter(s => s === 'enter 1').length, 2);        // someone is back: once more
});
test('coming and going does not start the reminders over, but a real break does', () => {
  const t = setup();
  for (let i = 0; i < 40; i++){ t.go(3000, 'ok', 'gone'); t.go(3000, 'ok', 'ok'); }
  assert.ok(t.said.filter(s => s === 'enter 1').length <= 3, t.said.join(', '));
  t.go(8000, 'ok', 'ok'); const before = t.said.length; t.go(3000, 'ok', 'gone'); assert.equal(t.said[before], 'enter 1');
});
test('whoever wants to start hears again what is missing', () => {
  const t = setup(); t.go(120000, 'ok', 'cut'); const before = t.said.length;
  t.coach.ask(); t.go(200, 'ok', 'cut'); assert.deepEqual(t.said.slice(before), ['stepBack 1']);
});
test('going back into place a moment later is not explained all over again', () => {
  const t = setup(); t.go(4000, 'ok', 'ok'); t.go(800, 'ok', 'cut'); t.go(4000, 'ok', 'ok'); assert.deepEqual(t.said, ['still']);
});

// When each player was in view, from a real evening: one far too close, one walking in and out. [ms, player 0, player 1]
const EVENING = [[0, 'cut', 'cut'], [275, 'cut', 'gone'], [5234, 'cut', 'cut'], [5858, 'gone', 'cut'], [9200, 'cut', 'cut'], [10233, 'gone', 'cut'],
  [11233, 'cut', 'cut'], [11667, 'cut', 'gone'], [12233, 'gone', 'gone'], [12666, 'cut', 'gone'], [23266, 'cut', 'cut'], [23666, 'cut', 'ok'],
  [23900, 'cut', 'cut'], [23966, 'cut', 'ok'], [23999, 'cut', 'cut'], [24066, 'ok', 'cut'], [24100, 'cut', 'cut'], [24434, 'cut', 'ok'],
  [24466, 'ok', 'cut'], [24499, 'ok', 'ok'], [24533, 'cut', 'ok'], [24634, 'cut', 'cut'], [25100, 'cut', 'gone'], [25233, 'ok', 'gone'],
  [25266, 'cut', 'gone'], [25366, 'ok', 'gone'], [25400, 'cut', 'gone'], [25466, 'ok', 'gone'], [25500, 'cut', 'gone'], [25633, 'ok', 'gone'],
  [25700, 'cut', 'gone'], [25799, 'ok', 'gone'], [26633, 'gone', 'gone'], [27700, 'ok', 'gone'], [31999, 'cut', 'gone'], [32100, 'ok', 'gone'],
  [32567, 'gone', 'gone'], [35734, 'gone', 'ok'], [36167, 'gone', 'gone'], [71734, 'ok', 'gone'], [73433, 'ok', 'ok'], [77700, 'ok', 'ok']];
test('a real evening of 78 seconds of walking about needs few words', () => {
  const t = setup(); let whole = [-1e9, -1e9];
  for (let i = 1; i < EVENING.length; i++){
    const [from, ...see] = EVENING[i - 1], at = EVENING[i][0];
    see.forEach((s, p) => { if (s === 'ok') whole[p] = at; });
    t.go(at - from, ...see.map((s, p) => from - whole[p] < 400 ? 'ok' : s));         // short gaps are forgiven before the coach sees them
  }
  assert.ok(t.said.length <= 11, t.said.join(', ')); assert.equal(t.said.at(-1), 'still');
});
