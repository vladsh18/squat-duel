// What has to be recorded for the game's voice, worked out from the lines themselves:
//   node tools/voice-script.mjs he
import { LINES } from '../src/guide.js';
import { pieces } from '../src/clips.js';
import { COLORS } from '../src/words.js';

const HOLE = '\u0001';                                 // where a name, a color or a score goes
export const HIGHEST = 60;                             // squats counted out loud from a recording
export function script(lang){
  const he = lang === 'he', all = new Map(), add = text => { const key = pieces.key(text); if (key && !all.has(key)) all.set(key, text.trim()); };
  for (const [key, line] of Object.entries(LINES[lang]))
    for (const who of [0, 1]) for (const apart of [0, 1, 4]) for (const behind of [0, 3]) for (const game of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
      for (const friends of [true, false]) for (const told of [true, false]) for (const n of ['count', 'photoPick'].includes(key) ? [1, 2, 3, 4, 5] : [HOLE]) for (const secs of [15, 30, 60, 90])
        for (const color of key === 'whoPlays' ? Object.values(COLORS).map(c => c[Number(he)]) : [HOLE]){
          const score = value => ({ valueOf: () => value, toString: () => HOLE });         // counts like a number, reads as a hole
          for (const text of [line({ who, apart, behind, game, friends, told, n, secs, color, name: HOLE, names: HOLE, heard: HOLE, a: score(9 + apart), b: score(9) })].flat())
            for (const part of text.split(HOLE)) for (const sentence of part.match(/[^.!?:]+[.!?:]*/g) ?? []) add(sentence.replace(/^[\s,.]+/, ''));
        }
  add(he ? 'משחק' : 'Game');
  for (const c of Object.values(COLORS)) add(c[Number(he)]);
  for (let n = 1; n <= HIGHEST; n++) add(String(n));
  return [...all.values()];
}
if (process.argv[1]?.endsWith('voice-script.mjs')) console.log(script(process.argv[2] ?? 'en').join('\n'));
