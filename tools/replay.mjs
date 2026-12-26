#!/usr/bin/env node
// Investigate a saved debug log:
//   npm run replay -- squat-duel-log.json
//   npm run replay -- squat-duel-log.json depth=0.7     (try a different rule)
import { readFileSync } from 'node:fs';
import { replay } from '../src/debug-log.js';

const [file, ...rules] = process.argv.slice(2);
if (!file){ console.error('Usage: npm run replay -- <log.json> [rule=value ...]'); process.exit(1); }
const data = JSON.parse(readFileSync(file, 'utf8'));
const changes = Object.fromEntries(rules.map(r => { const [k, v] = r.split('='); return [k, Number(v)]; }));
for (const [k, v] of Object.entries(changes))
  if (!(k in data.rules) || Number.isNaN(v)){
    console.error(`Unknown rule "${k}". Rules: ${Object.keys(data.rules).join(', ')}`); process.exit(1); }

console.log('Setup:', data.info);
if (data.droppedFrames) console.log(`Note: the oldest ${data.droppedFrames} frames were dropped, so early squats may be missing.`);
console.log('\nEvents (seconds):');
for (const { t, type, ...rest } of data.events){
  if (type === 'calibrated') delete rest.refs;
  console.log(`${(t / 1000).toFixed(2).padStart(8)}  ${type.padEnd(12)} ${Object.keys(rest).length ? JSON.stringify(rest) : ''}`);
}
const tally = list => `${list.filter(x => x === 'ok').length} correct, not counted: ${list.filter(x => x !== 'ok').join(' ') || 'none'}`;
replay(data, changes).forEach((duel, i) => duel.players.forEach((p, n) => {
  console.log(`\nDuel ${i + 1}, player ${n + 1}\n  in the game: ${tally(p.recorded)}\n  replayed:    ${tally(p.replayed)}`);
  const m = v => `${Math.round(Math.abs(v) * 135)} cm`;                 // a body length is about 1.35 m
  if (p.spot) console.log(`  foot spot:   at most ${m(p.spot.near)} ${p.spot.near < 0 ? 'back' : 'forward'}, ${m(p.spot.side)} sideways; not judged in ${p.spot.out} frames`);
  const bars = '▁▂▃▄▅▆▇█', step = Math.max(1, Math.ceil(p.timeline.length / 110));
  let line = '';
  for (let k = 0; k < p.timeline.length; k += step){
    const d = Math.max(...p.timeline.slice(k, k + step).map(x => x[1]));
    line += bars[Math.max(0, Math.min(7, Math.floor(d * 8)))];
  }
  if (line) console.log(`  depth:       ${line}`);
}));
