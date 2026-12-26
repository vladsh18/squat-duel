import test from 'node:test';
import assert from 'node:assert/strict';
import { PHRASES, decide, pickName } from '../src/commands.js';
import { NAMES } from '../src/names.js';

test('a clear command is obeyed', () => {
  assert.equal(decide([{ what: 'stop', score: -9 }, { what: 'start', score: -2 }]).what, 'start');
});
test('two ways to say the same thing do not compete', () => {
  assert.equal(decide([{ what: 'start', score: -2 }, { what: 'start', score: -2.1 }, { what: 'stop', score: -8 }]).what, 'start');
});
test('unlikely or undecided speech is not a command', () => {
  assert.equal(decide([{ what: 'start', score: -13 }]), null);
  assert.equal(decide([{ what: 'start', score: -3 }, { what: 'stop', score: -4 }]), null);
  assert.equal(decide([]), null);
});
test('every command can be said in both languages, and no phrase means two things', () => {
  for (const lang of ['en', 'he']){
    const seen = new Map();
    for (const [what, ways] of Object.entries(PHRASES)){
      assert.ok(ways[lang].length, `${what} in ${lang}`);
      for (const w of ways[lang]){ assert.ok(!seen.has(w), w); seen.set(w, what); }
    }
  }
});
test('names: known list, introductions, small mishearings', () => {
  assert.equal(pickName('', { what: 'Dana', score: -1 }, 'en'), 'Dana');
  assert.equal(pickName('My name is Dama.', { what: 'Tim', score: -20 }, 'en'), 'Dana');
  assert.equal(pickName('קוראים לי דנה', { what: 'רון', score: -20 }, 'he'), 'דנה');
});
test('names: new ones are kept, noise is not', () => {
  assert.equal(pickName('Zephyrine', { what: 'Tim', score: -20 }, 'en'), 'Zephyrine');
  assert.equal(pickName('zorbax', { what: 'Tim', score: -20 }, 'en', ['Zorbax']), 'Zorbax');
  for (const junk of ['', '...', '21', 'I need some water please', 'ṣymal ṣymal']) assert.equal(pickName(junk, { what: 'Tim', score: -20 }, 'en'), null, junk);
});
test('the name lists hold clean names', () => {
  for (const n of NAMES.he) assert.match(n, /^[\u05d0-\u05ea]+$/);
  for (const n of NAMES.en) assert.match(n, /^[A-Z][a-z]+$/);
});
