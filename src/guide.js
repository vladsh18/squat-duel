// Speaks to the players, who stand too far away to read the screen.
// English lines are recorded (see clips.js). The computer's own voice says Hebrew and all names. Only
// voices installed on this computer are used: some browsers also offer online voices, which would
// send the text to a server.

import { COLORS } from './words.js';
import { SENTENCE } from './clips.js';

// level: 0 nice to know, 1 correction, 2 needs action now, 3 the match itself.
export const LEVEL = {
  streak: 0, lead: 0, first: 0, caught: 0,
  low: 1, deep: 1, stand: 1, lean: 1, fast: 1,
  enter: 2, stepBack: 2, tall: 2, still: 2, wait: 2, back: 2, closer: 2, left: 2, right: 2, lost: 2,
  notYet: 3, places: 3, away: 3, strayed: 3, whichColor: 3, colorIs: 3, taken: 3,
  ready: 3, sayStart: 2, measured: 3, soon: 3, count: 3, go: 3, half: 3, ten: 3, sudden: 3, paused: 3, win: 3, draw: 3,
  length: 3, whoPlays: 3, whoAgain: 3, guessName: 3, askName: 3, checkName: 3, repeatName: 3, hello: 3, saved: 3, justPlay: 3,
  whoseName: 3, newName: 3, renamed: 3, more: 3,
  photoCome: 3, photoAgain: 3, photoNear: 2, photoPick: 3, photoKept: 3, language: 3,
};
// how long before the same player may hear the same line again, by level
const GAP = [4000, 4000, 5000, 0];
const LONG_GAP = { sayStart: 14000, places: 12000, photoNear: 6000,   // while people are still setting up
                   lead: 8000 };                                     // a close match changes hands all the time
// One thought at a time. A line is finished, then comes a breath, then the next one. Advice (up to level 2)
// that finds the voice busy is dropped: whoever asked for it asks again if it is still true. Level 3 answers
// a player, so it waits its turn. Only these cannot wait, and even they cut a line between two words.
const URGENT = new Set(['count', 'go', 'paused', 'away', 'strayed', 'win', 'draw']);
const CLOSING = new Set(['hello', 'saved', 'justPlay', 'photoKept', 'renamed']);   // the last word on a question, true on the next screen too
const ARRIVED = 'photoPick';                         // the photos are taken, so nobody has to be told to come close
const WORD_MS = 250;                                 // how long an urgent line waits for the word to end
// Silence between two lines: while people get ready, before an answer to what one of them just said or did, and while they squat.
const CALM_BREATH = 2000, BREATH = 700, QUICK_BREATH = 250;
// The game cannot hear anyone while it speaks. So during the match advice leaves enough silence after a line to begin
// a word, and holds back while a player is in the middle of one. Otherwise "pause" is lost most of the time.
// The count goes on regardless, and after "go" nobody wants a pause.
const OPEN_MS = 2500, NO_OPENING = new Set(['count', 'go']);
// These let a player finish the word, but are only true for a moment. "הפסקה" and the silence that ends it take 1.3 s.
const POLITE = new Set(['half', 'ten']), POLITE_MS = 1500;
const ANSWER_MS = 50;                                // an answer is given at once, everything later is a new thought
const PATIENCE = 8000, QUICK_PATIENCE = 1000;        // a line that waited longer is not said any more
const MOVES = new Set(['stepBack', 'back', 'closer', 'left', 'right']), MOVE_MS = 4000;   // time to take one step before hearing about another
const lasts = text => 300 + text.length * 75;        // about how long it takes to say
// 1 is the voice's own speed. Relaxed when there is time to listen, brisk while people squat.
const RELAXED = 1.05, BRISK = 1.1;
const quick = key => LEVEL[key] < 2 || ['count', 'go', 'half', 'ten'].includes(key);
const speedOf = key => quick(key) ? BRISK : RELAXED;
// some voices never report that they finished: assume so after this long
const longest = text => 2500 + text.length * 120;

// How the voice should sound: a friend in the room who enjoys the duel. Short, specific,
// about what just happened, and silent when there is nothing to say. No hype, no jokes
// about bodies, and nothing at the loser's expense.
// A list means versions that take turns, so ten rounds do not sound like a recording.
// Every name stands on its own, never joined to another word (Hebrew: לדנה, ודנה; English: Dana's), so that
// recordings fit around it.
// Hebrew: plural for both players. For one player, wording that fits anyone also out loud:
// "שלך" and "אותך" look the same for everybody, but the voice has to choose.
// tests/guide.test.js checks that lines name the commands they ask for, and contain no others.
const ROUND = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'שמיני', 'תשיעי', 'עשירי'];
export const LINES = {
  en: {
    enter:    v => `${v.name}, take the ${v.who ? 'right' : 'left'} side.`,
    stepBack: v => `${v.name}, a step back, so I can see your feet.`,
    wait:     v => `${v.name}, stay right there.`,
    still:    () => 'Stand tall and hold still.',
    tall:     v => `${v.name}, a bit straighter.`,
    measured: v => `${v.secs} seconds. Down until the beep, then all the way up.`,
    count:    v => `${v.n}`,
    go:       () => 'Go!',
    low:      v => [`${v.name}, lower.`, `${v.name}, a bit lower.`],
    deep:     v => `${v.name}, that counts. You can stay higher.`,
    stand:    v => `${v.name}, all the way up.`,
    lean:     v => `${v.name}, chest up.`,
    fast:     v => `${v.name}, slower.`,
    back:     v => `${v.name}, a step back.`,
    closer:   v => `${v.name}, a bit closer.`,
    left:     v => `${v.name}, a step left.`,
    right:    v => `${v.name}, a step right.`,
    lost:     v => `${v.name}, I can't see you.`,
    first:    v => `${v.name}, just like that.`,
    streak:   v => [`${v.name}, ${v.n}.`, `That's ${v.n}, ${v.name}.`],
    lead:     v => [`${v.name} is ahead.`, `${v.name} takes the lead.`, `Now ${v.name} is in front.`],
    caught:   v => `${v.name} caught up. All even.`,
    half:     v => v.apart === 0 ? 'Halfway, all even.' : 'Halfway.',
    ten:      v => v.apart === 0 ? 'Ten seconds, all even.' : v.apart === 1 ? 'Ten seconds, one squat apart.' : 'Ten seconds.',
    sudden:   v => `A tie! ${v.secs} more seconds to settle it.`,
    paused:   () => 'Paused. Say continue, or finish.',
    away:     v => v.told ? 'So I stopped the clock.' : `${v.name}, I can't see you, so I stopped the clock.`,
    strayed:  v => `${v.name}, you're off your spot, so I stopped the clock.`,
    places:   () => "Once you're both in place, we'll carry on.",
    ready:    v => v.game > 1 ? `Game ${v.game}. ${v.names}, say start.`
      : `${v.friends ? `Hi ${v.names}.` : `${v.names}, all set.`} Say start, or raise both hands.`,
    sayStart: () => ['Whenever you like, say start.', 'Say start, or raise both hands.'],
    notYet:   () => 'Almost. I need you both in place first.',
    soon:     v => [`${v.secs} seconds. Get ready.`, `${v.secs} seconds. Get set.`],
    length:   v => `${v.secs} seconds.`,
    language: () => 'Hi there.',
    whichColor: v => `${v.who ? 'Right' : 'Left'} side, which color?`,
    colorIs:  v => `${v.color} it is.`,
    taken:    v => `${v.color} is taken. Pick a different one.`,
    whoPlays: v => `Who's playing ${v.color}? Say your name if you like, or say just play.`,
    whoAgain: () => "Who is it, then?",
    guessName: v => `Is that you, ${v.heard}?`,
    askName:  () => "Good to have you. What's your name?",
    hello:    v => `Hi ${v.heard}.`,
    justPlay: v => `${v.color} it is. You can add a name later.`,
    whoseName: () => 'Whose name should I change?',
    newName:  v => `And what's the new name for ${v.heard}?`,
    renamed:  v => `Done. ${v.heard} it is.`,
    checkName: v => `${v.heard}, right?`,
    repeatName: () => 'Sorry, I missed that. Just the name?',
    saved:    v => `Nice to meet you, ${v.heard}. I'll remember you.`,
    more:     () => ['Another game? Say again.', 'One more? Say again.', 'Want another? Say again.'],
    photoCome:  v => `Hi ${v.heard}! Now a picture: come up close and smile. Or say skip.`,
    photoAgain: v => `${v.heard}, come up close and smile. Or say skip.`,
    photoNear:  () => 'A bit closer.',
    photoPick:  v => v.n > 1 ? `Nice. Which one? Say ${v.n > 2 ? 'one, two or three' : 'one or two'}.` : 'Nice. Happy with it? Say yes, or again.',
    photoKept:  () => 'All right, leaving it as it is.',
    win:      v => v.a - v.b === 1 ? [`That's it! ${v.name} by one, ${v.a} to ${v.b}.`, `So close! ${v.name} by one, ${v.a} to ${v.b}.`]
      : v.behind >= 3 ? `What a comeback! ${v.name} wins, ${v.a} to ${v.b}.`
      : [`That's it! ${v.name} wins, ${v.a} to ${v.b}.`, `Done! ${v.name} wins, ${v.a} to ${v.b}.`, `And that's it! ${v.a} to ${v.b}, ${v.name} wins.`],
    draw:     v => v.a ? `That's it! A draw, ${v.a} each.` : "That's it. A draw.",
  },
  he: {
    enter:    v => `${v.name}, לצד ${v.who ? 'ימין' : 'שמאל'}.`,
    stepBack: v => `${v.name}, צעד אחורה, שיראו גם את הרגליים.`,
    wait:     v => `${v.name}, בדיוק שם.`,
    still:    () => 'עומדים ישר ולא זזים.',
    tall:     v => `${v.name}, קצת יותר ישר.`,
    measured: v => `${v.secs} שניות. יורדים עד הצפצוף, ועולים עד הסוף.`,
    count:    v => ['', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש'][v.n],
    go:       () => 'קדימה!',
    low:      v => [`${v.name}, יותר נמוך.`, `${v.name}, עוד קצת למטה.`],
    deep:     v => `${v.name}, זה נחשב. אפשר גם פחות נמוך.`,
    stand:    v => `${v.name}, עד הסוף למעלה.`,
    lean:     v => `${v.name}, גב ישר.`,
    fast:     v => `${v.name}, יותר לאט.`,
    back:     v => `${v.name}, צעד אחורה.`,
    closer:   v => `${v.name}, קצת יותר קרוב.`,
    left:     v => `${v.name}, צעד שמאלה.`,
    right:    v => `${v.name}, צעד ימינה.`,
    lost:     v => `${v.name} מחוץ לתמונה.`,
    first:    v => `${v.name}, בדיוק ככה.`,
    streak:   v => [`${v.name}, ${v.n}.`, `${v.name}, כבר ${v.n}.`],
    lead:     v => [`${v.name} בהובלה.`, `עכשיו ${v.name} בהובלה.`],
    caught:   () => 'הפער נסגר!',
    half:     v => v.apart === 0 ? 'עברנו חצי, ויש שוויון.' : 'עברנו חצי.',
    ten:      v => v.apart === 0 ? 'עוד עשר שניות, שוויון.' : v.apart === 1 ? 'עוד עשר שניות, הפרש של אחד.' : 'עוד עשר שניות.',
    sudden:   v => `תיקו! עוד ${v.secs} שניות, ומכריעים.`,
    paused:   () => 'עצרנו. תגידו המשך, או סיום.',
    away:     v => v.told ? 'אז עצרתי את השעון.' : `${v.name} מחוץ לתמונה, אז עצרתי את השעון.`,
    strayed:  v => `${v.name}, זה כבר מחוץ לעיגול, אז עצרתי את השעון.`,
    places:   () => 'חוזרים למקומות, ונמשיך.',
    ready:    v => v.game > 1 ? `משחק ${ROUND[v.game] ?? v.game}. ${v.names}, תגידו התחל.`
      : `${v.friends ? `היי ${v.names}.` : `${v.names}, הכול מוכן.`} תגידו התחל, או תרימו שתי ידיים.`,
    sayStart: () => ['מתי שנוח לכם, תגידו התחל.', 'תגידו התחל, או תרימו שתי ידיים.'],
    notYet:   () => 'כמעט. רק צריך את כולם במקום.',
    soon:     v => [`${v.secs} שניות. מתכוננים.`, `${v.secs} שניות. הנה זה בא.`],
    length:   v => `${v.secs} שניות.`,
    language: () => 'היי, עברנו לעברית.',
    whichColor: v => `צד ${v.who ? 'ימין' : 'שמאל'}, איזה צבע?`,
    colorIs:  v => `${v.color}, יופי.`,
    taken:    v => `${v.color} כבר תפוס. אפשר לבחור משהו אחר.`,
    whoPlays: v => `מי משחק ב${v.color}? אפשר להגיד את השם, ואפשר גם בלי שם.`,
    whoAgain: () => 'אז מי זה?',
    guessName: v => `זה ${v.heard}?`,
    askName:  () => 'יופי, ומה השם?',
    hello:    v => `היי ${v.heard}.`,
    justPlay: v => `${v.color}, סבבה. אפשר להוסיף שם אחר כך.`,
    whoseName: () => 'איזה שם מחליפים?',
    newName:  v => `ומה השם החדש של ${v.heard}?`,
    renamed:  v => `סידרתי. מעכשיו ${v.heard}.`,
    checkName: v => `${v.heard}, נכון?`,
    repeatName: () => 'סליחה, פספסתי. רק את השם.',
    saved:    v => `נעים מאוד, ${v.heard}. שמרתי את השם.`,
    more:     () => ['עוד משחק? תגידו שוב.', 'עוד אחד? תגידו שוב.', 'בא לכם עוד? תגידו שוב.'],
    photoCome:  v => `היי ${v.heard}! עכשיו מתקרבים למצלמה ומחייכים. או אומרים דלג.`,
    photoAgain: v => `${v.heard}, מתקרבים למצלמה ומחייכים. או אומרים דלג.`,
    photoNear:  () => 'עוד קצת יותר קרוב.',
    photoPick:  v => v.n > 1 ? `יפה. איזו הכי טובה? תגידו ${v.n > 2 ? 'אחת, שתיים או שלוש' : 'אחת או שתיים'}.` : 'יפה. שומרים? תגידו כן, או שוב.',
    photoKept:  () => 'בסדר, נשאר כמו שהיה.',
    win:      v => v.a - v.b === 1 ? [`היה צמוד! ${v.name} במקום הראשון, ${v.a} מול ${v.b}.`, `איזה צמוד! ${v.name} במקום הראשון, ${v.a} מול ${v.b}.`]
      : v.behind >= 3 ? `איזה מהפך! ${v.name} במקום הראשון, ${v.a} מול ${v.b}.`
      : [`זהו! ${v.name} במקום הראשון, ${v.a} מול ${v.b}.`, `נגמר! ${v.name} במקום הראשון, ${v.a} מול ${v.b}.`, `וזהו! ${v.a} מול ${v.b}, ${v.name} במקום הראשון.`],
    draw:     v => v.a ? `זהו! תיקו, ${v.a} לכל אחד.` : 'זהו. תיקו.',
  },
};

// Hebrew is written without vowels, and the Mac's voice guesses these words wrong ("instead of" for "in place").
// With vowel marks it reads them right. Only what is spoken gets them, never what is shown.
const MARKED = [['מי משחק', 'מי מְשַׂחֵק'], ['משחק שני', 'משחק שֵׁנִי'], ['במקום', 'בַּמָּקוֹם'], ['למקומות', 'לַמְּקוֹמוֹת'],
  ['איזה שם', 'איזה שֵׁם'], ['בלי שם', 'בלי שֵׁם'], ['להוסיף שם', 'להוסיף שֵׁם'], ['צעד', 'צַעַד'], ['תיקו', 'תֵּיקוּ'], ['כן', 'כֵּן'],
  ['בירוק', 'בְּיָרוֹק'], ['בסגול', 'בְּסָגוֹל'], ['בכתום', 'בְּכָתוֹם']]
  .map(([plain, marked]) => [new RegExp(`(?<!\\p{L})${plain}(?!\\p{L})`, 'gu'), marked]);
const readable = (text, lang) => lang === 'he' ? MARKED.reduce((t, [plain, marked]) => t.replace(plain, marked), text) : text;

// Best first. "Enhanced" and "Premium" are better recordings that Mac owners can add in System
// Settings, so those come before any name. Voices nobody listed come next, joke voices last.
const GOOD = [/\(premium\)/i, /\(enhanced\)/i, /natural/i,
  /^(ava|zoe|samantha|allison|evan|joelle|noelle|nathan|susan|tom)\b/i, /carmit/i,           // Mac
  /\b(aria|jenny|hila)\b/i, /\bzira\b/i, /\b(david|mark|asaf)\b/i,                                            // Windows
  /^(daniel|serena|kate|karen|moira|tessa|rishi)\b|\b(hazel|susan|george)\b/i];
const ROBOTS = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;
const rank = v => { const i = GOOD.findIndex(good => good.test(v.name)); return i >= 0 ? i : ROBOTS.test(v.name) ? 99 : v.default ? 50 : 60; };
export function pickVoice(voices, lang){
  const codes = lang === 'he' ? ['he', 'iw'] : [lang];             // iw is the old code for Hebrew
  const own = voices.filter(v => v.localService && codes.includes(v.lang.toLowerCase().split(/[-_]/)[0]));
  return own.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export class Guide {
  constructor({ synth = globalThis.speechSynthesis,
                makeUtterance = text => new SpeechSynthesisUtterance(text),
                clock = () => performance.now(), random = Math.random, onSay = () => {}, recorded = null,
                speaking = () => false,                             // is a player saying a word right now?
                later = (run, ms) => setTimeout(run, ms) } = {}){
    Object.assign(this, { synth, makeUtterance, clock, random, onSay, recorded, speaking, later });
    this.turns = new Map();                                        // which version of a line comes next
    this.lang = 'off'; this.heard = new Map(); this.moved = new Map();
    this.told = new Map();                                         // how often a correction was given since that player last got one right
    this.current = this.next = null;                               // being said, and waiting for it to end
    this.due = Infinity;                                           // when a line comes that cannot wait: nothing small may run into it
    this.names = [null, null];                                     // set when a player is recognised
    this.colors = ['blue', 'yellow'];                              // everyone else is called by color
    this.quietAt = this.askedAt = this.openAt = -Infinity;
    this.calm = false;                                             // people are getting ready: no hurry
  }
  // still talking, about to, or only just finished: its echo may still be in the room
  get talking(){
    this.#release();
    return !!this.current || !!this.next || this.clock() - this.quietAt < 300;
  }
  // The voice can be heard right now. In the silence before the next line it is the players' turn.
  get aloud(){ this.#release(); return !!this.current || this.clock() - this.quietAt < 300; }
  // nobody spoke for a moment, so an answer to the last line had its chance
  quietFor(ms){ return !this.talking && this.clock() - this.quietAt >= ms; }
  nameOf(who){ return this.names[who] ?? this.colorOf(this.colors[who]); }
  colorOf(color){ return COLORS[color][Number(this.lang === 'he')]; }
  #version(key, text){
    if (!Array.isArray(text)) return text;
    const turn = this.turns.get(key) ?? Math.floor(this.random() * text.length);
    this.turns.set(key, turn + 1);
    return text[turn % text.length];
  }
  has(lang){ return !!this.recorded?.has(lang) || !!this.#voice(lang); }
  #voice(lang){ return this.synth ? pickVoice(this.synth.getVoices(), lang) : null; }
  set(lang){ this.lang = lang; this.hush(); this.#stop(); }

  // Nothing that was said or waiting matters any more.
  hush(){ this.next = null; this.heard.clear(); this.moved.clear(); this.told.clear(); this.#cut(); }
  // This player did a good squat, so the next correction is a new one.
  well(who){ for (const id of this.told.keys()) if (id.endsWith(`/${who}`)) this.told.delete(id); }
  // The game moved on, so most lines that still wait are no longer true.
  movedOn(){ if (!CLOSING.has(this.next?.key)) this.forget(); }
  forget(){
    if (!this.next || URGENT.has(this.next.key)) return;
    this.heard.delete(this.next.id); this.next = null;
  }
  // A player just said or did something: end with this sentence instead of explaining the rest, and answer soon.
  enough(){ this.askedAt = this.clock(); this.#end(); }
  #end(){ if (this.current) this.current.enough = true; }

  // Says the line, now or right after the one being said. Returns false if it was not worth it.
  say(key, vars = {}){
    if (this.lang === 'off') return false;
    const now = this.clock(), level = LEVEL[key], id = `${key}/${vars.who ?? ''}`, urgent = URGENT.has(key);
    const told = this.told.get(id) ?? 0, gap = LONG_GAP[key] ?? GAP[level] * 2 ** Math.min(2, Math.max(0, told - 1));
    if (now - (this.heard.get(id) ?? -Infinity) < gap) return false;
    if (MOVES.has(key) && now - (this.moved.get(vars.who) ?? -Infinity) < MOVE_MS) return false;
    this.#release();
    if (level < 3 && (this.speaking() || !this.calm && now - this.openAt < OPEN_MS)) return false;
    const breath = quick(key) ? QUICK_BREATH : this.calm && now - this.askedAt > ANSWER_MS ? CALM_BREATH : BREATH;
    const waits = this.next || !this.#rested({ key, breath }), voice = this.#voice(this.lang);
    if (!voice && !this.recorded?.has(this.lang) || !urgent && waits && (level < 3 || this.next && URGENT.has(this.next.key))) return false;

    const name = vars.who === undefined ? '' : this.nameOf(vars.who);
    const names = `${this.nameOf(0)}, ${this.nameOf(1)}`;
    const make = LINES[this.lang][key]({ ...vars, name, names });
    if (level < 3 && now + lasts([make].flat()[0]) > this.due) return false;
    this.forget();
    this.askedAt = -Infinity;
    const line = { key, id, voice, breath, text: this.#version(key, make), polite: now + POLITE_MS,
      until: now + (POLITE.has(key) ? POLITE_MS + QUICK_PATIENCE : quick(key) ? QUICK_PATIENCE : PATIENCE) };
    this.heard.set(id, now); if (level === 1) this.told.set(id, told + 1); if (MOVES.has(key)) this.moved.set(vars.who, now);
    if (urgent && !this.current || !waits){ this.next = null; this.#speak(line); return true; }
    this.next = line;
    if (urgent) this.#cut(); else if (key === ARRIVED) this.#end();
    this.#check();
    return true;
  }
  #speak({ key, voice, text }){
    const list = this.recorded?.has(this.lang) ? this.recorded.pieces(text, this.lang) : [{ live: text, pause: 0 }];
    const mine = this.current = { key, at: this.clock(), text, stop: () => {} };
    const step = i => {
      if (mine.over || this.current !== mine) return;
      if (i === list.length) return this.#finish(mine);
      if (i && (mine.cut || mine.enough && list[i - 1].pause >= SENTENCE)) return this.#stop();
      const { clip, live, pause } = list[i]; let done = false;
      const next = () => { if (done) return; done = true; mine.stop = () => {}; if (pause) this.later(() => step(i + 1), pause); else step(i + 1); };
      if (clip !== undefined) mine.stop = this.recorded.play(clip, next) ?? mine.stop;
      else if (voice) this.#live(mine, key, voice, live, next); else next();
    };
    this.onSay(key, text);
    step(0);
  }
  #live(mine, key, voice, text, next){
    text = readable(text, this.lang);
    const u = mine.u = this.makeUtterance(text);                   // keeping u stops it being cleaned up mid-word
    u.voice = voice; u.lang = voice.lang; u.rate = speedOf(key);
    u.onend = u.onerror = next;
    u.onboundary = e => {                                        // the next word starts here
      if (this.current === mine && (mine.cut || mine.enough && /[.!?:]\s*$/.test(text.slice(0, e.charIndex)))) this.#stop();
    };
    mine.stop = () => this.synth.cancel();
    this.synth.speak(u);
  }
  #finish(line, at = this.clock()){
    if (!line || this.current !== line) return;
    this.current = null; this.quietAt = at; if (!NO_OPENING.has(line.key)) this.openAt = at;
    this.#release(); this.#check();
  }
  #stop(){ const line = this.current; if (!line) return; line.over = true; line.stop(); this.#finish(line); }
  #cut(){
    const line = this.current;
    if (!line || line.cut) return;
    line.cut = true;
    this.later(() => { if (this.current === line) this.#stop(); }, WORD_MS);        // not every voice tells where the words are
  }
  // how long until this line may start
  #rest(line){
    const now = this.clock(), { current } = this;
    if (current) return Math.max(0, current.at + longest(current.text) - now);
    if (URGENT.has(line?.key)) return 0;
    const rest = Math.max(0, this.quietAt + (line?.breath ?? 0) - now);
    return !rest && POLITE.has(line?.key) && now < (line.polite ?? Infinity) && this.speaking() ? 50 : rest;
  }
  #rested(line){ return !this.current && this.#rest(line) === 0; }
  #release(){
    const line = this.current;
    if (line && this.#rest() === 0) this.#finish(line, line.at + longest(line.text));      // the voice never said it was done
    if (!this.next || !this.#rested(this.next)) return;
    if (this.clock() > this.next.until) return this.forget();
    const { next } = this; this.next = null; this.#speak(next);
  }
  #check(){ if (this.next) this.later(() => { this.#release(); if (POLITE.has(this.next?.key)) this.#check(); }, this.#rest(this.next)); }
}
