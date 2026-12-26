import test from 'node:test';
import assert from 'node:assert/strict';
import { pieces, Clips } from '../src/clips.js';

const have = (...lines) => new Map(lines.map(text => [pieces.key(text), text]));

test('a whole recorded line is one piece', () => {
  assert.deepEqual(pieces('Stand tall and hold still.', have('stand tall and hold still')), [{ clip: 'stand tall and hold still', pause: 0 }]);
});
test('a name and what follows are two recordings, with the pause of the comma between them', () => {
  const [name, rest] = pieces('Dana, a step back.', have('Dana', 'a step back'));
  assert.equal(name.clip, 'Dana'); assert.equal(rest.clip, 'a step back'); assert.ok(name.pause > 0 && rest.pause === 0);
});
test('a full stop pauses longer than a comma', () => {
  const pause = text => pieces(text, have('Dana', 'lower'))[0].pause;
  assert.ok(pause('Dana. Lower.') > pause('Dana, lower.')); assert.ok(pause('Dana, lower.') > pause('Dana lower.'));
});
test('the fewest recordings win', () => {
  assert.deepEqual(pieces('60 seconds. Get ready.', have('60', 'seconds', 'get ready', '60 seconds. Get ready')).length, 1);
});
test('only what was never recorded is spoken live', () => {
  assert.deepEqual(pieces('Hi Zebulon.', have('Hi', 'Dana')).map(p => p.clip ?? `(${p.live})`), ['Hi', '(Zebulon)']);
  assert.deepEqual(pieces('Mary Jo, lower.', have('lower')).map(p => p.clip ?? `(${p.live})`), ['(Mary Jo)', 'lower']);
});
test('a line without any recording is spoken live as it is written', () => {
  assert.deepEqual(pieces('Hello there, you!', have('lower')), [{ live: 'Hello there, you!', pause: 0 }]);
});
test('Hebrew lines are found too', () => {
  assert.deepEqual(pieces('דנה, צעד אחורה.', have('דנה', 'צעד אחורה')).map(p => p.clip), ['דנה', 'צעד אחורה']);
});

// A browser's sound output, as far as the recordings need it.
function speaker(){
  const started = [];
  const audio = { state: 'running', currentTime: 5, destination: {}, resume: async () => {},
    decodeAudioData: async bytes => ({ is: Buffer.from(bytes).toString(), duration: 1 }),
    createGain: () => ({ gain: { value: 1, setTargetAtTime(){} }, connect(to){ return to; } }),
    createBufferSource: () => { const s = { connect(to){ return to; }, start(){ started.push(s); }, stop(at){ s.stopped = at; } }; return s; } };
  return { audio, started };
}
const files = { 'he.json': JSON.stringify({ 'דנה': [0, 3], 'צעד אחורה': [3, 7] }), 'he.mp3': 'AAABBBB' };
const fetcher = async url => { const name = String(url).split('/').at(-1), body = files[name]; return body ? new Response(body) : new Response('', { status: 404 }); };
const settle = () => new Promise(r => setTimeout(r, 5));

test('recordings of a language are there once loaded, and a missing language is simply not there', async () => {
  const clips = new Clips({ fetch: fetcher, makeAudio: () => speaker().audio });
  assert.ok(!clips.has('he')); await clips.load('he'); await clips.load('en'); assert.ok(clips.has('he')); assert.ok(!clips.has('en'));
});
test('plays exactly the bytes of that recording, and says when it is over', async () => {
  const s = speaker(), clips = new Clips({ fetch: fetcher, makeAudio: () => s.audio }); await clips.load('he');
  let over = 0; const [, back] = clips.pieces('דנה, צעד אחורה.', 'he'); clips.play(back.clip, () => over++); await settle();
  assert.equal(s.started[0].buffer.is, 'BBBB'); assert.equal(over, 0); s.started[0].onended(); assert.equal(over, 1);
});
test('a stopped recording fades out, also when it had not started yet', async () => {
  const s = speaker(), clips = new Clips({ fetch: fetcher, makeAudio: () => s.audio }); await clips.load('he');
  const [{ clip }] = clips.pieces('דנה', 'he');
  clips.play(clip, () => {})(); await settle(); assert.equal(s.started.length, 0);
  const stop = clips.play(clip, () => {}); await settle(); stop(); assert.ok(s.started[0].stopped > 5);
});
test('a broken recording does not hold up the game', async () => {
  const s = speaker(); s.audio.decodeAudioData = async () => { throw new Error('broken'); };
  const clips = new Clips({ fetch: fetcher, makeAudio: () => s.audio }); await clips.load('he');
  let over = 0; clips.play(clips.pieces('דנה', 'he')[0].clip, () => over++); await settle(); assert.equal(over, 1);
});
