import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { starter } from '../tools/start.mjs';

test('npm start uses what each system already has', () => {
  assert.equal(starter('darwin').program, '/bin/zsh');
  assert.equal(starter('win32').program, 'powershell');
  assert.equal(starter('linux').program, 'perl');
});
test('the files npm start runs are there', () => {
  for (const system of ['darwin', 'win32', 'linux']) assert.ok(existsSync(starter(system).file), system);
});
test('only Linux still needs its browser opened: the other two do that themselves', () => {
  assert.equal(starter('darwin').open, undefined);
  assert.equal(starter('win32').open, undefined);
  assert.deepEqual(starter('linux').open, ['xdg-open', 'http://localhost:8777']);
});
