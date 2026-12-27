// Runs the speech and face models away from the page, so counting never waits.
import * as ort from '../vendor/onnxruntime/ort.wasm.min.mjs';
import { Whisper } from './whisper.js';
import { FaceReader } from './faces.js';
import { LIMITS, PHRASES, SPELLED, STRICT, clear, decide, pickName } from './commands.js';
import { NAMES } from './names.js';

const vendor = new URL('../vendor/', import.meta.url).href;
ort.env.wasm.wasmPaths = vendor + 'onnxruntime/';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, navigator.hardwareConcurrency >> 1)) : 1;
ort.env.logLevel = 'error';
const from = folder => async name => {
  const r = await fetch(`${vendor}${folder}/${name}`);
  if (!r.ok) throw new Error(`Missing file: vendor/${folder}/${name}`);
  return new Uint8Array(await r.arrayBuffer());
};
let speech, faces;
const ears = () => speech ??= Whisper.load(ort, from('whisper'));
const eyes = () => faces ??= FaceReader.load(ort, from('faces'));

// Commands are understood in both languages at any time. Scoring takes time per phrase, so
// only those whose beginning fits are scored in full.
const SCORED = 10, BEGINNINGS = 4;
// same: commands that do the same thing on this screen, so they do not compete.
// own: the language the game speaks. The other one works too, but has to be clearer: without
// this, English "again" often beat Hebrew words that the model spells badly.
const FOREIGN = 2.5;
// homely: commands taken in the game's own language only. A short "yes" fits half of what is said in Hebrew.
async function commands(w, sound, allowed, same = {}, own = '', homely = []){
  const heard = [];
  for (const lang of ['en', 'he']){
    const every = allowed.filter(what => !own || lang === own || !homely.includes(what)).flatMap(what => PHRASES[what][lang].map(text => ({ what: same[what] ?? what, text, lang })));
    const near = every.length > SCORED ? new Set(await w.likeliest(sound, lang, every.map(p => p.text), SCORED, BEGINNINGS)) : null;
    const list = near ? every.filter(p => near.has(p.text)) : every;
    const scores = await w.score(sound, lang, list.map(p => SPELLED[p.text] ?? p.text));
    heard.push(...list.map((p, i) => ({ ...p, score: scores[i] - (own && lang !== own ? FOREIGN : 0) })));
  }
  return heard.sort((a, b) => b.score - a.score);
}

const JOBS = {
  loadEars: async () => { const w = await ears(); await w.score(await w.listen(new Float32Array(16000)), 'en', ['Start']); return ort.env.wasm.numThreads; },
  loadEyes: async () => { await eyes(); },
  async command({ pcm, allowed, same, own, strict, homely }){
    const limits = strict ? STRICT : LIMITS, w = await ears(), sound = await w.listen(pcm), heard = await commands(w, sound, allowed, same, own, homely);
    return { command: decide(heard, limits), clear: clear(heard, limits), heard: heard.slice(0, 3) };
  },
  async name({ pcm, allowed, lang, known, wrong, own }){
    const w = await ears(), sound = await w.listen(pcm);
    const command = decide(await commands(w, sound, allowed, {}, own));
    if (command && command.score > -5) return { command };
    const names = [...new Set([...known, ...NAMES[lang]])].filter(n => !wrong.includes(n));
    const few = [...new Set([...known.filter(n => !wrong.includes(n)).slice(-10), ...await w.likeliest(sound, lang, names, 30)])];
    const scores = await w.score(sound, lang, few);
    const heard = few.map((what, i) => ({ what, score: scores[i] })).sort((a, b) => b.score - a.score);
    if (command && command.score > heard[0].score) return { command };
    const text = heard[0].score > -5 ? '' : (await w.write(sound, lang)).text;       // only when the list does not settle it
    const name = pickName(text, heard[0], lang, known);
    return { name: wrong.includes(name) ? heard[0].what : name };
  },
  face: async ({ pixels }) => (await eyes()).look(pixels),
  everyone: async ({ pixels }) => (await eyes()).find(pixels),
};

let line = Promise.resolve();                                  // one job at a time, in order
onmessage = ({ data: { id, job, ...input } }) => {
  line = line.then(async () => {
    const began = performance.now();
    try { const result = await JOBS[job](input); postMessage({ id, result, ms: Math.round(performance.now() - began) }); }
    catch (problem){ postMessage({ id, problem: String(problem?.message || problem) }); }
  });
};
