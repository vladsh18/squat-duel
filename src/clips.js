// The game's voice is recorded: every fixed line, the colors, the numbers and common first names.
// Here a sentence is put together from those recordings. Whatever nobody recorded, such as an
// unusual name, is left for the computer's own voice.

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
