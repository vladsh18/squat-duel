import test from 'node:test';
import assert from 'node:assert/strict';
import { script } from '../tools/voice-script.mjs';
import { LINES } from '../src/guide.js';
import { pieces } from '../src/clips.js';
import { COLORS } from '../src/words.js';

for (const lang of ['en', 'he']) test(`${lang}: every line can be said from recordings, and of a player's name only the name is live`, () => {
  const have = new Map(script(lang).map(text => [pieces.key(text), text])), i = Number(lang === 'he');
  for (const [name, other] of [[COLORS.blue[i], COLORS.yellow[i]], ['Zebulon', 'Zebulon']])
    for (const key of Object.keys(LINES[lang])) for (const who of [0, 1]) for (const apart of [0, 1, 4]) for (const behind of [0, 3]) for (const game of [1, 2, 7, 12])
      for (const friends of [true, false]) for (const told of [true, false]) for (const n of [1, 2, 3, 4, 5]) for (const secs of [15, 30, 60, 90])
        for (const text of [LINES[lang][key]({ who, apart, behind, game, friends, told, n, secs, name, names: `${name}, ${other}`, heard: name, color: COLORS.green[i], a: 38 + apart, b: 38 })].flat()){
          const live = pieces(text, have).filter(p => p.live && !/^Zebulon(, Zebulon)?$/.test(p.live)); assert.deepEqual(live, [], `${key}: ${text}`);
        }
});
test('nothing is recorded twice', () => {
  for (const lang of ['en', 'he']){ const keys = script(lang).map(pieces.key); assert.equal(new Set(keys).size, keys.length); }
});
test('a score of zero has a recording too', () => {
  for (const lang of ['en', 'he']) assert.ok(script(lang).includes('0'));
});
