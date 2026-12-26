// The game's English voice is recorded: every fixed line, the colors and the numbers. Here a sentence is
// put together from those recordings. A player's name is left for the computer's own voice.

export const SENTENCE = 260;                                      // ms of silence after a sentence
const PAUSES = [[/[.!?:]/, SENTENCE], [/[,;]/, 90]], JOINED = 0;  // and after other pieces
const word = text => text.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

// recorded: Map from pieces.key(text) to a recording. Returns [{ clip } or { live: text }, each with a pause after it].
export function pieces(text, recorded){
  const raw = text.trim().split(/\s+/), words = raw.map(word), n = raw.length;
  // best[i]: the cheapest way to say everything from word i on. A live word costs far more than another recording.
  const best = Array(n + 1); best[n] = { cost: 0 };
  for (let i = n - 1; i >= 0; i--){
    best[i] = { cost: best[i + 1].cost + 100, to: i + 1 };
    for (let j = i + 1; j <= n; j++){
      const clip = recorded.get(words.slice(i, j).join(' '));
      if (clip !== undefined && best[j].cost + 1 < best[i].cost) best[i] = { cost: best[j].cost + 1, to: j, clip };
    }
  }
  const list = [];
  for (let i = 0; i < n; i = best[i].to){
    const { clip, to } = best[i], said = raw.slice(i, to).join(' '), last = list.at(-1);
    if (clip === undefined && last?.live){ last.live += ' ' + said; last.end = to; }
    else list.push({ ...clip === undefined ? { live: said } : { clip }, end: to });
  }
  const whole = list.length === 1;
  return list.map(({ end, ...piece }) => {
    if (piece.live && !whole) piece.live = piece.live.replace(/[.,!?:;]+$/, '');
    const mark = end < n ? raw[end - 1].at(-1) : '';
    return { ...piece, pause: end < n ? PAUSES.find(([sign]) => sign.test(mark))?.[1] ?? JOINED : 0 };
  });
}
pieces.key = text => text.trim().split(/\s+/).map(word).filter(Boolean).join(' ');

// voice/en.mp3 holds all recordings one after the other, voice/en.json says which bytes are which line.
// tools/voice-script.mjs lists what has to be recorded, tools/voice-pack.py makes the two files.
export class Clips {
  constructor({ fetch = (...a) => globalThis.fetch(...a), makeAudio = () => new AudioContext() } = {}){
    Object.assign(this, { fetch, makeAudio }); this.sets = new Map(); this.loading = new Map(); this.audio = null;
  }
  // Without recordings the computer's own voice says everything, so a missing file is not an error.
  load(lang){
    if (!this.loading.has(lang)) this.loading.set(lang, this.#read(lang).catch(() => this.loading.delete(lang)));
    return this.loading.get(lang);
  }
  async #read(lang){
    const get = async name => { const reply = await this.fetch(new URL(`../voice/${name}`, import.meta.url)); if (!reply.ok) throw new Error(name); return reply; };
    const [index, sound] = await Promise.all([get(lang + '.json').then(r => r.json()), get(lang + '.mp3').then(r => r.arrayBuffer())]);
    this.sets.set(lang, new Map(Object.entries(index).map(([text, [from, to]]) => [text, { bytes: sound.slice(from, to), sound: null }])));
  }
  has(lang){ return this.sets.has(lang); }
  pieces(text, lang){ return pieces(text, this.sets.get(lang)); }
  // Returns how to stop it.
  play(clip, done){
    const audio = this.audio ??= this.makeAudio(); let stopped = false, source = null, volume = null;
    clip.sound ??= audio.decodeAudioData(clip.bytes.slice(0));                       // decoding empties what it is given
    Promise.all([clip.sound, audio.state === 'running' || audio.resume()]).then(([buffer]) => {
      if (stopped) return;
      volume = audio.createGain(); source = audio.createBufferSource(); source.buffer = buffer; source.onended = done;
      source.connect(volume).connect(audio.destination); source.start();
    }).catch(done);
    return () => { stopped = true; if (!source) return; volume.gain.setTargetAtTime(0, audio.currentTime, .02); source.stop(audio.currentTime + .1); };
  }
}
