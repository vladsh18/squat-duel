// Speaks to the players, who stand too far away to read the screen.
// Only voices installed on this computer are used: some browsers also offer
// online voices, which would send the text to a server.

import { COLORS } from './words.js';

// level: 0 nice to know, 1 correction, 2 needs action now, 3 the match itself.
export const LEVEL = {
  streak: 0, lead: 0, first: 0, caught: 0,
  low: 1, deep: 1, stand: 1, lean: 1, fast: 1,
  enter: 2, stepBack: 2, tall: 2, still: 2, wait: 2, back: 2, closer: 2, left: 2, right: 2, lost: 2,
  notYet: 2, places: 3, away: 3, strayed: 3, whichColor: 3, colorIs: 3, taken: 3,
  ready: 3, sayStart: 2, measured: 3, soon: 3, count: 3, go: 3, half: 3, ten: 3, sudden: 3, paused: 3, win: 3, draw: 3,
  length: 3, whoPlays: 3, whoAgain: 3, guessName: 3, askName: 3, checkName: 3, repeatName: 3, hello: 3, saved: 3, justPlay: 3,
  whoseName: 3, newName: 3, renamed: 3, more: 3,
  photoCome: 3, photoAgain: 3, photoNear: 2, photoSmile: 3, photoPick: 3, photoSaved: 3, photoKept: 3, language: 3,
};
// how long before the same player may hear the same line again, by level
const GAP = [4000, 4000, 5000, 0];
const LONG_GAP = { enter: 10000, wait: 15000, sayStart: 14000, places: 9000, photoNear: 6000,   // while people are still setting up
                   lead: 8000 };                                                               // a close match changes hands all the time
// 1 is the voice's own speed. Relaxed when there is time to listen, brisk while people squat.
const RELAXED = 1.05, BRISK = 1.1;
const speedOf = key => LEVEL[key] < 2 || ['count', 'go', 'half', 'ten'].includes(key) ? BRISK : RELAXED;
// some voices never report that they finished: assume so after this long
const longest = text => 2500 + text.length * 120;

// How the voice should sound: a friend in the room who enjoys the duel. Short, specific,
// about what just happened, and silent when there is nothing to say. No hype, no jokes
// about bodies, and nothing at the loser's expense.
// A list means versions that take turns, so ten rounds do not sound like a recording.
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
    deep:     v => `${v.name}, not so deep.`,
    stand:    v => `${v.name}, all the way up.`,
    lean:     v => `${v.name}, chest up.`,
    fast:     v => `${v.name}, slower.`,
    back:     v => `${v.name}, a step back.`,
    closer:   v => `${v.name}, a bit closer.`,
    left:     v => `${v.name}, a step left.`,
    right:    v => `${v.name}, a step right.`,
    lost:     v => `${v.name}, I can't see you.`,
    first:    v => `${v.name}, just like that.`,
    streak:   v => [`${v.name}, ${v.n}.`, `${v.n} for ${v.name}.`, `That's ${v.n}, ${v.name}.`],
    lead:     v => [`${v.name}'s ahead.`, `${v.name} takes the lead.`, `Now ${v.name}'s in front.`],
    caught:   v => `${v.name} caught up. All even.`,
    half:     v => v.apart === 0 ? 'Halfway, all even.' : 'Halfway.',
    ten:      v => v.apart === 0 ? 'Ten seconds, all even.' : v.apart === 1 ? 'Ten seconds, one squat apart.' : 'Ten seconds.',
    sudden:   v => `A tie! ${v.secs} more seconds to settle it.`,
    paused:   () => 'Paused. Say continue, or finish.',
    away:     v => `${v.name}, I can't see you, so I stopped the clock.`,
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
    taken:    v => `${v.color}'s taken. Pick a different one.`,
    whoPlays: v => `Who's playing ${v.color}? Say your name, or say just play.`,
    whoAgain: () => "Who is it, then?",
    guessName: v => `Is that you, ${v.heard}?`,
    askName:  () => "Good to have you. What's your name?",
    hello:    v => `Hi ${v.heard}.`,
    justPlay: () => "Sure, let's play.",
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
    photoSmile: () => ['Perfect. Now smile.', 'Right there. Now smile.'],
    photoPick:  v => v.n > 1 ? `Nice. Which one? Say ${v.n > 2 ? 'one, two or three' : 'one or two'}.` : 'Nice. Happy with it? Say yes, or again.',
    photoSaved: () => 'Looks great. Saved.',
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
    deep:     v => `${v.name}, קצת פחות נמוך.`,
    stand:    v => `${v.name}, עד הסוף למעלה.`,
    lean:     v => `${v.name}, גב ישר.`,
    fast:     v => `${v.name}, יותר לאט.`,
    back:     v => `${v.name}, צעד אחורה.`,
    closer:   v => `${v.name}, קצת יותר קרוב.`,
    left:     v => `${v.name}, צעד שמאלה.`,
    right:    v => `${v.name}, צעד ימינה.`,
    lost:     v => `${v.name} מחוץ לתמונה.`,
    first:    v => `${v.name}, בדיוק ככה.`,
    streak:   v => [`${v.name}, ${v.n}.`, `${v.n} ל${v.name}.`, `כבר ${v.n} ל${v.name}.`],
    lead:     v => [`${v.name} בהובלה.`, `עכשיו ${v.name} בהובלה.`],
    caught:   () => 'הפער נסגר!',
    half:     v => v.apart === 0 ? 'עברנו חצי, ויש שוויון.' : 'עברנו חצי.',
    ten:      v => v.apart === 0 ? 'עוד עשר שניות, שוויון.' : v.apart === 1 ? 'עוד עשר שניות, הפרש של אחד.' : 'עוד עשר שניות.',
    sudden:   v => `תיקו! עוד ${v.secs} שניות, ומכריעים.`,
    paused:   () => 'עצרנו. תגידו המשך, או סיום.',
    away:     v => `${v.name} מחוץ לתמונה, אז עצרתי את השעון.`,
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
    whoPlays: v => `מי משחק ב${v.color}? תגידו את השם, או תגידו בלי שם.`,
    whoAgain: () => 'אז מי זה?',
    guessName: v => `זה ${v.heard}?`,
    askName:  () => 'איזה כיף, ומה השם?',
    hello:    v => `היי ${v.heard}.`,
    justPlay: () => 'סבבה, משחקים ככה.',
    whoseName: () => 'של מי השם שמחליפים?',
    newName:  v => `ומה השם החדש של ${v.heard}?`,
    renamed:  v => `סידרתי. מעכשיו ${v.heard}.`,
    checkName: v => `${v.heard}, נכון?`,
    repeatName: () => 'סליחה, פספסתי. רק את השם.',
    saved:    v => `נעים מאוד, ${v.heard}. שמרתי את השם.`,
    more:     () => ['עוד משחק? תגידו שוב.', 'עוד אחד? תגידו שוב.', 'בא לכם עוד? תגידו שוב.'],
    photoCome:  v => `היי ${v.heard}! עכשיו מתקרבים למצלמה ומחייכים. או אומרים דלג.`,
    photoAgain: v => `${v.heard}, מתקרבים למצלמה ומחייכים. או אומרים דלג.`,
    photoNear:  () => 'עוד קצת יותר קרוב.',
    photoSmile: () => ['יופי, ועכשיו חיוך.', 'מעולה, ועכשיו חיוך.'],
    photoPick:  v => v.n > 1 ? `יפה. איזו הכי טובה? תגידו ${v.n > 2 ? 'אחת, שתיים או שלוש' : 'אחת או שתיים'}.` : 'יפה. שומרים? תגידו כן, או שוב.',
    photoSaved: () => 'יצא יפה. שמרתי.',
    photoKept:  () => 'בסדר, נשאר כמו שהיה.',
    win:      v => v.a - v.b === 1 ? [`היה צמוד! ניצחון ל${v.name}, ${v.a} מול ${v.b}.`, `איזה צמוד! ניצחון ל${v.name}, ${v.a} מול ${v.b}.`]
      : v.behind >= 3 ? `איזה מהפך! ניצחון ל${v.name}, ${v.a} מול ${v.b}.`
      : [`זהו! ניצחון ל${v.name}, ${v.a} מול ${v.b}.`, `נגמר! ניצחון ל${v.name}, ${v.a} מול ${v.b}.`, `וזהו! ${v.a} מול ${v.b}, ניצחון ל${v.name}.`],
    draw:     v => v.a ? `זהו! תיקו, ${v.a} לכל אחד.` : 'זהו. תיקו.',
  },
};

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
                clock = () => performance.now(), random = Math.random, onSay = () => {} } = {}){
    Object.assign(this, { synth, makeUtterance, clock, random, onSay });
    this.turns = new Map();                                        // which version of a line comes next
    this.lang = 'off'; this.heard = new Map(); this.current = null;
    this.names = [null, null];                                     // set when a player is recognised
    this.colors = ['blue', 'yellow'];                              // everyone else is called by color
    this.quietAt = -Infinity;
  }
  // still talking, or only just finished: its echo may still be in the room
  get talking(){
    const now = this.clock();
    if (this.current && now - this.current.at > longest(this.current.text)) this.#finish(this.current);
    return !!this.current || now - this.quietAt < 300;
  }
  // nobody spoke for a moment, so an answer to the last line had its chance
  quietFor(ms){ return !this.talking && this.clock() - this.quietAt >= ms; }
  nameOf(who){ return this.names[who] ?? this.colorOf(this.colors[who]); }
  colorOf(color){ return COLORS[color][Number(this.lang === 'he')]; }
  #finish(line){ if (this.current === line){ this.current = null; this.quietAt = this.clock(); } }
  #version(key, text){
    if (!Array.isArray(text)) return text;
    const turn = this.turns.get(key) ?? Math.floor(this.random() * text.length);
    this.turns.set(key, turn + 1);
    return text[turn % text.length];
  }
  has(lang){ return !!this.synth && !!pickVoice(this.synth.getVoices(), lang); }
  set(lang){ this.lang = lang; this.hush(); }
  hush(){ if (this.current) this.#finish(this.current); this.heard.clear(); this.synth?.cancel(); }

  // Says the line now or not at all: advice that arrives late is wrong advice.
  // Returns whether it was spoken.
  say(key, vars = {}){
    if (this.lang === 'off' || !this.synth) return false;
    const now = this.clock(), level = LEVEL[key], id = `${key}/${vars.who ?? ''}`;
    if (now - (this.heard.get(id) ?? -Infinity) < (LONG_GAP[key] ?? GAP[level])) return false;
    if (this.current && now - this.current.at < longest(this.current.text)){
      if (level < 3 && level <= this.current.level) return false;
    }
    const voice = pickVoice(this.synth.getVoices(), this.lang);
    if (!voice) return false;
    if (this.current) this.synth.cancel();

    const name = vars.who === undefined ? '' : this.nameOf(vars.who);
    const names = `${this.nameOf(0)} ${this.lang === 'he' ? 'ו' : 'and '}${this.nameOf(1)}`;
    const text = this.#version(key, LINES[this.lang][key]({ ...vars, name, names }));
    const u = this.makeUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.rate = speedOf(key);
    const mine = this.current = { level, at: now, u, text };             // keeping u stops it being cleaned up mid-word
    u.onend = u.onerror = () => this.#finish(mine);
    this.heard.set(id, now);
    this.synth.speak(u);
    this.onSay(key, text);
    return true;
  }
}
