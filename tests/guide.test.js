import test from 'node:test';
import assert from 'node:assert/strict';
import { Guide, LINES, LEVEL, pickVoice } from '../src/guide.js';
import { PHRASES } from '../src/commands.js';
import { pieces } from '../src/clips.js';

const voice = (name, lang, localService = true) => ({ name, lang, localService });
const MAC = [voice('Albert', 'en-US'), voice('Samantha', 'en-US'), voice('Carmit', 'he-IL'),
             voice('Google US English', 'en-US', false)];

function setup(lang = 'en', voices = MAC, recorded = null){
  let now = 10000; const said = [], timers = new Set();
  const synth = { getVoices: () => voices, speak: u => said.push(u), cancel(){ const u = said.at(-1); if (u && !u.over){ u.over = u.cut = true; u.onend?.(); } } };
  const guide = new Guide({ synth, makeUtterance: text => ({ text }), clock: () => now, random: () => 0, recorded,
    later: (run, ms) => timers.add({ run, at: now + ms }) });
  guide.set(lang);
  const wait = ms => {                                             // the timers go off in order while time passes
    const until = now + ms;
    for (;;){
      const next = [...timers].filter(t => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers.delete(next); now = Math.max(now, next.at); next.run();
    }
    now = until;
  };
  return { guide, said, texts: () => said.map(u => u.text), wait, finish: () => { said.at(-1).over = true; said.at(-1).onend(); },
    word: at => said.at(-1).onboundary?.({ charIndex: at }) };     // the voice is about to say the word that starts here
}
const BREATH = 1000;                                               // longer than any pause between two lines

test('only ever uses voices that live on this computer', () => {
  assert.equal(pickVoice([voice('Google US English', 'en-US', false)], 'en'), null);
  assert.equal(pickVoice(MAC, 'en').name, 'Samantha');
  assert.equal(pickVoice(MAC, 'he').name, 'Carmit');
  assert.equal(pickVoice([voice('Old Hebrew', 'iw_IL')], 'he').name, 'Old Hebrew');
});
test('stays silent when switched off or without a local voice', () => {
  for (const t of [setup('off'), setup('he', [voice('Samantha', 'en-US')])]){
    assert.equal(t.guide.say('go'), false);
    assert.equal(t.said.length, 0);
  }
});
test('speaks each language with its own voice', () => {
  const en = setup('en'), he = setup('he');
  en.guide.say('low', { who: 0 }); he.guide.say('low', { who: 0 });
  assert.equal(en.guide.nameOf(1), 'Yellow');
  assert.equal(he.guide.nameOf(1), 'צהוב');
  assert.match(en.said[0].text, /Blue/); assert.equal(en.said[0].voice.name, 'Samantha');
  assert.match(he.said[0].text, /כחול/); assert.equal(he.said[0].voice.name, 'Carmit');
});
test('both languages have exactly the same lines', () => {
  assert.deepEqual(Object.keys(LINES.he).sort(), Object.keys(LINES.en).sort());
});

// Every version of every line, for every situation that changes the wording.
const SITUATIONS = [0, 1].flatMap(who => [0, 1, 4].flatMap(apart => [0, 3].flatMap(behind => [1, 2, 12].flatMap(game => [true, false].map(friends =>
  ({ friends, who, apart, behind, game, name: 'NAME', names: 'NAMES', heard: 'HEARD', color: 'COLOR', secs: 60, n: 3, a: 10 + apart, b: 10 }))))));
const versions = (lang, key) => [...new Set(SITUATIONS.flatMap(v => LINES[lang][key](v)))];
const each = check => { for (const lang of ['en', 'he']) for (const key of Object.keys(LINES[lang])) for (const text of versions(lang, key)) check(text, key, lang); };

test('every line has a level, and no version has a hole in it', () => {
  assert.deepEqual(Object.keys(LEVEL).sort(), Object.keys(LINES.en).sort());
  each((text, key, lang) => {
    assert.ok(typeof text === 'string' && text.trim(), `${lang} ${key}`);
    assert.doesNotMatch(text, /undefined|null|NaN|\[object/, `${lang} ${key}`);
  });
});
test('a line meant for one player always says who, in every version', () => {
  const about = { NAME: ['enter', 'stepBack', 'wait', 'tall', 'low', 'deep', 'stand', 'lean', 'fast', 'back', 'closer', 'left', 'right', 'lost',
                         'streak', 'lead', 'first', 'away', 'strayed', 'win'],
                  NAMES: ['ready'], HEARD: ['checkName', 'hello', 'newName', 'renamed', 'saved', 'photoCome', 'photoAgain'], COLOR: ['colorIs', 'taken', 'whoPlays', 'justPlay'] };
  for (const [word, keys] of Object.entries(about)) for (const key of keys) for (const lang of ['en', 'he'])
    for (const text of versions(lang, key)) assert.ok(text.includes(word), `${lang} ${key}: ${text}`);
});
test('results always include both scores', () => {
  for (const lang of ['en', 'he']) for (const apart of [1, 4]) for (const behind of [0, 3])
    for (const text of [LINES[lang].win({ name: 'NAME', a: 20 + apart, b: 20, behind })].flat()) assert.ok(text.includes(20 + apart) && / 20\b/.test(text), text);
});

// The words a line teaches, and so must contain. Players have only their voice to answer with.
const TEACHES = { ready: ['start'], sayStart: ['start'], paused: ['resume', 'stop'], more: ['again'], whoPlays: ['guest'],
                  photoCome: ['skip'], photoAgain: ['skip'], photoPick: ['first', 'second', 'third'] };
// Command words that cannot be avoided: said at a moment when nobody could mean them, or they are the plain word for it.
const TOLERATED = { go: ['start'], stepBack: ['back'], back: ['back'], checkName: ['yes'], photoKept: ['yes'], measured: [60], soon: [60], sudden: [60], length: [60] };
const inside = (text, lang) => {
  const say = s => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ')} `;
  return Object.entries(PHRASES).filter(([, ways]) => ways[lang].some(way => say(text).includes(say(way)))).map(([what]) => what);
};
test('choosing a photo names as many numbers as there are photos', () => {
  const numbers = (lang, n) => inside(LINES[lang].photoPick({ n }), lang).filter(what => ['first', 'second', 'third'].includes(what));
  for (const lang of ['en', 'he']){
    assert.deepEqual(numbers(lang, 2), ['first', 'second']); assert.deepEqual(numbers(lang, 1), []);
    assert.deepEqual(inside(LINES[lang].photoPick({ n: 1 }), lang).sort(), ['again', 'yes']);
  }
});
test('friends are greeted by name, but only before their first game', () => {
  for (const [lang, hello] of [['en', /^Hi NAMES/], ['he', /^היי NAMES/]]){
    const ready = vars => LINES[lang].ready({ names: 'NAMES', ...vars });
    assert.match(ready({ game: 1, friends: true }), hello);
    assert.doesNotMatch(ready({ game: 1, friends: false }), hello); assert.doesNotMatch(ready({ game: 2, friends: true }), hello);
  }
});
test('every question and instruction names the exact words the game listens for', () => {
  for (const [key, words] of Object.entries(TEACHES)) for (const lang of ['en', 'he'])
    for (const text of versions(lang, key)) for (const what of words) assert.ok(inside(text, lang).includes(what), `${lang} ${key} should say ${what}: ${text}`);
});
test('no other line contains a command, so the game cannot order itself around', () => {
  each((text, key, lang) => {
    // numbers only mean something while choosing a photo
    const fine = [...TEACHES[key] ?? [], ...key.startsWith('photo') ? [] : ['first', 'second', 'third'], ...TOLERATED[key] ?? []].map(String);
    assert.deepEqual(inside(text, lang).filter(what => !fine.includes(what)), [], `${lang} ${key}: ${text}`);
  });
});
test('spoken Hebrew never has to choose between a man and a woman', () => {
  // these look the same for both on screen, but the voice has to pick one
  const gendered = /(^|[^א-ת])(אותך|שלך|לך|אתה|איתך|בשבילך|ממך|עליך|אליך|רואה)(?![א-ת])/;
  for (const key of Object.keys(LINES.he)) for (const text of versions('he', key)) assert.doesNotMatch(text, gendered, key);
});
test('corrections are short enough for the middle of a squat', () => {
  for (const lang of ['en', 'he']) for (const key of ['low', 'stand', 'lean', 'fast', 'back', 'closer', 'left', 'right', 'lost'])
    for (const text of versions(lang, key)) assert.ok(text.replace('NAME', '').trim().split(/\s+/).length <= 5, text);
});
test('a very deep squat counts, so the line says that first and only then gives a tip', () => {
  const counts = { en: /^NAME, that counts\./, he: /^NAME, זה נחשב\./ };
  for (const lang of ['en', 'he']) for (const text of versions(lang, 'deep')){
    assert.match(text, counts[lang]); assert.ok(text.split(/\s+/).length <= 8, text);
  }
});
test('calm lines are spoken calmly, corrections and time calls briskly', () => {
  const t = setup(); t.guide.say('low', { who: 0 }); t.finish(); t.wait(BREATH); t.guide.say('ready', {}); t.finish(); t.guide.say('count', { n: 3 });
  const [low, ready, count] = t.said.map(u => u.rate);
  assert.ok(ready < low && low === count && ready >= 1 && low <= 1.2);
});
test('lines heard every round take turns', () => {
  for (const lang of ['en', 'he']) for (const [key, vars] of [['win', { who: 0, a: 14, b: 9 }], ['lead', { who: 0 }], ['streak', { who: 1, n: 5 }], ['more', {}], ['low', { who: 0 }]]){
    const t = setup(lang), many = [LINES[lang][key]({ name: '', ...vars })].flat().length;
    assert.ok(many > 1, key);
    for (let i = 0; i < many; i++){ assert.ok(t.guide.say(key, vars)); t.finish(); t.wait(20000); }
    assert.equal(new Set(t.texts()).size, many, `${lang} ${key}`);
  }
});
test('reacts to what happened, and only then', () => {
  const said = (key, vars) => [LINES.en[key]({ name: 'Blue', ...vars })].flat().join(' ');
  assert.match(said('win', { a: 12, b: 11 }), /by one/); assert.doesNotMatch(said('win', { a: 14, b: 9 }), /by one|comeback/);
  assert.match(said('win', { a: 14, b: 12, behind: 3 }), /comeback/);
  assert.match(said('ten', { apart: 0 }), /all even/); assert.equal(said('ten', { apart: 5 }), 'Ten seconds.'); assert.equal(said('ten', {}), 'Ten seconds.');
  assert.match(said('ready', { game: 1, names: 'Blue and Yellow' }), /both hands/); assert.match(said('ready', { game: 3, names: 'Blue and Yellow' }), /^Game 3/);
});
test('the better installed voice wins, on Mac and on Windows', () => {
  const best = (lang, ...names) => pickVoice(names.map(n => voice(n, lang === 'he' ? 'he-IL' : 'en-US')), lang).name;
  assert.equal(best('he', 'Carmit', 'Carmit (Enhanced)'), 'Carmit (Enhanced)');
  assert.equal(best('en', 'Samantha', 'Zoe (Enhanced)', 'Ava (Premium)'), 'Ava (Premium)');
  assert.equal(best('en', 'Albert', 'Eddy (English (United States))', 'Grandma (English (United States))', 'Samantha'), 'Samantha');
  assert.equal(best('en', 'Microsoft David - English (United States)', 'Microsoft Zira - English (United States)'), 'Microsoft Zira - English (United States)');
  assert.equal(best('he', 'Microsoft Asaf - Hebrew (Israel)'), 'Microsoft Asaf - Hebrew (Israel)');
  assert.equal(best('en', 'Zarvox', 'Bad News', 'Somebody New'), 'Somebody New');          // novelty voices come last
  assert.equal(best('en', 'Zarvox'), 'Zarvox');                                            // but are better than nothing
  assert.equal(pickVoice([{ ...voice('Ava (Premium)', 'en-US'), localService: false }, voice('Samantha', 'en-US')], 'en').name, 'Samantha');
});
test('advice is dropped rather than said late', () => {
  const t = setup();
  t.guide.say('low', { who: 0 }); assert.equal(t.guide.say('deep', { who: 1 }), false);
  t.finish(); t.wait(5000);
  assert.equal(t.said.length, 1);
  assert.equal(t.guide.say('deep', { who: 1 }), true);
});
test('one thought at a time: a reply waits for the line before it, then for a breath', () => {
  const t = setup();
  t.guide.say('hello', { heard: 'Dana' }); assert.equal(t.guide.say('whoPlays', { color: 'yellow' }), true);
  t.wait(800); assert.deepEqual(t.texts(), ['Hi Dana.']); assert.ok(!t.said[0].cut);
  t.finish(); t.wait(300); assert.equal(t.said.length, 1);
  t.wait(BREATH); assert.match(t.texts()[1], /yellow/);
});
test('the game counts as talking until a waiting line is out, so nobody answers into it', () => {
  const t = setup();
  t.guide.say('hello', { heard: 'Dana' }); t.guide.say('whoPlays', { color: 'yellow' });
  t.finish(); t.wait(500); assert.ok(t.guide.talking); assert.ok(!t.guide.quietFor(0));
});
test('of two waiting lines only the newer one is still true', () => {
  const t = setup();
  t.guide.say('whoPlays', { color: 'blue' }); t.guide.say('hello', { heard: 'Dana' }); t.guide.say('whoPlays', { color: 'yellow' });
  t.finish(); t.wait(BREATH); t.finish(); t.wait(BREATH);
  assert.equal(t.said.length, 2); assert.match(t.texts()[1], /yellow/);
});
test('a waiting line is forgotten when the game moves on, and can be said again later', () => {
  const t = setup();
  t.guide.say('hello', { heard: 'Dana' }); t.guide.say('checkName', { heard: 'Dana' }); t.guide.forget();
  t.finish(); t.wait(3000); assert.equal(t.said.length, 1); assert.ok(!t.guide.talking);
  assert.equal(t.guide.say('checkName', { heard: 'Dana' }), true); assert.equal(t.said.length, 2);
});
test('advice also leaves a breath after the line before it', () => {
  const t = setup();
  t.guide.say('colorIs', { color: 'Green' }); t.finish(); t.wait(200);
  assert.equal(t.guide.say('still'), false); t.wait(3000); assert.equal(t.guide.say('still'), true);
});
test('only the count, go, a stopped clock and the end may cut a line', () => {
  const cuts = Object.keys(LEVEL).filter(key => {
    const t = setup(); t.guide.say('whoPlays', { color: 'blue' }); t.guide.say(key, { who: 0, n: 3, a: 5, b: 3, secs: 60 }); t.wait(600);
    return t.said[0].cut;
  });
  assert.deepEqual(cuts.sort(), ['away', 'count', 'draw', 'go', 'paused', 'strayed', 'win']);
});
test('a line is cut between two words, not inside one', () => {
  const t = setup();
  t.guide.say('whoPlays', { color: 'blue' }); t.word(0); t.guide.say('go');
  assert.ok(!t.said[0].cut); t.wait(100); t.word(6);
  assert.ok(t.said[0].cut); assert.equal(t.texts().at(-1), 'Go!');
});
test('a line that is about to end gets to end, and the urgent one follows at once', () => {
  const t = setup();
  t.guide.say('low', { who: 0 }); t.guide.say('go'); t.wait(150); t.finish(); t.wait(0);
  assert.ok(!t.said[0].cut); assert.equal(t.texts().at(-1), 'Go!');
});
test('an urgent line never waits long, also when the voice does not say where the words are', () => {
  const t = setup();
  t.guide.say('whoPlays', { color: 'blue' }); t.guide.say('go'); t.wait(300);
  assert.equal(t.texts().at(-1), 'Go!');
  t.guide.say('low', { who: 1 }); assert.equal(t.said.length, 2);
});
test('when someone already did it, the voice ends with the sentence it is in', () => {
  const t = setup(), text = () => t.said[0].text;
  t.guide.say('whoPlays', { color: 'blue' }); t.word(6); t.guide.enough(); t.guide.say('justPlay', { color: 'Blue' });
  t.word(text().indexOf('playing')); assert.ok(!t.said[0].cut);
  t.word(text().indexOf('Say')); assert.ok(t.said[0].cut);
  t.wait(BREATH); assert.match(t.texts().at(-1), /^Blue/);
});
test('the photos being ready ends the invitation to come close', () => {
  const t = setup(), text = () => t.said[0].text;
  t.guide.say('photoCome', { heard: 'Dana' }); t.guide.say('photoPick', { n: 3 });
  t.word(text().indexOf('Or say')); t.wait(BREATH); assert.match(t.texts().at(-1), /Which one/); assert.ok(t.said[0].cut);
});
test('giving a name is optional, and playing without one can be changed later', () => {
  assert.match(versions('en', 'whoPlays')[0], /if you like/); assert.match(versions('he', 'whoPlays')[0], /אפשר/);
  assert.match(versions('en', 'justPlay')[0], /name later/); assert.match(versions('he', 'justPlay')[0], /שם אחר כך/);
});
test('nothing small starts when it would run into the countdown', () => {
  const t = setup(); t.guide.due = 10000 + 1000;
  assert.equal(t.guide.say('lost', { who: 0 }), false); assert.equal(t.guide.say('low', { who: 0 }), false);
  t.guide.due = 10000 + 6000; assert.equal(t.guide.say('lost', { who: 0 }), true);
  t.finish(); t.guide.due = 0; assert.equal(t.guide.say('count', { n: 3 }), true);
});
test('one player is not sent left, then right, then back in one breath', () => {
  const t = setup();
  t.guide.say('left', { who: 0 }); t.finish(); t.wait(3000);
  assert.equal(t.guide.say('right', { who: 0 }), false); assert.equal(t.guide.say('right', { who: 1 }), true);
  t.finish(); t.wait(4000); assert.equal(t.guide.say('right', { who: 0 }), true);
});
test('does not nag: the same line to the same player waits', () => {
  const t = setup();
  t.guide.say('low', { who: 0 }); t.finish(); t.wait(3000);
  assert.equal(t.guide.say('low', { who: 0 }), false);
  assert.equal(t.guide.say('low', { who: 1 }), true);
  t.finish(); t.wait(5000);
  assert.equal(t.guide.say('low', { who: 0 }), true);
});
// how often a line is said to somebody who needs it all the time
const nagged = (t, seconds, then = () => {}) => { let n = 0; for (let s = 0; s < seconds * 10; s++){ if (t.guide.say('low', { who: 0 })){ n++; t.finish(); then(); } t.wait(100); } return n; };
test('a correction that does not help is repeated less and less, until that player gets one right', () => {
  assert.equal(nagged(setup(), 60), 5);                            // after 0, 4, 12, 28 and 44 seconds
  const t = setup(); assert.ok(nagged(t, 60, () => t.guide.well(0)) >= 12);
  const other = setup(); assert.equal(nagged(other, 60, () => other.guide.well(1)), 5);
});
test('a voice that never reports finishing does not silence the game', () => {
  const t = setup();
  t.guide.say('low', { who: 0 }); t.wait(8000);
  assert.equal(t.guide.say('deep', { who: 0 }), true);
  const s = setup(); s.guide.say('low', { who: 0 }); s.guide.say('hello', { heard: 'Dana' }); s.wait(9000);
  assert.equal(s.texts().at(-1), 'Hi Dana.');
});
test('switching the voice off silences it at once', () => {
  const t = setup(); t.guide.say('whoPlays', { color: 'blue' }); t.guide.say('hello', { heard: 'Dana' }); t.guide.set('off');
  assert.ok(t.said[0].cut); t.wait(5000); assert.equal(t.said.length, 1); assert.ok(!t.guide.talking);
});
test('there is a quiet moment to answer in after a line', () => {
  const t = setup(); assert.ok(t.guide.quietFor(900));
  t.guide.say('hello', { heard: 'Dana' }); assert.ok(!t.guide.quietFor(900));
  t.finish(); t.wait(800); assert.ok(!t.guide.quietFor(900));
  t.wait(200); assert.ok(t.guide.quietFor(900));
});
test('after "I can\'t see you", only the news that the clock stopped is new', () => {
  for (const [lang, name] of [['en', 'NAME'], ['he', 'NAME']]){
    assert.ok(LINES[lang].away({ name }).includes(name)); assert.ok(!LINES[lang].away({ name, told: true }).includes(name));
  }
});

// Recordings: this one "plays" until the test says it is over.
function recorded(...lines){
  const have = new Map(lines.map(text => [pieces.key(text), text])), played = []; let over = null;
  return { has: () => true, pieces: text => pieces(text, have), played, end: () => over(),
    play(clip, done){ played.push(clip); over = done; return () => played.push('stopped'); } };
}
test('a line is played from recordings, one piece after the other', () => {
  const r = recorded('Blue', 'lower', 'a bit lower'), t = setup('en', MAC, r);
  t.guide.say('low', { who: 0 }); assert.deepEqual(r.played, ['Blue']);
  r.end(); t.wait(150); assert.deepEqual(r.played, ['Blue', 'lower']); assert.ok(t.guide.talking);
  r.end(); t.wait(400); assert.ok(!t.guide.talking); assert.equal(t.said.length, 0);
});
test('only a name nobody recorded is spoken live, in between', () => {
  const r = recorded('Hi', 'Dana'), t = setup('en', MAC, r);
  t.guide.say('hello', { heard: 'Zebulon' }); r.end(); t.wait(100);
  assert.deepEqual(r.played, ['Hi']); assert.deepEqual(t.texts(), ['Zebulon']);
  t.finish(); t.wait(400); assert.ok(!t.guide.talking);
});
test('recordings also work on a computer without a voice, which then leaves out what it cannot say', () => {
  const r = recorded('Hi'), t = setup('en', [], r);
  assert.ok(t.guide.has('en')); assert.equal(t.guide.say('hello', { heard: 'Zebulon' }), true);
  r.end(); t.wait(400); assert.ok(!t.guide.talking);
});
test('an urgent line stops the recording, and the rest of the old line never comes', () => {
  const r = recorded('Blue', 'lower', 'a bit lower', 'Go'), t = setup('en', MAC, r);
  t.guide.say('low', { who: 0 }); t.guide.say('go'); t.wait(300);
  assert.deepEqual(r.played, ['Blue', 'stopped', 'Go']); r.end(); t.wait(1000); assert.equal(r.played.length, 3);
});
test('with recordings too, a line somebody already followed ends with its sentence', () => {
  const r = recorded("Who's playing blue", 'Say your name if you like, or say just play'), t = setup('en', MAC, r);
  t.guide.say('whoPlays', { color: 'blue' }); t.guide.enough(); r.end(); t.wait(2000);
  assert.deepEqual(r.played, ["Who's playing blue"]); assert.ok(!t.guide.talking);
});
test('a name is never joined to another word, so one recording of it fits every line', () => {
  each((text, key, lang) => { if (key !== 'whoPlays') assert.doesNotMatch(text, /[א-ת'](NAMES?|HEARD|COLOR)|(NAMES?|HEARD|COLOR)['א-ת]/, `${lang} ${key}: ${text}`); });
});

// While people get ready there is no hurry: two seconds of silence between lines.
const calm = lang => { const t = setup(lang); t.guide.calm = true; return t; };
test('while people get ready, two seconds pass before the next line', () => {
  for (const lang of ['en', 'he']){
    const t = calm(lang); t.guide.say('still'); t.guide.say('whoPlays', { color: 'Blue' }); t.finish();
    t.wait(1900); assert.equal(t.said.length, 1); t.wait(200); assert.equal(t.said.length, 2);
  }
});
test('advice while people get ready waits for the same silence', () => {
  const t = calm(); t.guide.say('still'); t.finish();
  t.wait(1900); assert.equal(t.guide.say('stepBack', { who: 0 }), false);
  t.wait(200); assert.equal(t.guide.say('stepBack', { who: 0 }), true);
});
test('an answer to a player comes sooner, but never on the heels of the last line', () => {
  const t = calm(); t.guide.say('still'); t.finish(); t.guide.enough(); t.guide.say('notYet');
  t.wait(600); assert.equal(t.said.length, 1); t.wait(200); assert.equal(t.said.length, 2);
});
test('only the answer itself comes sooner, not what follows it', () => {
  const t = calm(); t.guide.enough(); t.guide.say('hello', { heard: 'Dana' }); t.guide.say('whoPlays', { color: 'Yellow' }); t.finish();
  t.wait(1900); assert.equal(t.said.length, 1); t.wait(200); assert.equal(t.said.length, 2);
});
test('something a player did a while ago does not hurry the next line', () => {
  const t = calm(); t.guide.say('still'); t.guide.enough(); t.wait(500); t.guide.say('whoPlays', { color: 'Blue' }); t.finish();
  t.wait(1900); assert.equal(t.said.length, 1);
});
// During the match the game is deaf while it speaks, so "pause" needs moments in which it surely does not.
test('during the match every line is followed by a silence in which a player can say pause', () => {
  for (const key of ['low', 'streak', 'lost', 'half']){
    const t = setup(); t.guide.say(key, { who: 0, n: 5 }); t.finish();
    t.wait(2400); for (const next of ['stand', 'lead', 'lost']) assert.equal(t.guide.say(next, { who: 1 }), false, `${next} after ${key}`);
    t.wait(200); assert.equal(t.guide.say('stand', { who: 1 }), true, key);
  }
});
test('nobody says pause right after "go", so the first good squat is still praised', () => {
  const t = setup(); t.guide.say('go'); t.finish(); t.wait(1000); assert.equal(t.guide.say('first', { who: 0 }), true);
});
test('time calls do not wait for that silence', () => {
  const t = setup(); t.guide.say('low', { who: 0 }); t.finish(); t.wait(300); t.guide.say('ten', { apart: 2 }); assert.equal(t.texts().at(-1), 'Ten seconds.');
});
test('the game does not start talking while a player is speaking', () => {
  const t = setup(); let speaking = true; t.guide.speaking = () => speaking;
  assert.equal(t.guide.say('low', { who: 0 }), false); assert.equal(t.guide.say('lost', { who: 0 }), false);
  t.guide.say('ten', { apart: 2 }); t.wait(1400); assert.equal(t.said.length, 0);    // "הפסקה", and the silence after it
  speaking = false; t.wait(200); assert.deepEqual(t.texts(), ['Ten seconds.']);
});
test('a time call waits for a speaker only as long as it is true, and the count not at all', () => {
  const t = setup(); t.guide.speaking = () => true;
  t.guide.say('half', {}); t.wait(1700); assert.deepEqual(t.texts(), ['Halfway.']); t.finish();
  t.guide.say('count', { n: 5 }); assert.equal(t.texts().at(-1), '5');
});
test('players are heard in the silence before the next line, but not while the voice speaks', () => {
  const t = calm(); t.guide.say('still'); t.guide.say('whoPlays', { color: 'Blue' }); assert.ok(t.guide.aloud);
  t.finish(); assert.ok(t.guide.aloud); t.wait(400);                 // the echo is gone
  assert.equal(t.guide.aloud, false); assert.ok(t.guide.talking);     // still something to say, so nothing else moves on
  t.wait(1700); assert.ok(t.guide.aloud);
});
test('a reply that closes a question is still said when the game has moved on', () => {
  const t = calm(); t.guide.say('whoPlays', { color: 'Yellow' }); t.finish(); t.wait(400);
  t.guide.enough(); t.guide.say('justPlay', { color: 'Yellow' }); t.guide.movedOn(); t.wait(400);
  assert.match(t.texts().at(-1), /^Yellow it is/);
});
test('a question or an instruction that still waited is dropped when the game moves on', () => {
  const t = calm(); t.guide.say('still'); t.guide.say('whoPlays', { color: 'Blue' }); t.guide.movedOn(); t.finish(); t.wait(5000);
  assert.equal(t.said.length, 1);
});
test("the computer's Hebrew voice gets vowel marks on words it reads wrong", () => {
  const spoken = (key, vars) => { const t = setup('he'); t.guide.say(key, vars); return t.texts().at(-1); };
  assert.match(spoken('win', { who: 0, a: 14, b: 12 }), /בַּמָּקוֹם הראשון/);
  const ask = spoken('whoPlays', { color: 'ירוק' });
  assert.match(ask, /^מי מְשַׂחֵק בְּיָרוֹק\?/); assert.match(ask, /בלי שֵׁם\.$/);
  assert.match(spoken('ready', { game: 2, names: 'דנה' }), /^משחק שֵׁנִי\./);
});
test('"there" and a game keep their own reading, and so do longer words', () => {
  const t = setup('he'); t.guide.say('wait', { who: 0 }); assert.match(t.texts().at(-1), /בדיוק שם\.$/);
  const u = setup('he'); u.guide.say('more'); assert.match(u.texts().at(-1), /^עוד משחק\?/);
  const w = setup('he'); w.guide.say('hello', { heard: 'כנרת' }); assert.equal(w.texts().at(-1), 'היי כנרת.');
});
test('with vowel marks the voice still stops at the end of the sentence', () => {
  const t = setup('he'); t.guide.say('whoPlays', { color: 'ירוק' }); t.guide.enough();
  const line = t.said.at(-1); t.word(line.text.indexOf('אפשר')); assert.ok(line.cut);
});
