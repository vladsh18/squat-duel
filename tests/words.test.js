import test from 'node:test';
import assert from 'node:assert/strict';
import { WORDS, COLORS } from '../src/words.js';
import { PHRASES } from '../src/commands.js';

test('every text exists in both languages', () => {
  for (const [key, both] of Object.entries(WORDS)) assert.equal(both.length, 2, key);
});
test('every word on the action bar is a command the game understands', () => {
  const plain = s => s.toLowerCase().replace('’', "'");
  for (const [i, lang] of ['en', 'he'].entries()){
    const all = Object.values(PHRASES).flatMap(p => p[lang]).map(s => s.toLowerCase());
    for (const [key, both] of Object.entries(WORDS)) if (/^do[A-Z]/.test(key)) assert.ok(all.includes(plain(both[i])), `${lang} ${both[i]}`);
  }
});
test('one phrase never means two things', () => {
  for (const lang of ['en', 'he']){
    const all = Object.values(PHRASES).flatMap(p => p[lang]);
    assert.deepEqual(all.filter((p, i) => all.indexOf(p) !== i), []);
  }
  assert.equal(Object.keys(COLORS).length, 6);
});

test('the local-only rule is the same in both servers and in sw.js', async () => {
  const { readFile } = await import('node:fs/promises');
  const rule = async f => /default-src 'self';[^"\\]*/.exec(await readFile(new URL('../' + f, import.meta.url), 'utf8'))[0];
  const [a, b, c] = await Promise.all(['sw.js', 'tools/serve.pl', 'tools/serve.ps1'].map(rule));
  assert.equal(a, b); assert.equal(a, c);
});

test('the choices of who plays are shown with words the game understands', async () => {
  const { LINES } = await import('../src/guide.js');
  for (const [i, lang] of ['en', 'he'].entries()){
    assert.ok(PHRASES.join[lang].includes(WORDS.newPlayer[i])); assert.ok(PHRASES.guest[lang].includes(WORDS.doGuest[i]));
    assert.ok(LINES[lang].whoPlays({ color: '' }).includes(lang === 'en' ? 'just play' : WORDS.doGuest[i]));
  }
});
test('texts with a gap have it in both languages', () => {
  for (const key of ['who', 'instead', 'stays']) for (const text of WORDS[key]) assert.equal(text.split('*').length, 2, text);
});
test('players the game knows are greeted by name', async () => {
  const { LINES } = await import('../src/guide.js');
  for (const lang of ['en', 'he']){
    const known = LINES[lang].ready({ names: 'Dana', friends: true }), other = LINES[lang].ready({ names: 'Dana', friends: false });
    assert.ok(known.includes('Dana') && other.includes('Dana')); assert.notEqual(known, other);
  }
});
test('the game and package.json agree on the version', async () => {
  const { VERSION } = await import('../src/version.js'), { readFileSync } = await import('node:fs');
  assert.equal(VERSION, JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version);
});
