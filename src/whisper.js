// Runs OpenAI's Whisper (base, multilingual) on this computer, for short phrases.
// The two model files were made smaller and quicker by tools/shrink-models.py: they read
// 4 seconds of sound, not 30, and prepare it once for all the phrases it is compared with.

const RATE = 16000, FFT = 400, HOP = 160, MELS = 80, BINS = FFT / 2 + 1;
const FRAMES = 400;                             // 4 s of sound, 100 pictures a second

/* ------------------------- sound -> mel picture ------------------------- */
const window_ = Float32Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT));
const COS = Float32Array.from({ length: FFT }, (_, i) => Math.cos(2 * Math.PI * i / FFT));
const SIN = Float32Array.from({ length: FFT }, (_, i) => Math.sin(2 * Math.PI * i / FFT));

const toMel = hz => hz < 1000 ? hz * 3 / 200 : 15 + 27 * Math.log(hz / 1000) / Math.log(6.4);
const toHz = mel => mel < 15 ? mel * 200 / 3 : 1000 * Math.exp((mel - 15) * Math.log(6.4) / 27);
const FILTERS = Array.from({ length: MELS }, (_, m) => {
  const at = k => toHz(toMel(RATE / 2) * (m + k) / (MELS + 1));
  const lo = at(0), mid = at(1), hi = at(2), weights = [];
  for (let bin = 0; bin < BINS; bin++){
    const hz = bin * RATE / FFT, w = Math.min((hz - lo) / (mid - lo), (hi - hz) / (hi - mid));
    if (w > 0) weights.push([bin, w * 2 / (hi - lo)]);
  }
  return weights;
});

export function melPicture(pcm, frames){
  const out = new Float32Array(MELS * frames).fill(-10);
  const used = Math.min(frames, Math.floor(pcm.length / HOP) + 1);
  const half = FFT / 2, even = new Float32Array(half + 1), odd = new Float32Array(half + 1), power = new Float32Array(BINS);
  let loudest = -10;
  for (let t = 0; t < used; t++){
    const at = i => (pcm[Math.abs(t * HOP - half + i)] || 0) * window_[i];
    // waves are symmetric, so each pair of samples around the middle needs only one step (sample 0 is always 0)
    for (let i = 1; i < half; i++){ const a = at(i), b = at(FFT - i); even[i] = a + b; odd[i] = a - b; }
    even[half] = at(half);
    for (let bin = 0; bin < BINS; bin++){
      let re = 0, im = 0;
      for (let i = 1, a = bin; i <= half; i++, a = (a + bin) % FFT){ re += even[i] * COS[a]; im += odd[i] * SIN[a]; }
      power[bin] = re * re + im * im;
    }
    for (let m = 0; m < MELS; m++){
      let sum = 0;
      for (const [bin, w] of FILTERS[m]) sum += power[bin] * w;
      const v = out[m * frames + t] = Math.log10(Math.max(1e-10, sum));
      if (v > loudest) loudest = v;
    }
  }
  return out.map(v => (Math.max(v, loudest - 8) + 4) / 4);
}

/* ------------------------------ words <-> tokens ------------------------------ */
const END = 50257, WORDS = 51865;               // first token that is not text; how many there are
const START = { en: [50258, 50259, 50359, 50363], he: [50258, 50279, 50359, 50363] };    // "a transcript, in this language, no times"

export class Tokens {
  // list: one word piece per line, as the two earlier pieces it joins. Its number is 256 + its line.
  constructor(list){
    // pieces spell bytes with printable characters; the first 256 are the bytes themselves
    const plain = b => (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174;
    const bytes = [...Array(256).keys()], sorted = [...bytes.filter(plain), ...bytes.filter(b => !plain(b))];
    this.char = []; this.byte = new Map();
    for (let b = 0, extra = 256; b < 256; b++) this.byte.set(this.char[b] = String.fromCharCode(plain(b) ? b : extra++), b);
    const pairs = list.split('\n');
    this.rank = new Map(pairs.map((pair, i) => [pair, i]));
    this.text = [...sorted.map(b => this.char[b]), ...pairs.map(pair => pair.replace(' ', ''))];
    this.ids = new Map(this.text.map((t, id) => [t, id]));
  }
  encode(text){
    return text.trim().split(/\s+/).flatMap(word => {
      const p = [...new TextEncoder().encode(' ' + word)].map(b => this.char[b]);
      for (;;){
        let best = Infinity, at = -1;
        for (let i = 0; i + 1 < p.length; i++){
          const r = this.rank.get(p[i] + ' ' + p[i + 1]) ?? Infinity;
          if (r < best){ best = r; at = i; }
        }
        if (at < 0) return p.map(t => this.ids.get(t));
        p.splice(at, 2, p[at] + p[at + 1]);
      }
    });
  }
  decode(ids){
    return new TextDecoder().decode(Uint8Array.from(ids.flatMap(id => [...(this.text[id] ?? '')].map(c => this.byte.get(c))))).trim();
  }
}

// Phrases with the same first piece (head) are equally likely so far, so all of them stay or none. Takes at least
// `keep` phrases and at least `heads` different beginnings: nine Hebrew commands on one screen start with "ש".
export function shortlist(ranked, keep, heads){
  const seen = new Set(), end = ranked.findIndex(({ head }, i) => !seen.has(head) && (i >= keep && seen.size >= heads || !seen.add(head)));
  return ranked.slice(0, end < 0 ? undefined : end).map(({ text }) => text);
}

/* ------------------------------ the recognizer ------------------------------ */
export class Whisper {
  // read(name) returns the bytes of a model file
  static async load(ort, read){
    const w = new Whisper(), open = async name => ort.InferenceSession.create(await read(name));
    w.ort = ort;
    [w.encoder, w.decoder, w.tokens] = await Promise.all([open('encoder.onnx'), open('decoder.onnx'),
      read('pieces.txt').then(list => new Tokens(new TextDecoder().decode(list)))]);
    return w;
  }
  // pcm: 16 kHz mono samples. The result goes to the methods below.
  listen(pcm){
    return this.encoder.run({ input_features: new this.ort.Tensor('float32', melPicture(pcm, FRAMES), [1, MELS, FRAMES]) });
  }
  // rows: token lists. places: [row, position] pairs. Returns sure(i, id): the log probability that
  // token `id` comes right after place i.
  async #next(sound, rows, places){
    const long = Math.max(...rows.map(r => r.length)), whole = list => BigInt64Array.from(list, BigInt);
    const input_ids = new this.ort.Tensor('int64', whole(rows.flatMap(r => [...r, ...Array(long - r.length).fill(END)])), [rows.length, long]);
    const at = new this.ort.Tensor('int64', whole(places.map(([row, k]) => row * long + k)), [places.length]);
    const { sure } = await this.decoder.run({ ...sound, input_ids, places: at });
    return (i, id) => sure.data[i * WORDS + id];
  }
  // What was said, as free text, with how sure the model is (log probability).
  async write(sound, lang, max = 14){
    const said = [];
    let sure = 0;
    while (said.length < max){
      const ids = [...START[lang], ...said], next = await this.#next(sound, [ids], [[0, ids.length - 1]]);
      let top = 0; for (let id = 1; id <= END; id++) if (next(0, id) > next(0, top)) top = id;
      sure += next(0, top);
      if (top === END) break;
      said.push(top);
    }
    return { text: this.tokens.decode(said), sure, length: said.length + 1 };
  }
  // The phrases whose first piece fits best: a quick way to shorten a long list. For heads see shortlist().
  async likeliest(sound, lang, phrases, keep, heads = 0){
    const next = await this.#next(sound, [START[lang]], [[0, START[lang].length - 1]]);
    const ranked = phrases.map(text => ({ text, head: this.tokens.encode(text)[0] })).sort((a, b) => next(0, b.head) - next(0, a.head));
    return heads ? shortlist(ranked, keep, heads) : ranked.slice(0, keep).map(({ text }) => text);
  }
  // How likely each known phrase is, as a log probability.
  async score(sound, lang, phrases){
    const start = START[lang], stop = this.tokens.encode('a.').at(-1), coded = phrases.map(t => this.tokens.encode(t));
    const places = coded.flatMap((c, row) => [...c, END].map((_, k) => [row, start.length - 1 + k]));
    const next = await this.#next(sound, coded.map(c => [...start, ...c]), places);
    let i = 0;
    return coded.map(c => {
      let sum = 0;
      for (const id of c) sum += next(i++, id);
      const end = Math.max(next(i, END), next(i, stop)); i++;
      return sum + end;
    });
  }
}
