// The spoken commands. Add another way to say something by adding it here.
import { NAMES } from './names.js';
import { COLORS } from './words.js';

export const PHRASES = {
  start:    { en: ['Start', 'Go', "Let's go", 'Start the game', "Let's start", 'Ready', "We're ready"], he: ['התחל', 'להתחיל', 'מתחילים', 'קדימה', 'יאללה', 'מוכנים', 'אנחנו מוכנים'] },
  again:    { en: ['Again', 'Play again', 'One more time', 'Rematch', 'Another game', 'One more'], he: ['שוב', 'עוד פעם', 'עוד סיבוב', 'משחק חדש', 'עוד משחק', 'עוד אחד'] },
  pause:    { en: ['Pause', 'Hold on', 'Pause the game'], he: ['הפסקה', 'רגע', 'חכה'] },
  resume:   { en: ['Continue', 'Resume', 'Keep going'], he: ['המשך', 'להמשיך', 'ממשיכים'] },
  stop:     { en: ['Stop', 'Stop the game', 'End the game', 'Finish'], he: ['עצור', 'סטופ', 'סיום', 'לסיים', 'סוף המשחק'] },
  back:     { en: ['Back', 'Go back', 'Main menu'], he: ['חזרה', 'אחורה', 'תפריט'] },
  leave:    { en: ['Exit', 'Exit the game', 'Quit'], he: ['יציאה', 'לצאת'] },
  board:    { en: ['Leaderboard', 'Show the leaderboard', 'High scores'], he: ['שיאים', 'טבלה', 'לוח שיאים'] },
  join:     { en: ['Sign up', 'Sign me up', 'New player', 'Register'], he: ['להצטרף', 'מצטרפים', 'פעם ראשונה', 'שם חדש', 'שחקן חדש', 'שחקנית חדשה'] },
  next:     { en: ['Next', 'Next player', 'Keep it'], he: ['הבא', 'הלאה', 'להשאיר'] },
  players:  { en: ['Players', 'Change players', 'Switch players'], he: ['שחקנים', 'להחליף שחקנים', 'החלפת שחקנים'] },
  me:       { en: ["That's me", "It's me"], he: ['זה אני', 'כן זה אני'] },
  games:    { en: ['Last games', 'Game history', 'History'], he: ['משחקים אחרונים', 'היסטוריה'] },
  guest:    { en: ['Just play', 'Guest', 'No name'], he: ['בלי שם', 'סתם לשחק', 'אורח'] },
  rename:   { en: ['Change name', 'Change a name', 'Rename'], he: ['להחליף שם', 'לשנות שם', 'שינוי שם'] },
  colors:   { en: ['Colors', 'Change colors', 'Change my color'], he: ['צבעים', 'להחליף צבע', 'צבע אחר'] },
  ...Object.fromEntries(Object.entries(COLORS).map(([what, [en, he]]) => [what, { en: [en], he: [he] }])),
  30:       { en: ['Thirty seconds', '30 seconds'], he: ['שלושים שניות', '30 שניות'] },
  60:       { en: ['Sixty seconds', '60 seconds', 'One minute'], he: ['שישים שניות', '60 שניות', 'דקה'] },
  90:       { en: ['Ninety seconds', '90 seconds'], he: ['תשעים שניות', '90 שניות'] },
  stranger: { en: ["That's not me", 'Wrong name'], he: ['זה לא אני', 'שם לא נכון'] },
  photo:    { en: ['New photo', 'Take my photo', 'Photo'], he: ['תמונה חדשה', 'תמונה', 'עוד תמונה'] },
  music:    { en: ['Music on', 'Play music', 'Normal music'], he: ['מוזיקה', 'עם מוזיקה', 'מוזיקה רגילה'] },
  softMusic: { en: ['Quiet music', 'Soft music', 'Music down', 'Low music'], he: ['מוזיקה חלשה', 'מוזיקה שקטה'] },
  noMusic:  { en: ['No music', 'Music off'], he: ['בלי מוזיקה', 'מוזיקה כבויה'] },
  yes:      { en: ['Yes', 'Yeah', 'OK', 'Correct', 'Right', "That's right", 'Sure'], he: ['כן', 'נכון', 'בטח', 'בסדר', 'אוקיי', 'סבבה'] },
  no:       { en: ['No', 'No thanks', 'Wrong'], he: ['לא', 'לא תודה', 'לא נכון'] },
  skip:     { en: ['Skip', 'Skip it'], he: ['דלג', 'לדלג'] },
};

// The model writes some words its own way, and finds them much better spelled like that. Nobody ever sees these.
export const SPELLED = { 'לוח שיאים': 'לוח שאים', 'יציאה': 'יציה' };

// Scores are log probabilities: 0 is certain. A command must be likely enough and
// clearly likelier than the next different one; otherwise nobody gave a command.
export const LIMITS = { least: -10, lead: 2.5 };
// During a round a wrong "pause" ruins it, and people talk, laugh and shout. In 131 pieces of ordinary talk the best score
// was -7.6, and players' real "pause" and "stop" scored -6.7 or better. In a real match -8.0 and -9.2 stopped the clock by mistake.
export const STRICT = { ...LIMITS, least: -7 };

// A common word that the model also hears when someone says a rarer one that sounds like it. In 24 voices saying
// "שיאים" it led by 3 at most (once 4.8), in 26 saying "סיום" nearly always by more than 4. So it has to win clearly.
const COMMON = { 'סיום': 'שיאים' }, CLEARLY = 3.5;
const leads = heard => heard.flatMap(h => heard.filter(r => r.text && r.text === COMMON[h.text]).map(r => ({ h, by: h.score - r.score })));

// heard: [{ what, text, score }]
export function decide(heard, { least, lead } = LIMITS){
  const wrong = leads(heard).filter(({ by }) => by < CLEARLY).map(({ h }) => h);
  const [first, ...rest] = heard.filter(h => !wrong.includes(h)).sort((a, b) => b.score - a.score);
  if (!first || first.score < least) return null;
  const next = rest.find(h => h.what !== first.what);
  return !next || first.score - next.score >= lead ? first : null;
}

// An early guess counts only when the last bit of silence cannot change it: in 1,700 tests it moved
// a score by 2.1 at most. So it has to pass, or miss, the limits with room to spare.
const SPARE = 2.2;
export const clear = (heard, { least, lead } = LIMITS) => !!decide(heard, { least: least + SPARE, lead: lead + SPARE })
  && leads(heard).every(({ by }) => Math.abs(by - CLEARLY) >= SPARE)
  || heard.every(h => h.score < least - SPARE);

const INTRO = /^(my name is|the name is|name is|i am|i'm|it's|this is|call me|קוראים לי|השם שלי(?: זה| הוא)?|אני|שמי)\s+/i;
const plain = t => t.toLowerCase().replace(/[^\p{L}\s'-]/gu, '').trim();
function edits(a, b){
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++)
    row = row.reduce((next, up, j) => (next.push(j ? Math.min(next[j - 1] + 1, up + 1, row[j - 1] + (a[i - 1] !== b[j - 1])) : i), next), []);
  return row[b.length];
}
// Turns what was heard into a name to confirm out loud. best: likeliest known name.
export function pickName(text, best, lang, known = []){
  if (best && best.score > -7) return best.what;
  const said = plain(text).replace(INTRO, ''), names = [...known, ...NAMES[lang]];
  const close = names.map(n => [n, edits(plain(n), said)]).sort((a, b) => a[1] - b[1])[0];
  if (said && close[1] <= (said.length > 4 ? 2 : 1)) return close[0];
  if (best && best.score > -10.5) return best.what;
  // an unknown name: one or two words that look like the chosen language
  const own = lang === 'he' ? /^[\u05d0-\u05ea'-]{2,}( [\u05d0-\u05ea'-]{2,})?$/ : /^[a-z'-]{2,14}( [a-z'-]{2,14})?$/;
  return own.test(said) ? said.replace(/(^|[ -])\p{L}/gu, c => c.toUpperCase()) : null;
}
