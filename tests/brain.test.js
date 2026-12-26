import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain } from '../src/brain.js';

let worker;
globalThis.Worker = class { constructor(){ worker = this; this.sent = []; } postMessage(m){ this.sent.push(m); } };

test('when the background worker cannot start, nobody is left waiting', async () => {
  const brain = new Brain(), first = brain.ask('loadEyes');
  worker.onerror({});
  await assert.rejects(first); await assert.rejects(brain.ask('loadEars'));
  assert.equal(brain.busy, false);
});
test('one mistake in a running worker does not end it', async () => {
  const brain = new Brain(), first = brain.ask('a'); worker.onmessage({ data: { id: 0, result: 1 } });
  assert.equal(await first, 1);
  const second = brain.ask('b'); worker.onerror({ message: 'oops' }); await assert.rejects(second);
  worker.onmessage({ data: { id: 1, result: 9 } });       // too late, nobody waits for it
  const third = brain.ask('c'); worker.onmessage({ data: { id: 2, result: 3 } });
  assert.equal(await third, 3);
});
