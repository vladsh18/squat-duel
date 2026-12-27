import test from 'node:test';
import assert from 'node:assert/strict';
import { PHRASES, SPELLED, clear, decide, pickName } from '../src/commands.js';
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
// Scores the model gave to a clear voice. It likes the common word "סיום" also when someone says "שיאים".
const said = (...list) => list.map(([text, score]) => ({ what: Object.keys(PHRASES).find(w => PHRASES[w].he.includes(text)), text, score }));
test('"שיאים" is not taken for "סיום", and the other way round', () => {
  assert.equal(decide(said(['סיום', -5.9], ['שיאים', -8.8], ['שוב', -13.3])).what, 'board');
  assert.equal(decide(said(['סיום', -5.5], ['שיאים', -8.4], ['לסיים', -11.5])).what, 'board');
  assert.equal(decide(said(['סיום', -1.7], ['שיאים', -13.6], ['שוב', -9.6])).what, 'stop');
  assert.equal(decide(said(['לסיים', -4.8], ['סיום', -7.2], ['שיאים', -10.7])).what, 'stop');
  assert.equal(decide(said(['סיום', -5.9])).what, 'stop', 'where nobody can ask for high scores');
});
test('an early guess between those two waits for the whole word', () => {
  assert.ok(clear(said(['סיום', -1.7], ['שיאים', -13.6]))); assert.ok(!clear(said(['סיום', -4], ['שיאים', -8.5])));
});
test('a spelling for the model belongs to a phrase that exists', () => {
  const all = Object.values(PHRASES).flatMap(p => [...p.en, ...p.he]);
  for (const [text, spelled] of Object.entries(SPELLED)){ assert.ok(all.includes(text), text); assert.ok(!all.includes(spelled), spelled); }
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
