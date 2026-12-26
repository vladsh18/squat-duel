import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces } from '../src/clips.js';

const have = (...lines) => new Map(lines.map(text => [pieces.key(text), text]));

test('a whole recorded line is one piece', () => {
  assert.deepEqual(pieces('Stand tall and hold still.', have('stand tall and hold still')), [{ clip: 'stand tall and hold still', pause: 0 }]);
});
test('a name and what follows are two recordings, with the pause of the comma between them', () => {
  const [name, rest] = pieces('Dana, a step back.', have('Dana', 'a step back'));
  assert.equal(name.clip, 'Dana'); assert.equal(rest.clip, 'a step back'); assert.ok(name.pause > 0 && rest.pause === 0);
});
test('a full stop pauses longer than a comma', () => {
  const pause = text => pieces(text, have('Dana', 'lower'))[0].pause;
  assert.ok(pause('Dana. Lower.') > pause('Dana, lower.')); assert.ok(pause('Dana, lower.') > pause('Dana lower.'));
});
test('the fewest recordings win', () => {
  assert.deepEqual(pieces('60 seconds. Get ready.', have('60', 'seconds', 'get ready', '60 seconds. Get ready')).length, 1);
});
test('only what was never recorded is spoken live', () => {
  assert.deepEqual(pieces('Hi Zebulon.', have('Hi', 'Dana')).map(p => p.clip ?? `(${p.live})`), ['Hi', '(Zebulon)']);
  assert.deepEqual(pieces('Mary Jo, lower.', have('lower')).map(p => p.clip ?? `(${p.live})`), ['(Mary Jo)', 'lower']);
});
test('a line without any recording is spoken live as it is written', () => {
  assert.deepEqual(pieces('Hello there, you!', have('lower')), [{ live: 'Hello there, you!', pause: 0 }]);
});
test('Hebrew lines are found too', () => {
  assert.deepEqual(pieces('דנה, צעד אחורה.', have('דנה', 'צעד אחורה')).map(p => p.clip), ['דנה', 'צעד אחורה']);
});
