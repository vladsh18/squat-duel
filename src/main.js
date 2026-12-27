// Squat Duel: two players, one camera, most correct squats wins.
// This file runs the match. The parts it uses each have their own file.
import { openCamera, openMicrophone, loadTracker, loadFaceMind } from './camera.js';
import { readBody, onePerPerson, Seats, Sight, POINT } from './people.js';
import { RULES, SquatJudge, measure } from './squat-judge.js';
import { Measuring } from './measuring.js';
import { DUEL, verdict } from './duel.js';
import { Stage, instruction } from './stage.js';
import { PALETTE } from './palette.js';
import { WORDS, COLORS } from './words.js';
import { Hold, signOf } from './signs.js';
import { Sound } from './sound.js';
import { Music, LEVELS } from './music.js';
import { Guide } from './guide.js';
import { Coach } from './coach.js';
import { Clips } from './clips.js';
import { Ears } from './ears.js';
import { Brain } from './brain.js';
import { VIEW } from './faces.js';
import { Booth } from './booth.js';
import { PHOTO, facing, weigh } from './photo.js';
import { Roster, Refusals, likeness } from './roster.js';
import { DebugLog } from './debug-log.js';
import { Games, Logs } from './games.js';
import { madeName } from './names.js';
import { store } from './store.js';
import { VERSION } from './version.js';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const setting = {
  read: key => store.getItem('sd_' + key),
  write: (key, value) => { try { store.setItem('sd_' + key, value); } catch {} },
};

const t = key => WORDS[key][Number(voice === 'he')];
const SIDE = ['side0','side1'];
const displayName = p => p.known?.name ?? t(p.color);
const MISSES = ['low','stand','lean','fast'];
let problemKey = '', loadingKey = '';
function paintLanguage(){
  const he = voice === 'he';
  document.documentElement.lang = he ? 'he' : 'en';
  document.title = t('title').replace('\n',' ');
  const automatic = voice === 'off' || tracker && ['off','failed'].includes(listening);
  const labels = {
    '.pitch h1':'title', '.pitch p':'goal', '.pitch li:first-child':'side', '#startTip':automatic ? 'auto' : 'tip',
    '.pitch li:last-child':'rep', '.safety':'safety', '.board header b':'board', '#boardTitle':'board', '.board .empty':'nobody',
    'fieldset:has([data-len]) legend':'length', 'fieldset:has([data-voice]) legend':'voice',
    '[data-voice=en]':'en', '[data-voice=he]':'he', '[data-voice=off]':'mute',
    'fieldset:has([data-music]) legend':'music', '[data-music=off]':'musicOff', '[data-music=low]':'musicLow', '[data-music=normal]':'musicNormal',
    '#turnOn span':'camera', '#bodyLines':'lines', '#soundOn':'audio',
    '#keyHelp':'help', '#missTable th:first-child':'misses', '#saveLog':'save',
  };
  for (const [selector,key] of Object.entries(labels))
    for (const el of all(selector)) localize(el,he).textContent = t(key);
  for (const el of all('[data-voice=en],[data-voice=he]')) localize(el, el.dataset.voice === 'he');   // languages by their own names
  for (const el of all('[data-len]')) localize(el,he).textContent = el.dataset.len+t('seconds');
  for (const el of all('.privacy'))
    localize(el,he).textContent = (video.srcObject?.active ? t('live')+' · ' : '')+t('privacy');
  for (const id of ['orderBox','place1','place2','cue1','cue2','problem','loading','missTable']) localize($(id),he);
  for (const el of all('.board')) localize(el,he);
  localize($('musicOn'),he).textContent = musicNow();
  $('turnOn').hidden = !!tracker; paintLeave();
  $('problem').textContent = problemKey ? t(problemKey) : '';
  $('loading').textContent = loadingKey ? t(loadingKey) : '';
}
const WAY_BACK = { back: 'STEP BACK', closer: 'COME CLOSER', left: 'STEP LEFT', right: 'STEP RIGHT' };
const LOOK_EVERY = 300, LOOKS_NEEDED = 4, LOOKS_KEPT = 6;      // ms between looks at a face, and looks before deciding who it is

/* ------------------------------- players ------------------------------- */
class Player {
  constructor(seat, color){ this.seat = seat; this.color = color; this.hold = new Hold(); this.judge = new SquatJudge(); this.measuring = new Measuring(); this.known = null; this.enter(); }
  enter(){                                    // a new duel
    this.squats = 0; this.mainSquats = 0; this.behind = 0; this.misses = Object.fromEntries(MISSES.map(k => [k, 0]));
    this.unmeasure();
    this.sight = new Sight(); this.finishing = false; this.outAt = 0;
    this.body = this.points = this.world = null;
    this.seen = false; this.gone = 99; this.wholeAt = -Infinity;
    this.warn = ''; this.cue = null; this.advice = ''; this.adviceAt = 0; this.deepAt = -Infinity; this.record = false;
    this.settle(); this.meet();
  }
  unmeasure(){ this.standing = this.spot = null; this.measuring.clear(); }      // both learned while they stand still
  settle(){ this.judge.reset(); this.depth = 0; this.reached = false; }
  // known: the saved player, or someone new who is saved after the game. guest: chose to play without a name. chosen: by
  // hand, so the camera does not overrule it. unread: said no to being saved before their face was read. kept: from the game before, until the camera has looked.
  meet(){ this.known = null; this.guest = this.chosen = this.kept = this.unread = false; this.faces = []; this.odd = 0; this.photo = null; this.faceAt = 0; }
  get settled(){ return !!this.known || this.guest; }
  get look(){ return PALETTE[this.color]; }
  get name(){ return displayName(this); }
  get visible(){ return !!this.body && this.gone < 12; }
  inPlace(){ return this.sight.is; }
}
const chosen = (setting.read('colors') ?? '').split(',').filter(c => PALETTE[c]);
const players = (new Set(chosen).size === 2 ? chosen : ['blue', 'yellow']).map((color, seat) => new Player(seat, color));
const seats = new Seats(), roster = new Roster(), log = new DebugLog(), logs = new Logs(), history = new Games(roster, { logs });
const video = $('camera'), stage = new Stage($('overlay'), video), sound = new Sound(), music = new Music(() => sound.audio);
const note = (type, data) => log.event(performance.now(), type, data);
const clips = new Clips();                      // English is recorded. Hebrew is spoken by the computer's own voice
const guide = new Guide({ recorded: clips, speaking: () => hearing || !!ears?.cutter.word, onSay: key => note('say', { key, lang: guide.lang }) });

/* -------------------------------- match -------------------------------- */
// START -> SETUP (each player is measured while standing still) -> READY (waits for "start") -> COUNT -> PLAY -> RESULT.
// WHO and COLORS are side steps from READY, PAUSE from COUNT and PLAY, BOARD from START and RESULT.
// Every phase has a way back: see ORDERS and WAYS.
let phase = 'START';
let secs = 60, matchSecs = secs, round = 1, played = 0, roundSecs = secs, roundStartSquats = 0;
let games = 0;                                 // played by the same people, one after another
let countAt = 0, beat = -1, briefed = false;
let tracker = null, skeleton = false, fps = 0, enteredAt = 0;

function enter(next){
  note('phase', { from: phase, to: next, round, reps: players.map(p => p.squats), fps: Math.round(fps) });
  phase = next; beat = -1; enteredAt = performance.now(); goingOn = false; guide.due = Infinity; guide.movedOn();
  guide.calm = ['SETUP', 'WHO', 'COLORS', 'READY'].includes(next) || next === 'COUNT' && !played && round === 1;
  players.forEach(p => p.hold.wait());
  document.body.dataset.phase = next;
  if (next === 'RESULT' || next === 'BOARD') paintLanguage();
  if (next === 'BOARD') paintBoards();
  setTimeout(keepLog, 100);
  paintListening(); tellMusic();
}
function newDuel(){
  if (!tracker) return;
  if (ask) endAsking();
  toAsk = []; game = null;
  // a rematch starts with the same people, unless the camera then sees someone else
  const same = games ? players.map(({ known, guest, unread }) => ({ known, guest, unread, kept: true })) : [];
  players.forEach((p, i) => Object.assign((p.enter(), p), same[i]));
  callThem(); ordered = -Infinity;
  round = 1; played = overAt = 0; coach = new Coach(); invited = greeted = false;
  gameFrom = performance.now(); enter('SETUP');
}
// The voice calls people by a name only if they chose it. Nobody knows yet that they are "Fox".
function callThem(){ players.forEach(p => { guide.names[p.seat] = p.known && !p.known.made ? p.known.name : null; }); }

// Each player is measured on their own, and stays measured while the other one gets into place.
const LEFT_MS = 1500;
const leftSpot = (p, now, ms = LEFT_MS) => now - p.wholeAt > ms || p.spot.state === 'out' && now - p.outAt > ms;
function remeasure(p){ note('unready', { player: p.seat, seen: p.sight.here, spot: p.spot?.state }); p.unmeasure(); }
function stepSetup(now){
  for (const p of players){
    if (p.standing){ if (leftSpot(p, now)) remeasure(p); continue; }
    if (!p.sight.is){ p.measuring.clear(); continue; }
    const before = p.measuring.low, done = p.measuring.read(now);
    if (p.measuring.low && p.measuring.low !== before) note('calib-retry', { player: p.seat, low: p.measuring.low });
    if (done){ Object.assign(p, done); sound.play('reach', p.seat); note('measured', { player: p.seat }); }
  }
  coach.look(now, players.map(p => p.sight.state), players.map(p => p.standing ? '' : p.measuring.low), (key, who, low) => guide.say(key, { who, low }));
  if (!players.every(p => p.standing && p.sight.is)) return;
  note('calibrated', { refs: players.map(p => p.standing), fps: Math.round(fps) });
  proceed(now);
}
// "Start" before both are in place: it starts as soon as they are, and until then the voice says what is missing.
const ORDER_MS = 20000;
let ordered = -Infinity;
function startSoon(){ ordered = performance.now(); if (!players.every(p => p.sight.is)) guide.say('notYet'); coach.ask(); }
// With voice commands the players say when. Without them the round starts by itself.
function proceed(now){
  if (now - ordered < ORDER_MS) return countIn(now, secs);
  if (listening === 'on' || listening === 'loading'){ sound.play('ready'); enter('READY'); }
  else countIn(now, secs);
}
// What to say, and mostly what not to: see coach.js.
let coach = new Coach();

let invited = false, invitedAt = 0, greeted = false, reminders = 0;
function stepReady(now){
  if (listening !== 'on' && listening !== 'loading') return countIn(now, secs);
  const lost = players.filter(p => leftSpot(p, now));
  if (lost.length){ lost.forEach(remeasure); invited = false; return enter('SETUP'); }       // not set any more, so no offer to start
  if (listening !== 'on') return;
  if (!guide.quietFor(2000) || speaking()) return;         // people often answer the last line right away
  if (!invited){
    // the whole invitation once per game. After stepping out and back, a short one will do
    invited = guide.say(greeted ? 'sayStart' : 'ready', { game: games + 1, friends: players.every(p => p.known && !p.known.made) }) || guide.lang === 'off';
    greeted ||= invited; invitedAt = now; reminders = 0;
  } else if (now - invitedAt > 20000 * 2 ** reminders && guide.say('sayStart')){ invitedAt = now; reminders++; }
}

function countIn(now, length){
  roundSecs = length; invited = false;
  if (round === 1) matchSecs = length;                     // the length may be changed again before scores are saved
  const line = played ? '' : round > 1 ? 'sudden' : briefed ? 'soon' : 'measured';
  // leave time to hear the instructions before 3-2-1
  countAt = now + (guide.lang === 'off' || !line ? 0 : { measured: 5000, sudden: 3500, soon: 2500 }[line]);
  briefed = true;
  enter('COUNT');
  if (line) guide.say(line, { secs: length });
  guide.due = countAt; countBy = countAt + 5000;
}
let countBy = 0;                                           // by then it starts, also when the voice is still busy
const countLeft = now => DUEL.countdownSecs - Math.max(0, Math.floor((now - countAt) / 1000));
function stepCount(now){
  const lost = players.filter(p => leftSpot(p, now));
  if (lost.length){                                        // nobody starts against someone who is not there
    note('count-stopped', { players: lost.map(p => p.seat) });
    if (played || round > 1) return holdFor(lost[0], now);
    guide.hush(); lost.forEach(remeasure); ordered = now; return enter('SETUP');              // they did say start: it goes on by itself
  }
  if (beat < 0 && guide.talking && now < countBy) countAt = Math.max(countAt, now + 700);     // first let it finish, and a breath
  if (now < countAt) return;
  guide.due = now;                                         // from here on, only the numbers
  const n = countLeft(now);
  if (n > 0){ if (n !== beat){ beat = n; sound.play('tick'); guide.say('count', { n }); } return; }
  if (!played) roundStartSquats = players[0].squats + players[1].squats;
  players.forEach(p => p.settle());
  enter('PLAY'); sound.play('start'); guide.say('go');
}

// The clock is at zero, but a squat that is already deep enough may still be finished.
const FINISH_MS = 1500;
let overAt = 0;
function lastSquats(now){
  if (!overAt){
    overAt = now; players.forEach(p => { p.finishing = p.spot.state !== 'out' && p.judge.phase === 'down' && p.judge.bottom >= RULES.depth; });
    note('time', { finishing: players.map(p => p.finishing) });
  }
  if (now - overAt < FINISH_MS && players.some(p => p.finishing)) return true;
  players.forEach(p => { p.finishing = false; }); overAt = 0;
  return false;
}
const apart = () => Math.abs(players[0].squats - players[1].squats);
function stepRound(now, passed){
  if (!overAt && stopForAway(now)) return;
  played += passed / 1000;
  const left = Math.ceil(roundSecs - played);
  if (left > 0){
    if (left === beat) return;
    beat = left;
    guide.due = now + Math.max(0, left > 10 ? left - 10 : left - 5) * 1000;                    // advice may not run into the time calls
    if (left <= 5){ sound.play('tick'); guide.say('count', { n: left }); }
    else if (left === 10) guide.say('ten', { apart: apart() });
    else if (round === 1 && left === roundSecs / 2) guide.say('half', { apart: apart() });
    return;
  }
  if (lastSquats(now)) return;
  const [a, b] = players.map(p => p.squats);
  if (round === 1) players.forEach(p => { p.mainSquats = p.squats; });
  if (verdict(a, b, a + b > roundStartSquats).sudden){
    round++; played = 0; sound.play('tie'); countIn(now, DUEL.suddenSecs);
  } else finish();
}
function pause(){ enter('PAUSE'); guide.say('paused'); }

// Going on waits for both players: whoever walked off gets time to come back. Wherever they
// then stand becomes their spot, so nobody has to find the old one.
const BACK_MS = 1500, AWAY_MS = 3000;
let goingOn = false;
function goOn(){ goingOn = true; players.forEach(p => p.measuring.clear()); paintListening(); }
function stepPause(now){
  if (!goingOn) return;
  if (!players.every(p => p.inPlace())){ players.forEach(p => { if (!p.inPlace()) p.measuring.clear(); }); if (guide.quietFor(2500)) guide.say('places'); return; }
  const spots = players.map(p => p.measuring.spot(now, BACK_MS));
  if (!spots.every(Boolean)) return;
  players.forEach((p, i) => { p.spot = spots[i]; p.warn = ''; });
  countIn(now, roundSecs);
}
// The clock does not run against someone the camera cannot see.
function stopForAway(now){
  const away = players.find(p => now - Math.max(p.wholeAt, enteredAt) > AWAY_MS || p.spot.state === 'out' && now - p.outAt > AWAY_MS);
  if (away) holdFor(away, now);
  return !!away;
}
function holdFor(away, now){
  const seen = now - away.wholeAt <= AWAY_MS;
  note('away', { player: away.seat, seen });
  const told = away.lostAt > now - 5000;                    // just heard "I can't see you"
  enter('PAUSE'); guide.say(seen ? 'strayed' : 'away', { who: away.seat, told }); goOn();
}

function finish(){
  if (round === 1) players.forEach(p => { p.mainSquats = p.squats; });
  const [a, b] = players.map(p => p.squats);
  sound.play('over');
  if (a === b) guide.say('draw', { a }); else guide.say('win', { who: a > b ? 0 : 1, a: Math.max(a, b), b: Math.min(a, b), behind: players[a > b ? 0 : 1].behind });
  games++; ordered = -Infinity;
  for (const p of players) if (p.known?.made && !p.chosen && !roster.has(p.known) && refusals.covers(p.known.faces)) wear(p, null);
  if (a + b > 0) players.forEach(p => { if (p.known && !roster.has(p.known)){ if (!roster.enroll(p.known)) note('error', { message: 'player: not saved, storage is full' }); note('joined', { player: p.seat, made: !!p.known.made }); } });
  game = a + b > 0 ? history.add({ secs: matchSecs, squats: [a, b], main: players.map(p => p.mainSquats),
    colors: players.map(p => p.color), misses: players.map(p => ({ ...p.misses })) }, [null, null]) : null;
  creditGame();
  enter('RESULT');
  if (game) logs.keep(game.id, log.toJSON(gameFrom)).catch(problem => note('error', { message: 'log: ' + problem.message }));
  toShoot = []; invitedMore = false;
  paintResult();
}
// The game counts for whoever is named now, also when that is corrected afterwards.
let game = null, gameFrom = 0;
function creditGame(){
  if (game) history.assign(game, players.map(p => p.known)).forEach((record, i) => { players[i].record = record; });
}

/* ------------------------------- judging ------------------------------- */
function judge(p, now){
  const result = p.judge.update(measure(p.world, p.standing), now);
  p.depth = p.judge.depth;
  const low = p.judge.phase === 'down' && p.judge.bottom >= RULES.depth;
  if (low && !p.reached) sound.play('reach', p.seat);
  p.reached = low;
  if (!result) return;
  log.event(now, 'verdict', { player: p.seat, ...result });
  p.finishing = false;
  if (!result.ok){
    p.misses[result.why]++;
    p.cue = { why: result.why, until: now + 1400 };
    sound.play('nope'); guide.say(result.why, { who: p.seat });
    return;
  }
  const other = players[1 - p.seat], rival = other.squats, passing = p.squats === rival;
  p.squats++; guide.well(p.seat);
  other.behind = Math.max(other.behind, p.squats - rival);
  p.cue = { deep: result.deep, until: now + (result.deep ? 1400 : 900) };
  sound.play('squat', p.squats);
  if (roundSecs - played < 6.5) return;                     // the last seconds are counted out loud
  const who = p.seat, missed = MISSES.some(k => p.misses[k]);
  if (result.deep && now - p.deepAt > 10000 && guide.say('deep', { who })){ p.deepAt = now; return; }      // it counted, so not every time
  if (p.squats === rival && p.behind >= 3) guide.say('caught', { who });
  else if (p.squats % 5 === 0) guide.say('streak', { who, n: p.squats });
  else if (passing && p.squats > 2) guide.say('lead', { who });
  else if (p.squats === 1 && (!games || missed)) guide.say('first', { who });   // now they know what counts
}
// Players stay where they were measured: drifting turns the ring, leaving it stops the count.
function checkSpot(p, now){
  if (followSpot(p, now) === 'out'){ p.warn = WAY_BACK[p.spot.step]; advise(p, p.spot.step, now); }
}
function followSpot(p, now){
  const before = p.spot.state, state = p.spot.update(p.body.foot, measure(p.world, p.standing).bent);
  if (state === 'out' && before !== 'out') p.outAt = now;
  if (state !== before) log.event(now, 'spot', { player: p.seat, is: state, step: p.spot.step,
    side: +p.spot.side.toFixed(2), near: +p.spot.near.toFixed(2) });
  return state;
}
// Tracking flickers, so advice is only spoken once it has held for a moment.
function advise(p, key, now, hold = 700){
  if (key !== p.advice){ p.advice = key; p.adviceAt = now; }
  if (key && now - p.adviceAt >= hold && guide.say(key, { who: p.seat }) && key === 'lost') p.lostAt = now;
}

/* ------------------------------- the camera ------------------------------- */
const WATCHING = new Set(['SETUP', 'WHO', 'READY', 'COLORS', 'COUNT', 'PLAY', 'PAUSE']);
function findPeople(now){
  let found;
  try { found = tracker.detectForVideo(video, now); }
  catch (problem){ note('error', { message: 'tracking: ' + problem.message }); return null; }
  return onePerPerson(found.landmarks
    .map((points, i) => ({ points, world: found.worldLandmarks[i] }))
    .filter(p => p.points.length >= 33 && p.world?.length >= 33)
    .map(p => ({ ...p, body: readBody(p.points, stage.aspect) })));
}
function look(now){
  const people = findPeople(now);
  if (!people) return;
  if (phase === 'SETUP' && !players.some(p => p.standing)) seats.release();      // until then, your side is your seat
  const before = [...seats.last], placed = seats.take(people);

  const active = phase === 'COUNT' || phase === 'PLAY';
  players.forEach((p, i) => {
    const person = placed[i];
    p.seen = !!person;
    p.sight.update(!!person?.body.whole, now, !!person);
    if (!person){
      readSign(p, null, now);
      p.gone++; p.warn = p.gone > 12 ? 'NOT IN VIEW' : '';
      if (active && p.warn) advise(p, 'lost', now);
      if (phase === 'SETUP' && p.gone === 30 && p.faces.length && eyesReady && !p.chosen){ p.meet(); callThem(); }
      return;
    }
    // a sudden sideways jump usually means the players were mixed up
    if (before[i] !== null && Math.abs(person.body.across - before[i]) > 0.2)
      log.event(now, 'jump', { player: i, from: +before[i].toFixed(2), to: +person.body.across.toFixed(2) });
    Object.assign(p, person, { gone: 0, warn: p.sight.is ? '' : 'STEP BACK' });
    if (!person.body.whole){ readSign(p, p.points, now); if (active && p.warn) advise(p, 'stepBack', now); return; }
    p.wholeAt = now;
    if (active && p.spot?.state !== 'out') p.advice = '';
    readSign(p, p.points, now);
    if (phase === 'PAUSE' && goingOn || phase === 'SETUP' && !p.standing) p.measuring.add(now, p.world, p.body.foot);
    if (phase === 'SETUP' && p.standing) followSpot(p, now);
    if (p.spot && !['SETUP', 'WHO', 'PAUSE', 'COLORS'].includes(phase)) checkSpot(p, now);
    if (phase === 'PLAY' && p.spot.state !== 'out' && (!overAt || p.finishing)) judge(p, now);
  });
  const clear = p => p.seen && p.body.whole;
  log.frame(now, phase, players.map(p => clear(p) ? p.world : null), players.map(p => clear(p) ? p.spot : null));
  for (const p of players){
    const is = p.sight.state;
    if (is !== p.view) log.event(now, 'view', { player: p.seat, is: p.view = is, people: people.length, ...is === 'cut' && { why: p.body?.missing } });
  }
}


/* -------------------------------- signs --------------------------------
   The same actions as the spoken ones, made with the arms. See signs.js.   */
function readSign(p, points, now){
  // A winner cheers with both arms up: that must not start the next match.
  const calm = !ask && (phase === 'RESULT' || phase === 'START'), quiet = calm && now - enteredAt < 4000;
  // nobody asks for anything in the middle of a squat
  const sign = !points || quiet || phase === 'PLAY' && p.depth > .2 ? '' : signOf(points);
  // a question to one player is answered by that player
  const walking = phase === 'COUNT' && (!p.sight.is || p.spot?.state === 'out');         // crossed arms on the way out mean nothing
  const mine = walking ? false : phase === 'COLORS' ? players[chooser] === p : !ask?.p || ask.shoot || ask.p === p;
  const way = sign && mine && waysNow().find(w => w.sign === sign);
  const fired = p.hold.update(way ? sign : '', now, sign === 'hand' && way?.does === 'next' ? 900 : calm ? 1800 : undefined);
  if (!fired) return;
  note('sign', { player: p.seat, sign: fired, does: way.does });
  Object.assign(ring, { done: 1, sign: fired, seat: p.seat, until: now + 450 });
  act(way.does, p, '');
  if (sign === 'hand' && way.does === 'next') p.hold.again(now);              // keep the hand up to move along the list
}
// Screens without the camera picture still watch for signs, a few times a second.
let signsAt = 0;
function watchSigns(now){
  if (now - signsAt < 110 || ask?.shoot?.step === 'smile') return;
  signsAt = now;
  const people = findPeople(now);
  if (!people) return;
  const placed = seats.take(people);
  players.forEach((p, i) => readSign(p, placed[i]?.points ?? null, now));
}
// A sign takes a moment to count. The ring at the player and the button it presses fill together,
// empty again when the arms come down early, and show a tick once it counted.
const ring = { done: 0, sign: '', seat: 0, until: 0 };
function paintHold(now){
  const p = players.reduce((a, b) => b.hold.done > a.hold.done ? b : a), el = $('hold');
  if (now > ring.until){
    if (p.hold.done > 0) Object.assign(ring, { done: p.hold.done, sign: p.hold.sign, seat: p.seat });
    else ring.done = Math.max(0, ring.done - .06);
  }
  const { done, sign, seat } = ring, does = waysNow().find(w => w.sign === sign)?.does, counted = now <= ring.until;
  el.hidden = done < .08;                                    // a wave does not flash the screen
  for (const b of all('#ways .way, #choose .pick')){                 // in a list, the lit choice is the button
    const fills = !el.hidden && !counted && (b.dataset.do ? b.dataset.do === does : sign === 'go' && b.ariaPressed === 'true');
    b.classList.toggle('signing', fills); if (fills) b.style.setProperty('--sign', done.toFixed(3));
  }
  if (el.hidden) return;
  if (el.dataset.sign !== sign) el.querySelector('use').setAttribute('href', '#sign-' + (el.dataset.sign = sign));
  el.className = SIDE[seat] + (counted ? ' counted' : ''); el.style.setProperty('--done', done.toFixed(3));
  el.style.left = WATCHING.has(phase) && !ask?.shoot && players[seat].seen ? stage.across(players[seat]) + 'px' : '';
}

/* ------------------------------- waiting -------------------------------
   Where nothing has to be chosen, the game moves on after a quiet while. The
   button it will press fills slowly. No numbers, no sound, and every word, sign
   or question starts it over. */
const PATIENT = 12000;
let waitFor = '', waitFrom = 0, waitBegan = 0, waiting = null;
// ownVoice: the wait goes on while the game itself is talking.
function waited(now, what, does, patient = PATIENT, ownVoice = false){
  if (what !== waitFor) waitBegan = now;
  if (what !== waitFor || guide.talking && !ownVoice || speaking() || players.some(p => p.hold.done > 0)){ waitFor = what; waitFrom = now; }
  const done = now - waitBegan > patient * 3 ? 1 : Math.min(1, (now - waitFrom) / patient);       // others chatting does not hold it up forever
  waiting = { does, done };
  return done === 1;
}
function paintWaiting(){
  for (const b of all('#ways .way,#others .pick')){
    const it = !!waiting && waiting.does === (b.dataset.do ?? b.dataset.pick);
    b.classList.toggle('soon', it); if (it) b.style.setProperty('--wait', waiting.done.toFixed(4));
  }
  waiting = null;
}

/* -------------------------------- colors -------------------------------- */
function paintColors(){
  players.forEach((p, i) => {
    guide.colors[i] = p.color;
    for (const [key, shade] of [['c', 'main'], ['d', 'shade'], ['p', 'pale']]) document.documentElement.style.setProperty(`--${key}${i}`, p.look[shade]);
  });
}
function setColor(p, color, say = true){
  if (players[1 - p.seat].color === color) return guide.say('taken', { color: guide.colorOf(color) });
  p.color = color; setting.write('colors', players.map(q => q.color));
  if (p.known) roster.paint(p.known, color);
  note('color', { player: p.seat, color }); sound.play('reach', p.seat);
  paintColors(); paintSwatches();
  if (say) guide.say('colorIs', { color: guide.colorOf(color) });
}
function nextColor(p){
  const all = Object.keys(PALETTE), rival = players[1 - p.seat].color;
  let i = all.indexOf(p.color);
  do i = (i + 1) % all.length; while (all[i] === rival);
  setColor(p, all[i]);
}
// One player at a time, so a spoken color can only mean one of them.
let chooser = 0;
function chooseColor(seat){
  if (seat > 1) return backToReady();
  chooser = seat;
  if (phase !== 'COLORS') enter('COLORS');
  guide.say('whichColor', { who: seat }); paintSwatches(); paintListening();
}
function backToReady(){ invited = false; enter('READY'); }
function stepColors(now){ if (waited(now, 'color' + chooser, 'next')) chooseColor(chooser + 1); }
function paintSwatches(){
  if (phase !== 'COLORS') return;
  const me = players[chooser], he = voice === 'he';
  $('colors').className = SIDE[chooser]; localize($('colorsTitle'), he).textContent = t('color');
  localize($('colorsCalm'), he).textContent = t('noRush') + ' ' + t('stays').replace('*', he ? t(me.color) : t(me.color).toLowerCase());
  $('swatches').replaceChildren(...Object.keys(PALETTE).map(color => {
    const b = localize(make('button', 'swatch', make('i', ''), make('span', '', t(color))), he);
    b.dataset.color = color; b.style.setProperty('--swatch', PALETTE[color].main);
    b.classList.toggle('mine', me.color === color); b.disabled = players[1 - chooser].color === color;
    b.onclick = () => pickColor(color);
    return b;
  }));
}
function pickColor(color){
  guide.enough();
  if (players[1 - chooser].color === color)return guide.say('taken', { color: guide.colorOf(color) });
  setColor(players[chooser], color, false); chooseColor(chooser + 1);
}

let lastFrame = 0, freshPicture = false;
function awaitPicture(){ video.requestVideoFrameCallback(() => { freshPicture = true; awaitPicture(); }); }
function tick(now){
  requestAnimationFrame(tick);
  const passed = Math.max(0, now - lastFrame); lastFrame = now;
  if (passed) fps += (1000 / passed - fps) * 0.06;
  if (passed > 500 && phase !== 'START') log.event(now, 'stall', { ms: Math.round(passed) });
  if (tracker && WATCHING.has(phase) && !ask?.shoot){
    if (freshPicture && stage.frame()){ freshPicture = false; look(now); meetPlayers(now); }
    ({ SETUP: stepSetup, WHO: stepWho, READY: stepReady, COLORS: stepColors, COUNT: stepCount, PLAY: stepRound, PAUSE: stepPause })[phase]?.(now, passed);
    stage.paint(players, now, { skeleton, phase, count: phase === 'COUNT' && now>=countAt && countLeft(now) });
    paintPlay(now);
  } else if (tracker && freshPicture && stage.frame()){ freshPicture = false; watchSigns(now); }
  if (tracker && (phase === 'RESULT' || phase === 'BOARD') || ask?.shoot) stepAsk(now);
  paintHold(now); paintWaiting(); tellMusic();
  paintLevel();
}

/* ------------------------------- faces -------------------------------
   Everyone's face is read while they get into place, and kept in memory for
   this duel. Known players get their name and color back. Someone new gets a
   made-up name and the best picture so far, and is saved once a game is over.
   Whoever chose to play without a name, or was deleted, is not saved again
   unless they ask for it (refusals). */
let brain = null, eyesReady = false, noEyes = false;
const refusals = new Refusals();
const headshot = new OffscreenCanvas(VIEW, VIEW).getContext('2d', { willReadFrequently: true });
function meetPlayers(now){
  if (!eyesReady || brain.busy || !['SETUP', 'WHO', 'READY'].includes(phase)) return;
  const p = players.filter(q => q.seen && q.body.whole && now - q.faceAt > LOOK_EVERY && (q.faces.length < LOOKS_KEPT || !q.settled && now - q.faceAt > 1500))
    .sort((a, b) => a.faceAt - b.faceAt)[0];
  if (!p) return;
  p.faceAt = now;
  const { videoWidth: w, videoHeight: h } = video, side = p.body.trunk * h * 1.4;
  const left = p.points[POINT.nose].x * w - side / 2, top = p.points[POINT.nose].y * h - side / 2;
  headshot.fillRect(0, 0, VIEW, VIEW);
  headshot.drawImage(video, left, top, side, side, 0, 0, VIEW, VIEW);
  const { data } = headshot.getImageData(0, 0, VIEW, VIEW), photo = portrait(), at = p.faces;
  brain.ask('face', { pixels: data }, [data.buffer]).then(face => {
    if (!face || p.faces !== at) return;                    // no clear face, or someone else by now
    if (at.length && likeness(at.at(-1), face.vector) < 0.2){            // one odd look is a blur, two are someone else
      if (++p.odd > 1){ p.meet(); callThem(); } return;
    }
    p.odd = 0;
    at.push(face.vector); if (at.length > LOOKS_KEPT) at.shift();
    if (p.guest && (p.chosen || p.unread)){ refusals.add([face.vector]); p.unread = false; }
    const good = facing(face) + weigh(photo.near(face), 64).edges / 40;            // looking this way, and sharp
    if (good > (p.photo?.good ?? -1)){ p.photo = { good, src: photo(face) }; if (p.known?.made && !roster.has(p.known)) p.known.photo = p.photo.src; }
    if (at.length >= LOOKS_NEEDED && (!p.settled || p.kept) && !p.chosen) recognise(p);
  }, problem => { eyesReady = false; noEyes = true; note('error', { message: 'faces: ' + problem.message }); });
}
// a small mirrored photo around the face, taken from the same picture
function portrait(){
  const copy = new OffscreenCanvas(VIEW, VIEW); copy.getContext('2d').drawImage(headshot.canvas, 0, 0);
  const cut = face => {
    const c = document.createElement('canvas'), size = c.width = c.height = 112, side = face.high * 1.5;
    const x = c.getContext('2d'); x.scale(-1, 1);
    x.drawImage(copy, face.x + face.wide / 2 - side / 2, face.y + face.high / 2 - side / 2, side, side, -size, 0, size, size);
    return c.toDataURL('image/jpeg', .82);
  };
  cut.near = face => {                                       // the face alone, to see how sharp it is
    const c = new OffscreenCanvas(64, 64).getContext('2d');
    c.drawImage(copy, face.x, face.y, face.wide, face.high, 0, 0, 64, 64);
    return c.getImageData(0, 0, 64, 64).data;
  };
  return cut;
}
function recognise(p){
  const found = roster.recognise(p.faces), match = found, rival = players[1 - p.seat], face = p.faces.at(-1);
  const kept = p.kept, near = some => some.some(f => likeness(f, face) > .25); p.kept = false;
  if (kept && match?.player === p.known && match) return;
  if (match && rival.known === match.player && rival.kept) wear(rival, null), rival.guest = rival.kept = false;   // they changed sides
  if (!match || rival.known === match.player){
    if (kept && (p.known ? near(p.known.faces) || !p.known.faces.length : !refusals.faces.length)) return;
    wear(p, null); p.guest = !match && refusals.covers(p.faces);
    if (!p.guest && p.faces.length >= LOOKS_KEPT) nameNew(p);
    return;
  }
  wear(p, match.player);
  sound.play('reach', p.seat);
  note('recognised', { player: p.seat, sure: +match.sure.toFixed(2) });
}
// Nobody is asked anything: the name can be changed whenever they like.
function nameNew(p){
  const taken = [...roster.players, ...players.map(q => q.known).filter(Boolean)].map(q => q.name);
  p.known = roster.fresh(madeName(voice === 'he' ? 'he' : 'en', taken), p.faces, p.photo?.src ?? '', p.color);
  callThem(); note('new', { player: p.seat });
}
// This saved player stands here: name, and their own color unless the other one has it.
function wear(p, player){
  p.known = player; p.guest = !player; callThem();
  if (player && !['RESULT', 'BOARD'].includes(phase) && PALETTE[player.color] && players[1 - p.seat].color !== player.color){ p.color = player.color; paintColors(); }
}
// This player is not saved, now or in a rematch, unless they ask for it. stored: what was known of their face before.
function refuse(p, stored = []){ const all = [...stored, ...p.faces]; refusals.add(all); p.unread = !all.length; }
// Chosen by hand, before or after a game. player: a saved one, or null to play without a name.
function seatPlayer(p, player){
  const rival = players[1 - p.seat], before = p.known;
  if (player && rival.known === player){ wear(rival, p.known); rival.chosen = true; }          // they were mixed up: trade places
  wear(p, player); p.chosen = true;
  if (player) roster.learn(player, p.faces); else refuse(p);
  if (player && !player.color) roster.paint(player, p.color);
  note('seated', { player: p.seat, known: !!player, after: phase === 'RESULT' });
  if (phase === 'RESULT') creditGame();
  if (before?.made && !before.duels && before !== rival.known && before !== player && roster.has(before)) roster.remove(before.id);     // it was someone else all along
  if (phase === 'RESULT') paintResult();
}

/* ---------------------------- who is playing ----------------------------
   Nobody has to answer anything to play. This panel is for changing players,
   from READY and RESULT, and names, from the leaderboard and RESULT.
   ask: { p, step: pick | name | check, options, at, heard } or { p, shoot }. */
let toAsk = [], ask = null, invitedMore = false, moreAt = 0;
const OTHERS = 3;                                             // saved players shown at once
const NEW = { does: 'join', word: 'newPlayer' }, GUEST = { does: 'guest', word: 'doGuest' };

function stepWho(now){
  if (ask) return stepAsk(now);
  if (toAsk.length) return askWho(toAsk[0]);
  backToReady();
}
// "Players": go through both, starting from who stands there now.
function changePlayers(){
  guide.hush(); toAsk = [...players];
  if (phase === 'RESULT') askWho(toAsk[0]); else enter('WHO');
}
function askWho(p){
  const options = [...p.known ? [{ player: p.known }] : [], ...roster.alike(p.faces).filter(q => q !== p.known).map(player => ({ player })), NEW, GUEST];
  ask = { p, step: 'pick', from: 'pick', options, at: p.guest ? options.length - 1 : 0, heard: null, wrong: [], tries: 0 };
  guide.say('whoPlays', { color: guide.colorOf(p.color) });
  paintAsk();
}
// Changing a name, not while a game is on. Whose, then what.
function askRename(){
  if (!roster.players.length) return;
  guide.hush(); toAsk = [];
  ask = { p: null, rename: true, step: 'pick', options: roster.board(secs).map(player => ({ player })), at: 0, heard: null, wrong: [], tries: 0 };
  guide.say('whoseName'); paintAsk();
}
function stepAsk(now){
  if (ask?.shoot) return stepShoot(now);
  if (ask?.step === 'check' && waited(now, 'name' + ask.heard, 'yes', KEEP_MS)) return acceptName(ask.heard);
  if (ask || !guide.quietFor(900) || speaking() || phase !== 'RESULT') return;    // a choice waits as long as it takes
  if (toShoot.length) return shoot(toShoot.shift(), 'photoAgain');
  if (!invitedMore && listening === 'on') { invitedMore = guide.say('more'); moreAt = now; }
}
function playAsColor(){ const { p } = ask; seatPlayer(p, null); closeAsk('justPlay', { color: guide.colorOf(p.color) }); }
// done with this question, on to the next one
function closeAsk(line, vars){
  const p = ask?.p;
  ask = null; toAsk = toAsk.filter(q => q !== p); paintAsk(); paintShoot();
  if (line) guide.say(line, vars);
  if (phase === 'RESULT'){ if (toAsk.length) askWho(toAsk[0]); else if (line) invitedMore = false; }
}
function endAsking(){ guide.forget(); toAsk = []; toShoot = []; ask = null; paintAsk(); paintShoot(); }

function answer({ command, name }){
  guide.enough();
  const what = command?.what;
  if (ask.shoot) return judgePhoto(what);
  if (what === 'stop' || what === 'back' && ask.step === 'pick') return leaveAsk(what);
  if (what === 'back' || what === 'no' && ask.step === 'check'){        // one step back, not hearing that name again
    if (ask.heard) ask.wrong.push(ask.heard);
    ask.step = ask.step === 'check' ? ask.from : 'pick'; ask.heard = null; ask.tries = 0;
    paintAsk(); return void guide.say(ask.step === 'name' ? 'repeatName' : ask.rename ? 'whoseName' : 'whoAgain');
  }
  if (ask.step === 'check'){                                             // one more try, then it stays: a name can always be changed
    if (what === 'yes' || ++ask.tries > 1) return acceptName(ask.heard);
    return void guide.say('checkName', { heard: ask.heard });
  }
  if (!ask.rename && ['guest', 'no', 'skip'].includes(what)) return playAsColor();
  if (!ask.rename && what === 'join') return askName();
  if (ask.step === 'pick'){
    if (what === 'next') return moveTo((ask.at + 1) % ask.options.length);
    if (what === 'me' || what === 'yes') return take(ask.options[ask.at]);
    const hit = name && ask.options.find(o => o.player?.name === name);     // the name on one of the cards
    if (hit) return take(hit);
  }
  if (!name || what || ask.rename && ask.step === 'pick'){                // not understood: twice is enough, then the screen has to do
    if (++ask.tries < 3) guide.say('repeatName'); return;
  }
  Object.assign(ask, { heard: name, from: ask.step, step: 'check', tries: 0 }); paintAsk(); guide.say('checkName', { heard: name });
}
function moveTo(at){ ask.at = at; sound.play('tick'); paintAsk(); }
function take(option){
  guide.enough();
  if (option.does) return answer({ command: { what: option.does } });
  if (ask.rename){ ask.who = option.player; return askName(); }
  const { p } = ask; seatPlayer(p, option.player);
  closeAsk('hello', { heard: option.player.name });
}
function askName(){
  Object.assign(ask, { step: 'name', heard: null, fresh: true, tries: 0 }); paintAsk();
  guide.say(ask.rename ? 'newName' : 'askName', { who: ask.p?.seat, heard: ask.who?.name });
}
// said and confirmed, or typed
function acceptName(name){
  const { p, who } = ask, known = !who && !ask.fresh && roster.players.find(q => q.name === name);
  if (who){
    roster.rename(who, name); callThem();
    note('renamed'); if (phase === 'RESULT') paintResult(); else paintBoards();
    return closeAsk('renamed', { heard: who.name });
  }
  if (known) return take({ player: known });
  if (p.known?.made){                                        // the made-up name becomes a real one
    roster.rename(p.known, name); p.chosen = true; callThem(); note('renamed');
    if (phase === 'RESULT') paintResult();
    return closeAsk('saved', { heard: p.known.name });
  }
  const player = roster.add(name, p.faces, p.photo?.src ?? '');
  seatPlayer(p, player); roster.paint(player, p.color); note('joined', { player: p.seat });
  closeAsk('saved', { heard: player.name });
}
function leaveAsk(what){
  const { p, rename } = ask, first = players.indexOf(p) === 0 || what === 'stop';
  if (!rename && !first && phase === 'WHO'){ toAsk = [...players]; ask = null; return askWho(players[0]); }
  endAsking();
  if (phase === 'WHO') backToReady();
}

/* ------------------------------- the photo -------------------------------
   Everyone gets a picture while they get into place. Whoever wants a nicer one asks
   for it, comes close and smiles. For 3 seconds at most pictures are taken, and the
   best one is kept; the others are gone with the page.                           */
const KEEP_MS = 5000;                          // a name that was heard is kept after this long without a "no"
let mind = null, toShoot = [], shots = 0;
const wakeMind = () => mind ??= loadFaceMind().catch(problem => note('error', { message: 'photo: ' + problem.message }));
const mirror = $('mirror').getContext('2d');
async function shoot(p, line){
  const s = { step: 'come', since: performance.now(), lookAt: 0, done: 0, own: ++shots };
  ask = { p, shoot: s, tries: 0 };
  if (line) guide.say(line, { heard: p.name });
  paintAsk(); paintShoot(); paintListening();
  s.booth = new Booth({ video, brain, faces: [...p.known.faces, ...p.faces],
    rivals: players.filter(q => q !== p).flatMap(q => q.faces), mind: await wakeMind() });
}
function stepShoot(now){
  const { shoot: s, p } = ask, { booth } = s;
  paintMirror();
  if (s.step === 'come' && now - s.since > 15000) waiting = { does: 'skip', done: (now - s.since - 15000) / 15000 };
  if (s.step === 'come' && now - s.since > 30000){ endShoot('nobody came'); return; }
  if (s.step === 'smile' && !booth.looks.length && now - s.nearAt > 10000) return endShoot('none good enough');     // eyes shut or cut off all along
  if (booth?.looks.length) $('filled').style.setProperty('--done', s.done = Math.min(1, Math.max(s.done, (now - booth.looks[0].at) / PHOTO.most)));
  if (booth?.enough(now)){
    note('photo', { player: p.seat, looks: booth.looks.length });
    return keepPhoto(booth.best()[0]);
  }
  if (!booth || s.busy || brain.busy || now - s.lookAt < PHOTO.every) return;
  s.busy = true; s.lookAt = now;
  booth.look(now).then(seen => {
    s.busy = false;
    if (ask?.shoot !== s) return;
    if (seen !== s.seen) note('photo', { player: p.seat, seen: s.seen = seen });
    if (seen === 'ok' && s.step === 'come'){ s.step = 'smile'; s.nearAt = performance.now(); sound.play('reach', p.seat); paintShoot(); }
    else if (seen === 'far' && s.step === 'come' && now - s.since > 6000) guide.say('photoNear');
  }, problem => { note('error', { message: 'photo: ' + problem.message }); if (ask?.shoot === s) endShoot('error'); });
}
function judgePhoto(what){
  if (['skip', 'stop', 'back', 'no'].includes(what)) endShoot('refused');
}
function keepPhoto(src){
  const { p } = ask;
  p.photo = { src, good: Infinity }; if (!roster.picture(p.known, src)) note('error', { message: 'photo: not saved, storage is full' });
  note('photo', { player: p.seat, kept: true });
  sound.play('ready'); invitedMore = false;
  if (phase === 'RESULT') paintResult(); closeAsk('photoTaken');
}
function endShoot(why){ note('photo', { player: ask.p.seat, ended: why }); closeAsk('photoKept'); }
function paintMirror(){
  const c = mirror.canvas, w = c.width = innerWidth, h = c.height = innerHeight, { videoWidth: vw, videoHeight: vh } = video;
  const big = Math.max(w / vw, h / vh);
  mirror.translate(w / 2, h / 2); mirror.scale(-big, big); mirror.drawImage(video, -vw / 2, -vh / 2);
}
function paintShoot(){
  const s = ask?.shoot; $('shoot').hidden = !s;
  if (!s) return;
  $('shoot').className = SIDE[ask.p.seat]; $('shoot').dataset.step = s.step; paintListening();
  localize($('shootSign'), voice === 'he');
  $('shootTitle').textContent = t(s.step);
  $('shootHow').textContent = t(s.step + 'How');
  if (s.step === 'come') $('filled').style.setProperty('--done', 0);
}

/* ---------------------------- voice commands ---------------------------- */
let listening = 'off';                         // off, loading, on, failed
const goHome = () => { guide.hush(); games = 0; endAsking(); enter('START'); };
let boardFrom = 'START', tab = 'board', page = 0;
const openBoard = () => { if (phase !== 'BOARD') boardFrom = phase; tab = 'board'; page = 0; guide.hush(); enter('BOARD'); };
const openGames = () => { if (phase !== 'BOARD') boardFrom = phase; tab = 'games'; page = 0; guide.hush(); enter('BOARD'); };
const leaveBoard = () => { enter(boardFrom); if (phase === 'RESULT') paintResult(); };   // names or language may have changed
const leaveMatch = () => players.some(p => p.squats) ? finish() : goHome();
const cancelCount = () => played || round > 1 ? pause() : (guide.hush(), backToReady());
const ORDERS = {
  START:  { start: newDuel, board: openBoard, games: openGames },
  SETUP:  { start: startSoon, stop: goHome, back: goHome },
  WHO:    { back: goHome, stop: goHome },
  READY:  { start: () => countIn(performance.now(), secs), stop: goHome, back: goHome, players: changePlayers, stranger: changePlayers, join: changePlayers, colors: () => chooseColor(0) },
  COLORS: { back: () => chooser ? chooseColor(0) : backToReady(), next: () => chooseColor(chooser + 1),
            ...Object.fromEntries(Object.keys(COLORS).map(color => [color, () => pickColor(color)])) },
  COUNT:  { pause: cancelCount, stop: cancelCount, back: cancelCount },
  PLAY:   { pause, stop: pause, back: pause },  // a misheard "stop" must not end the match
  PAUSE:  { resume: goOn, start: goOn, stop: leaveMatch, back: leaveMatch, again: newDuel },
  RESULT: { again: newDuel, start: newDuel, stop: goHome, back: goHome, board: openBoard, games: openGames, rename: askRename,
            players: changePlayers, stranger: changePlayers, join: changePlayers,
            photo: () => { toShoot = eyesReady ? players.filter(p => p.known) : []; if (toShoot.length) wakeMind(); } },
  BOARD:  { back: leaveBoard, stop: leaveBoard, board: openBoard, games: openGames, rename: askRename, next: turnPage },
};
// What the action bar offers now, the main thing first: [does, word, sign].
const WAYS = {
  START:  () => tracker ? [['start', 'doStart', 'go'], ['board', 'doBoard']] : [['board', 'doBoard']],
  SETUP:  () => [['back', 'doBack', 'no']],
  READY:  () => [['start', 'doStart', 'go'], ['players', 'doPlayers'], ['colors', 'doColors', 'hand'], ['back', 'doBack', 'no']],
  WHO:    () => [['back', 'doBack', 'no']],
  COLORS: () => [['next', 'doKeep', 'go'], ['back', 'doBack', 'no']],
  COUNT:  () => [['back', 'doBack', 'no']],
  PLAY:   () => [['pause', 'doPause', 'go']],              // not crossed arms: some squat that way
  PAUSE:  () => [...goingOn ? [] : [['resume', 'doResume', 'go']], ['stop', 'doFinish', 'no']],
  RESULT: () => [['again', 'doAgain', 'go'], ['players', 'doPlayers'], ['board', 'doBoard'], ['back', 'doBack', 'no']],
  BOARD:  () => [tab === 'games' ? ['board', 'doBoard'] : ['games', 'doGames'], ...tab === 'games' && history.list.length > PAGE ? [['next', 'doNext', 'hand']] : [],
    ...tab === 'board' && roster.players.length ? [['rename', 'doRename']] : [], ['back', 'doBack', 'no']],
};
function waysNow(){
  const step = ask?.shoot?.step, option = ask?.step === 'pick' && ask.options[ask.at];
  const list = step ? [['skip', 'doSkip', 'no']]
    : ask?.step === 'check' ? [['yes', 'doYes', 'go'], ['no', 'doNo', 'no']]
    : ask?.step === 'name' ? [['back', 'doBack', 'no']]
    // the main button always says what is lit up now, so no one has to say "yes" to a list of names
    : ask ? [ask.rename ? ['yes', 'doYes', 'go'] : option.does ? [option.does, option.word, 'go'] : ['me', 'doMe', 'go'],
             ...ask.options.length > 1 ? [['next', 'doNext', 'hand']] : [], ['back', 'doBack', 'no']] : WAYS[phase]();
  return list.map(([does, word, sign]) => ({ does, word, sign }));
}
// "Stop" and "back" often do the same: count them as one, under the word on the bar.
function sameHere(){
  const orders = Object.entries(ORDERS[phase]), bar = waysNow().map(w => w.does);
  const same = Object.fromEntries(orders.map(([what, does]) => {
    const twins = orders.filter(([, d]) => d === does).map(([w]) => w);
    return [what, twins.find(w => bar.includes(w)) ?? twins[0]];
  }));
  for (const [said, means] of Object.entries(answers())) same[said] = same[means] ?? means;
  return same;
}
// Voice, signs, buttons and keys all end up here. by: how, for the log, where nothing else notes it.
function act(what, who, by = 'button'){
  guide.enough(); unheard = 0;
  if (by) note('act', { does: what, by, phase });
  const b = document.querySelector(`#ways [data-do=${CSS.escape(what)}]`);
  b?.classList.add('used'); setTimeout(() => b?.classList.remove('used'), 600);
  sound.play('heard');
  if (phase === 'READY' && what === 'colors' && who) return nextColor(who);     // the raised hand says whose
  if (ask) return answer({ command: { what } });
  ORDERS[phase][what]?.();
}

// The language is not one of them: it is changed by hand only. Talk in the room once sounded like "English".
for (const now of ['START', 'SETUP', 'READY', 'RESULT', 'BOARD']){
  for (const n of DUEL.lengths) ORDERS[now][n] = () => { setLength(n); guide.say('length', { secs: n }); };
}
// not during a round: there, every extra phrase makes "pause" harder to hear
for (const now of ['START', 'SETUP', 'READY', 'PAUSE', 'RESULT', 'BOARD'])
  Object.assign(ORDERS[now], { noMusic: () => setMusic('off'), softMusic: () => setMusic('low'), music: () => setMusic('normal') });
// where a question stands, to notice when it moved on while someone was speaking
const SPOKEN = { PLAY: ['pause', 'stop'] };                 // fewer words during a round, and they have to be clearer
// "Yes", "OK" or "right" answers what the game just asked. Unasked it means nothing: people say it to each other all the time.
const ANSWER_MS = 15000;                                     // from the start of the question
function answers(){
  const asked = at => performance.now() - at < ANSWER_MS;
  const main = phase === 'READY' && invited && asked(invitedAt) ? 'start' : phase === 'RESULT' && invitedMore && asked(moreAt) ? 'again' : phase === 'COLORS' ? 'next' : '';
  return sureNow() ? { yes: 'leave', no: 'stay' } : main ? { yes: main } : {};
}
const canLeave = () => !['COUNT', 'PLAY'].includes(phase);
let unheard = 0;                                             // how often in a row nothing was understood
const stand = () => ask?.shoot ? ask.shoot.step + ask.shoot.own : ask ? ask.step + (ask.heard ?? '') : null;
let ears = null, hearing = false;
const speaking = () => hearing || !!ears?.cutter.talking;
// early: what was said up to a short pause. whole: a promise of all of it, or null if they talk on.
// Commands are worked out during the rest of the silence, so most answers come as soon as it is over.
async function hear(early, whole){
  if (listening !== 'on' || hearing) return;
  const from = phase, asking = ask, step = stand(), naming = asking && !asking.shoot && asking.step !== 'check';
  hearing = true;
  const think = pcm => (naming
    ? brain.ask('name', { pcm, own: voice, lang: guide.lang === 'he' ? 'he' : 'en', known: [...new Set([...roster.players, ...asking.options.map(o => o.player).filter(Boolean)].map(p => p.name))], wrong: asking.wrong,
        allowed: ['stop', 'back', 'leave', ...asking.step === 'pick' ? ['next', 'yes', ...asking.rename ? [] : ['me', 'join']] : [], ...asking.rename ? [] : ['guest']] })
    : asking ? brain.ask('command', { pcm, own: voice, allowed: asking.shoot ? ['no', 'skip', 'stop', 'back', 'leave'] : ['yes', 'no', 'stop', 'back', 'leave'] })
    : brain.ask('command', { pcm, allowed: SPOKEN[from] ?? [...Object.keys(ORDERS[from]), ...canLeave() ? ['leave'] : [], ...Object.keys(answers())], strict: from === 'PLAY', same: sameHere(), own: voice, homely: ['yes', 'no'] })).then(reply => ({ ...reply, ms: brain.lastMs }));
  try {
    const guess = naming ? null : think(early).catch(() => null);
    const pcm = await whole;
    if (!pcm) return;
    sayHeard('…');
    let reply = await guess;
    if (!reply?.clear) reply = await think(pcm);
    const what = reply.command?.what;
    // names are private: the log only notes that one was heard
    note('heard', { phase: from, step: asking?.step ?? asking?.shoot?.step, command: what ?? null, ms: reply.ms, asking: !!asking,
      ...(!asking && { best: reply.heard.map(h => [h.text, +h.score.toFixed(1)]) }) });
    if (phase !== from || ask !== asking || stand() !== step) return sayHeard('');   // the game moved on
    unheard = what || reply.name ? 0 : unheard + 1;
    sayHeard(what ? reply.command.text : reply.name ?? '?');
    if (what === 'leave') return leaveAloud();
    if (asking) return answer(reply);
    if (what === 'stay') return dontLeave();
    if (what) act(what, undefined, '');
  } catch (problem){ note('error', { message: 'voice: ' + problem.message }); setListening('failed'); }
  finally { hearing = false; }
}
function setListening(state){ listening = state; paintListening(); }
// Voice can be switched off while the browser still asks for the microphone, or while the speech
// model loads. Every change counts one up, and whatever arrives for an older count is closed again.
let mic = null, change = 0;
const hangUp = stream => stream?.getTracks().forEach(track => track.stop());
async function pickUp(){
  const mine = ++change;
  setListening('loading');
  const { stream, problem } = await openMicrophone();
  if (mine !== change) return hangUp(stream);
  if (problem){ note('mic', { problem: problem.name }); return setListening('off'); }
  mic = stream;
}
// Opening the way from the microphone to the game can block the whole page for seconds. So it happens
// while the screen still says "getting ready", never while someone is standing there. The speech model may come later.
async function plugIn(){
  if (!mic || ears) return;
  const mine = change, began = performance.now(), fresh = new Ears({ onSpeech: hear, deaf: () => guide.aloud, music: () => music.playing });
  try { ears = fresh; await fresh.open(mic); note('mic', { plugged: Math.round(performance.now() - began) }); }
  catch (problem){ if (mine === change){ note('error', { message: 'microphone: ' + problem.message }); closeEars('failed'); } }
}
async function openEars(){
  if (!mic) return;
  const mine = change;
  try {
    wakeModels();
    const [threads] = await Promise.all([brain.ask('loadEars'), plugIn()]);
    if (mine !== change || !ears) return;
    note('mic', { ready: true, threads, ms: brain.lastMs });
    setListening('on');
  } catch (problem){
    if (mine !== change) return;
    note('error', { message: 'microphone: ' + problem.message }); closeEars('failed');
  }
}
function closeEars(state = 'off'){
  change++; ears?.close(); hangUp(mic);
  ears = mic = null; setListening(state);
}

/* ------------------------------- settings ------------------------------- */
let voice = 'off';
function setVoice(choice){
  voice = ['en', 'he'].includes(choice) ? choice : 'off';
  guide.set(sound.on ? voice : 'off'); setting.write('voice', voice);
  if (voice === 'off') closeEars();
  else if ((tracker || opening && !left) && !mic && listening !== 'loading') pickUp().then(openEars);
  if (phase !== 'START') paintLanguage();
  paintVoice(); paintListening(); paintSwatches();
  paintAsk(); paintShoot();
  if (phase === 'RESULT') paintResult(); else paintBoards();
}
function paintVoice(){
  for (const b of all('[data-voice]')){
    const missing = b.dataset.voice !== 'off' && !guide.has(b.dataset.voice);
    b.setAttribute('aria-pressed', String(b.dataset.voice === voice));
    b.classList.toggle('silent', missing);
    b.title = missing ? t('silent') : '';
  }
}
function setLength(n){
  secs = DUEL.lengths.includes(n) ? n : DUEL.defaultLength; setting.write('len', secs);
  for (const b of all('[data-len]')) b.setAttribute('aria-pressed', String(Number(b.dataset.len) === secs));
  paintBoards();
}
function setSound(on){
  sound.on = on; setting.write('sound', on ? '1' : '0');
  $('soundOn').setAttribute('aria-pressed', String(on));
  setVoice(voice); if (on && tracker) sound.wake().then(() => sound.play('heard'));
}
// Its own setting, apart from the sounds: off, low or normal. Outside a round, one bar shows how loud that is.
let musicShown = 0;
const musicNow = () => t('music') + ': ' + t('music' + music.level[0].toUpperCase() + music.level.slice(1)).toLowerCase();
const tellMusic = () => music.follow({ phase, at: played, of: roundSecs, talking: guide.aloud });
function setMusic(level, chosen = true){
  music.set(level);
  for (const b of all('[data-music]')) b.setAttribute('aria-pressed', String(b.dataset.music === music.level));
  $('musicOn').setAttribute('aria-pressed', String(music.level !== 'off')); $('musicOn').textContent = musicNow();
  if (!chosen) return;
  setting.write('music', music.level); musicShown = performance.now() + 2500;
  if (!['WHO', 'COUNT', 'PLAY'].includes(phase)) sound.wake().then(() => music.taste());
}
const nextMusic = () => setMusic(LEVELS[(LEVELS.indexOf(music.level) + 1) % LEVELS.length]);
function setSkeleton(on){ skeleton = on; $('bodyLines').setAttribute('aria-pressed', String(on)); }

/* --------------------------------- screen --------------------------------- */
const shown = {}, still = matchMedia('(prefers-reduced-motion: reduce)');
function show(id, text){ if (shown[id] !== text) $(id).textContent = shown[id] = text; }
function localize(el, he){
  el.lang = he ? 'he' : 'en';
  el.dir = he ? 'rtl' : 'ltr';
  return el;
}
function named(tag, cls, text){
  const el = localize(make(tag, cls), /[א-ת]/.test(text));
  el.textContent = text;
  return el;
}
function badge(el, p){                                      // name, and the face once recognised
  const src = p.known?.photo ?? '', key = displayName(p) + src.length;
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.replaceChildren();
  if (src) el.append(Object.assign(new Image(), { src, alt: '', className: 'face' }));
  el.append(named('span', '', displayName(p)));
}
const make = (tag, className, ...inside) => { const el = document.createElement(tag); el.className = className; el.append(...inside); return el; };

function paintPlay(now){
  let order = '', more = '';
  const both = players.every(p => p.inPlace());
  if (phase === 'SETUP' && both && !players.some(p => p.measuring.low)){ order = t('hold'); more = t('arms'); }
  else if (phase === 'READY' && both) order = t(listening === 'loading' ? 'wait' : 'ready');
  else if (phase === 'COUNT' && now<countAt) order = t(round>1 ? 'extra' : 'prep');
  else if (phase === 'PAUSE') order = t(goingOn ? 'places' : 'paused');
  if (order && now < musicShown) more = musicNow();
  show('order', order); show('orderMore', more);
  players.forEach((p,i) => {
    paintFace(p);
    const n = i+1, score = 'count'+n;
    if (phase === 'PLAY' && p.squats && shown[score] !== String(p.squats) && !still.matches)
      $(score).animate([{ transform:'scaleY(.7)' }, { transform:'none' }], 180);
    show(score,String(p.squats));
    const action = instruction(p);
    let place = '';
    if (phase === 'SETUP'){
      place = p.standing ? '✓' : !p.inPlace() ? t(p.sight.here ? 'stepBack' : p.body ? 'lost' : 'here') : p.measuring.low ? t(p.measuring.low === 'sitting' ? 'standUp' : 'tall') : both ? '' : t('hold');
    } else if (phase === 'PAUSE' || phase === 'COLORS'){
      if (goingOn) place = p.inPlace() ? '✓' : t(p.sight.here ? 'stepBack' : 'lost');
    } else if (!['up','lower','deep'].includes(action)) place = t(action === 'back' ? 'stepBack' : action);
    show('place'+n,place); $('setup'+n).classList.toggle('ok',place === '✓');
    const cue = phase === 'PLAY' && !place && p.cue?.until>now ? p.cue : null;
    show('cue'+n,!cue ? '' : cue.why ? '× '+t('not'+cue.why[0].toUpperCase()+cue.why.slice(1)) : '\u200e+1' + (cue.deep ? ' · '+t('notDeep') : ''));            // the mark keeps the plus in front in Hebrew
    $('cue'+n).classList.toggle('miss',!!cue?.why);
  });
  const left = Math.max(0,Math.ceil(roundSecs-played)), late = phase === 'PLAY' && left<=10;
  show('timeLeft', Math.floor(left/60)+':'+String(left%60).padStart(2,'0'));
  $('arena').classList.toggle('urgent',late); $('arena').classList.toggle('final',late && left<=5);
  if (late) $('timeBar').style.transform = 'scaleX('+left/10+')';
  show('speed', `${Math.round(fps)} FPS`);
}

// Who the camera sees: still looking, someone it knows, or a new face that may sign up.
function paintFace(p){
  const el = $('face' + (p.seat + 1)), looks = Math.min(1, p.faces.length / LOOKS_NEEDED);
  const is = noEyes && !p.settled || !p.sight.here || !['SETUP', 'WHO', 'READY'].includes(phase) ? '' : roster.has(p.known) ? 'known' : p.known || p.guest ? 'new' : 'looking';
  const best = p.known?.best[secs], src = p.known?.photo || p.photo?.src || '';
  const key = [is, looks, displayName(p), best, src.length, voice, ask?.p === p, p.guest].join();
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.dataset.is = is; el.hidden = !is; paintWays();
  el.classList.toggle('asked', ask?.p === p); el.style.setProperty('--done', looks);
  const name = named('b', '', displayName(p)), about = localize(make('span', ''), voice === 'he');
  about.textContent = is === 'looking' ? t('looking') : is === 'new' ? p.guest ? '' : t('newHere') : best ? `${t('top')} ${best}` : '';
  el.replaceChildren(src && is !== 'looking' ? Object.assign(new Image(), { src, alt: '', className: 'face' }) : make('i', 'face'), name, about);
}

function paintResult(){
  const [a, b] = players, champ = a.squats === b.squats ? null : a.squats > b.squats ? a : b;
  const title = $('verdictLine'); title.replaceChildren();
  title.className = champ ? SIDE[champ.seat] : '';
  const podium = make('span', 'podium');
  const photo = champ?.photo?.src || champ?.known?.photo;
  if (photo) podium.append(Object.assign(new Image(), { src: photo, alt: '' }));
  const winner = named('em', '', champ ? displayName(champ) : t('draw'));
  if (champ && champ.name.length > 8) winner.className = 'long';
  title.append(podium, make('span', 'winner', make('small', '', champ ? t('winner') : document.title), winner),
    make('strong', '', champ ? `${champ.squats}–${players[1 - champ.seat].squats}` : `${a.squats}–${b.squats}`));
  $('scores').replaceChildren(...players.map(p => {
    const name = make('span', 'identity'); badge(name, p);
    const row = make('div', `summary ${SIDE[p.seat]}`, name, make('span', 'total', String(p.squats)));
    if (p.record) row.append(make('small', 'best', t('best')));
    if (p.known){
      const b = localize(make('button', 'reshoot', t('doRename')), voice === 'he'); b.type = 'button';
      b.onclick = () => { if (!ask) name.replaceWith(renameHere(p.known)); }; row.append(b);
    }
    if (p.known && eyesReady){
      const b = localize(make('button', 'reshoot', t('doPhoto')), voice === 'he'); b.type = 'button';
      b.onclick = () => { if (!ask) toShoot = [p]; }; row.append(b);
    }
    return row;
  }));
  const rows = MISSES.filter(k => a.misses[k] || b.misses[k]);
  $('missTable').hidden = !rows.length;
  [a,b].forEach((p,i) => localize($('missOf' + (i+1)), /[א-ת]/.test(displayName(p))).textContent = displayName(p));
  $('missRows').replaceChildren(...rows.map(k => make('tr', '', make('td', '', t(k)),
    make('td', 'v1', String(a.misses[k])), make('td', 'v2', String(b.misses[k])))));
  paintBoards();
}
function paintBoards(){
  $('boardTitle').textContent = t(tab); $('leaders').hidden = tab !== 'board'; $('games').hidden = tab !== 'games'; $('page-board').querySelector('fieldset').hidden = tab !== 'board'; paintGames();
  for (const board of all('.board:not(#games)')){
    const list = roster.board(secs);
    board.querySelector('.empty').hidden = !!list.length;
    board.querySelector('.len').textContent = t('in')+(voice === 'he' ? '' : ' ')+secs+t('seconds');
    board.querySelector('ol').replaceChildren(...list.slice(0, board.classList.contains('big') ? 8 : 5).map((p, i) => {
      const face = p.photo ? Object.assign(new Image(), { src: p.photo, alt: '', className: 'face' }) : make('i', 'face');
      const forget = make('button', 'forget', '✕'); forget.type = 'button'; forget.ariaLabel = t('del')+' '+p.name;
      forget.onclick = () => {
        if (!forget.classList.contains('sure')){ forget.classList.add('sure'); forget.textContent = t('sure'); setTimeout(paintBoards, 4000); return; }
        refusals.add(p.faces); roster.remove(p.id);
        for (const q of players) if (q.known === p){ refuse(q, p.faces); q.known = null; q.guest = q.chosen = true; q.record = false; } callThem();
        phase === 'RESULT' ? paintResult() : paintBoards();
      };
      const who = named('button', 'who', p.name); who.type = 'button'; who.title = t('doRename');
      who.onclick = () => who.replaceWith(renameHere(p));
      return make('li', '', make('b', '', String(i + 1)), face, who,
        make('span', 'wins', `${p.wins} ${t(p.wins === 1 ? 'win' : 'wins')}`), make('span', 'best', String(p.best[secs] ?? '–')), forget);
    }));
  }
}
// A name in the leaderboard turns into a field when clicked. Enter keeps it, Esc does not.
function renameHere(p){
  const input = Object.assign(document.createElement('input'), { value: p.name, maxLength: 16, dir: 'auto', ariaLabel: t('doRename'), className: 'who' });
  let over = false;
  const end = keep => { if (over) return; over = true;
    if (keep){ roster.rename(p, input.value); callThem(); note('renamed'); }
    phase === 'RESULT' ? paintResult() : paintBoards(); };
  input.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
  input.onblur = () => end(true);
  setTimeout(() => { input.focus(); input.select(); });
  return input;
}

/* ------------------------------ last games ------------------------------ */
const PAGE = 8;
function turnPage(){ if (tab !== 'games') return; page = (page + 1) * PAGE < history.list.length ? page + 1 : 0; paintGames(); }
function paintGames(){
  if (phase !== 'BOARD' || tab !== 'games') return;
  const he = voice === 'he', list = localize($('games'), he), when = new Intl.DateTimeFormat(he ? 'he' : 'en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  list.querySelector('.empty').textContent = history.list.length ? '' : t('noGames');
  list.querySelector('ol').replaceChildren(...history.list.slice(page * PAGE, (page + 1) * PAGE).map(g => {
    const who = seat => {                                    // who played can still be set here
      const pick = make('select', 'who ' + (g.squats[seat] > g.squats[1 - seat] ? 'won' : '')), now = history.player(g, seat);
      pick.ariaLabel = t(g.colors[seat]);
      pick.append(new Option(t(g.colors[seat]), ''), ...roster.players.map(p => new Option(p.name, p.id, false, p === now)));
      pick.onchange = () => {
        const both = [0, 1].map(s => history.player(g, s)), to = roster.players.find(p => p.id === pick.value) ?? null;
        if (to && both[1 - seat] === to) both[1 - seat] = both[seat];
        both[seat] = to;
        // the game just played: its result page follows
        if (g === game){ players.forEach((p, i) => { wear(p, both[i]); p.chosen = true; }); creditGame(); } else history.assign(g, both);
        paintBoards();
      };
      // Let long names wrap while the native select handles every interaction.
      const label = named('span', '', now?.name ?? t(g.colors[seat]));
      label.setAttribute('aria-hidden', 'true');
      return make('label', 'contestant', label, pick);
    };
    const save = localize(make('button', 'forget', t('save')), he); save.type = 'button';
    save.onclick = async () => { const text = await logs.read(g.id).catch(() => null); if (text) saveFile(text, new Date(g.at)); else save.textContent = t('noLog'); };
    const score = make('b', 'score', (he ? [...g.squats].reverse() : g.squats).join('–')); score.dir = 'ltr';   // each number next to its player
    return make('li', '', make('time', 'len', when.format(g.at)), who(0), score, who(1), make('span', 'len', g.secs + t('seconds')), save);
  }));
}

// The panel for every question: who plays, whose name, which name, is that right.
function paintAsk(){
  const el = $('choose'), he = voice === 'he'; el.hidden = !ask || !!ask.shoot; paintWays();
  if (el.hidden) return;
  const { p, step, who, heard, options, at } = ask;
  localize(el, he); el.className = p ? SIDE[p.seat] : ''; el.dataset.step = step;
  const color = p && (he ? t(p.color) : t(p.color).toLowerCase()), name = text => '\u2068' + text + '\u2069';
  $('chooseTitle').textContent = step === 'check' ? name(heard) + '?' : step === 'name' ? who ? t('instead').replace('*', name(who.name)) : t('whatName')
    : p ? t('who').replace('*', color) : t('whose');
  $('chooseHow').textContent = step === 'check' ? t('yes') : listening !== 'on' ? '' : step === 'name' ? t('sayName') : t(!p ? 'sayWhose' : options.length > 2 ? 'sayOrPick' : 'sayNew');
  const typed = $('typed'); typed.hidden = step !== 'name';
  if (step === 'name' && typed.dataset.for !== step){ typed.name.value = ''; if (listening !== 'on') setTimeout(() => typed.name.focus()); }
  typed.dataset.for = step; typed.name.placeholder = typed.name.ariaLabel = t('name'); typed.querySelector('button').textContent = t('keep');
  const saved = options.filter(o => o.player), many = p ? OTHERS : OTHERS + 1, from = Math.floor(Math.max(0, saved.indexOf(options[at])) / many) * many;
  const card = o => {
    const i = options.indexOf(o), src = o.player ? o.player.photo : o === NEW ? p.photo?.src : '';
    const b = make('button', 'pick' + (o.does ? ' ' + o.does : ''), src ? Object.assign(new Image(), { src, alt: '', className: 'face' }) : make('i', 'face', o === NEW ? '+' : ''),
      o.player ? named('span', '', o.player.name) : localize(make('span', '', said(t(o.word))), he));
    b.type = 'button'; b.dataset.pick = o.does ?? 'saved'; b.setAttribute('aria-pressed', String(i === at));
    if (i === at && tracker) b.insertAdjacentHTML('beforeend', '<svg class="sign" aria-hidden="true"><use href="#sign-go"/></svg>');
    b.onclick = () => { ask.at = i; take(o); };
    return b;
  };
  const shown = saved.slice(from, from + many), cards = step === 'pick' ? options.filter(o => o === NEW || shown.includes(o)).map(card) : [];
  if (step === 'pick' && saved.length > many){
    const more = make('button', 'pick more', make('span', '', `${from / many + 1}/${Math.ceil(saved.length / many)}`)); more.type = 'button'; more.ariaLabel = t('doNext');
    more.onclick = () => moveTo(options.indexOf(saved[from + many < saved.length ? from + many : 0])); cards.push(more);
  }
  $('saved').replaceChildren(...cards); $('others').replaceChildren(...step === 'pick' ? options.filter(o => o === GUEST).map(card) : []);
}
$('typed').onsubmit = e => { e.preventDefault(); const name = e.target.name.value.trim(); if (name && ask?.step === 'name') acceptName(name); };
let heardTimer, feedback = '';
function paintListening(){
  const mic = $('mic'); if (!mic) return;
  localize(mic,voice === 'he');
  paintWays();
  mic.dataset.state = listening;
  if (phase === 'START') paintLanguage();
  const reply = listening === 'on' ? feedback : '';
  mic.classList.toggle('got', !!reply && reply !== '…' && reply !== '?');
  mic.classList.toggle('retry', reply === '?');
  mic.classList.toggle('busy', reply === '…');
  $('micText').textContent = reply === '?' ? t(unheard > 1 && waysNow()[0]?.sign === 'go' ? 'orArms' : 'retry') : reply === '…' ? t('busy') : reply ? '✓' : listening !== 'on' ? t(listening) : '';
  mic.hidden = voice === 'off' || !tracker && listening === 'off';
}
let waysShown = '';
const said = word => listening !== 'on' ? word : voice === 'he' ? `״${word}״` : `“${word}”`;       // quotes: you can say this
function paintWays(){
  const bar = $('ways'), he = voice === 'he', list = waysNow();
  const page = ask?.shoot ? $('shoot') : ask ? $('choose') : $('page-' + phase.toLowerCase()) ?? $('dock');
  const hosts = page.querySelectorAll('.ways-host'), host = hosts[hosts.length - 1];
  if (bar.parentNode !== host) host.append(bar);
  document.body.classList.toggle('waiting', phase === 'PAUSE' && goingOn);
  const key = JSON.stringify([list, voice, listening === 'on', !!tracker, phase]);
  if (key === waysShown) return;
  waysShown = key;
  localize(bar, he);
  bar.replaceChildren(...list.map(({ does, word, sign }, i) => {
    const b = make('button', i || !tracker && phase === 'START' ? 'way' : 'way main', make('span', '', said(t(word))));
    if (sign && tracker) b.insertAdjacentHTML('afterbegin', `<svg class="sign" aria-hidden="true"><use href="#sign-${sign}"/></svg>`);
    b.type = 'button'; b.dataset.do = does; b.onclick = () => act(does);
    return b;
  }), $('mic'));
}
function sayHeard(text){
  feedback = text;
  paintListening();
  clearTimeout(heardTimer);
  heardTimer = setTimeout(() => { feedback = ''; paintListening(); }, text === '…' ? 6000 : text === '?' && unheard > 1 ? 5000 : 1600);
}
function paintLevel(){
  const level = ears?.level ?? 0, now = performance.now();
  $('mic').style.setProperty('--level', Math.min(1, level * 12).toFixed(2));
  loudest = Math.max(loudest, level);
  if (listening === 'on' && now - loudAt > 20000){ note('mic', { loudest: +loudest.toFixed(3) }); loudest = 0; loudAt = now; }     // shows later whether it heard anything at all
}
let loudest = 0, loudAt = 0;

/* ---------------------------------- log ----------------------------------
   Always recording, never sent. L or "Save log" saves it; see CONTRIBUTING.md.*/
let olderLog = setting.read('log');
addEventListener('error', e => note('error', { message: e.message, at: `${e.filename}:${e.lineno}` }));
addEventListener('unhandledrejection', e => note('error', { message: String(e.reason?.stack ?? e.reason) }));
function keepLog(){ if (log.frames.length) setting.write('log', log.toJSON()); }
addEventListener('pagehide', keepLog);
function saveLog(){ saveFile(log.frames.length || !olderLog ? log.toJSON() : olderLog, new Date()); }
function saveFile(text, at){
  const file = new Blob([text], { type: 'application/json' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file),
    download: `squat-duel-log-${at.toISOString().slice(0, 19).replace(/\D/g, '-')}.json` });
  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

/* --------------------------------- start --------------------------------- */
// The models load as soon as the page is up, so they are ready when someone clicks.
let tracking = null, opening = false, left = false, ticking = false;
function wakeModels(){
  tracking ??= loadTracker();
  tracking.catch(() => { tracking = null; });                // the click tries again and tells the player
  if (brain) return;
  brain = new Brain();
  brain.ask('loadEyes').then(() => { eyesReady = true; }, problem => { noEyes = true; note('error', { message: 'faces: ' + problem.message }); });
  if (voice !== 'off') brain.ask('loadEars').catch(() => {});       // asked again, and reported, by openEars
}
async function open(){
  if (tracker) return newDuel();
  if (opening) return;
  Ears.prepare().catch(() => {});                           // before the microphone is on, see plugIn
  const button = $('turnOn'), say = key => { loadingKey = key; paintLanguage(); };
  button.disabled = opening = true; left = false; problemKey = '';
  const stay = () => { if (left) throw new Error('left while starting'); };   // whatever was turned on meanwhile goes off below
  sound.wake();                                             // needs this click
  try {
    say('waiting');
    const camera = await openCamera(video); stay();
    if (voice !== 'off' && !mic) await pickUp();
    stay();
    say('starting');
    wakeModels();
    await plugIn(); stay();
    const loaded = await tracking; stay();
    tracker = loaded.tracker;
    log.info = { version: VERSION, browser: navigator.userAgent, camera: `${video.videoWidth}x${video.videoHeight}`, cameraFps: camera.frameRate,
      window: `${innerWidth}x${innerHeight}`, ...loaded.about };
    openEars();
    video.srcObject?.getVideoTracks()[0]?.addEventListener('ended', cameraLost);
    newDuel();
    if (!ticking){ ticking = true; awaitPicture(); requestAnimationFrame(now => { lastFrame = now; tick(now); }); }
  } catch (problem){
    hangUp(video.srcObject); tracker = null; video.srcObject = null; closeEars();
    if (!left) console.error(problem);
    note('error', { message: `start: ${problem.name} ${problem.message}` });
    problemKey = left ? '' : ({ NotAllowedError:'blocked', NotFoundError:'missing', OverconstrainedError:'missing',
      NotReadableError:'used' })[problem.name] ?? 'error';
  }
  button.disabled = opening = false; say('');
}
// Unplugged, or taken away in the browser's settings: back to the first screen, where it can be turned on again.
function cameraLost(){ note('error', { message: 'camera: gone' }); cameraOff('missing'); }
function cameraOff(problem = ''){
  hangUp(video.srcObject); closeEars();
  tracker = null; video.srcObject = null; problemKey = problem;
  goHome(); paintLanguage(); paintListening();
}
// The X on every screen: camera and microphone off, back to the first screen. From there it closes the tab.
// In the middle of a match it asks once more, because that match is not kept.
let sureUntil = -Infinity;
const sureNow = () => performance.now() < sureUntil;
function dontLeave(){ sureUntil = -Infinity; paintLeave(); }
function askLeave(ms){ sureUntil = performance.now() + ms; if (phase === 'PLAY') pause(); paintLeave(); setTimeout(paintLeave, ms + 100); }
// Said out loud it always asks first: with the microphone off, no one can say "start" again.
function leaveAloud(){ sound.play('heard'); if (sureNow()) leave(); else askLeave(8000); }
function leave(){
  if (['COUNT', 'PLAY', 'PAUSE'].includes(phase) && players.some(p => p.squats) && !sureNow()) return askLeave(4000);
  sureUntil = -Infinity;
  if (tracker || opening || video.srcObject || mic){
    left = true; note('left', { phase }); cameraOff(); paintLeave(); return;
  }
  window.close();                                            // browsers may refuse this, then say so
  setTimeout(() => { problemKey = 'closeTab'; paintLanguage(); }, 300);
}
function paintLeave(){
  const sure = sureNow(), b = $('leave');
  localize(b, voice === 'he'); b.classList.toggle('sure', sure); b.title = t('leave');
  $('leaveText').textContent = t(sure ? 'sureLeave' : 'leave');
}

$('turnOn').onclick = open; $('leave').onclick = leave;
$('saveLog').onclick = saveLog;
$('bodyLines').onclick = () => setSkeleton(!skeleton);
$('soundOn').onclick = () => setSound(!sound.on);
$('musicOn').onclick = nextMusic;
for (const b of all('[data-music]')) b.onclick = () => setMusic(b.dataset.music);
for (const b of all('[data-len]')) b.onclick = () => setLength(Number(b.dataset.len));
for (const b of all('[data-voice]')) b.onclick = () => { setVoice(b.dataset.voice); guide.say('language'); };

// arrows move through a choice, the way the page reads
function step(by){
  if (voice === 'he') by = -by;
  if (ask?.step === 'pick') moveTo((ask.at + by + ask.options.length) % ask.options.length);
}
const KEYS = {
  q: leave, s: () => setSkeleton(!skeleton), m: () => setSound(!sound.on), u: nextMusic, l: saveLog, c: newDuel,
  p: () => act(phase === 'PAUSE' ? 'resume' : 'pause', undefined, 'key'),
  e: () => { if (phase === 'PLAY' || phase === 'PAUSE') finish(); },
  escape: () => act('back', undefined, 'key'), b: () => act('back', undefined, 'key'), t: () => { if (!ask) ORDERS[phase].board?.(); },
  j: () => { if (!ask) ORDERS[phase].players?.(); }, g: () => { if (!ask) ORDERS[phase].games?.(); },
  y: () => { if (ask) act('yes', undefined, 'key'); }, n: () => { if (ask) act('no', undefined, 'key'); },
  arrowright: () => step(1), arrowleft: () => step(-1), arrowdown: () => step(1), arrowup: () => step(-1), enter: () => { if (ask) KEYS[' '](); },
  ' ': () => { const main = waysNow()[0]; if (main?.sign === 'go') act(main.does, undefined, 'key'); },
};
addEventListener('keydown', e => {
  if (second || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input,select')) return;
  if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button')) return;
  KEYS[e.key.toLowerCase()]?.();
});
let controls;
function revealControls(){
  $('arena').classList.add('controls'); clearTimeout(controls);
  controls = setTimeout(() => $('arena').classList.remove('controls'), 2400);
}
addEventListener('pointermove', revealControls);
addEventListener('keydown', revealControls);
addEventListener('visibilitychange', () => { if (document.hidden && (phase === 'PLAY' || phase === 'COUNT')){ enter('PAUSE'); guide.hush(); } });

// Two open tabs would overwrite each other's players. The second one waits, and starts fresh when the first closes.
let second = false, first = !navigator.locks;
navigator.locks?.request('squat-duel', () => {
  if (second) return location.reload();
  first = true; return new Promise(() => {});                 // held until this page closes
});
setTimeout(() => {
  if (first) return;
  second = true; problemKey = 'twice'; closeEars(); paintLanguage();
  for (const b of all('button')) b.disabled = true;
}, 700);

if (location.protocol === 'file:'){
  problemKey = 'file'; $('turnOn').disabled = true;
}
sound.on = setting.read('sound') !== '0'; $('soundOn').setAttribute('aria-pressed', String(sound.on));
setLength(Number(setting.read('len')));
setMusic(setting.read('music') ?? 'normal', false);
setVoice(setting.read('voice') ?? (/^(he|iw)/.test(navigator.language) ? 'he' : 'en'));
globalThis.speechSynthesis?.addEventListener?.('voiceschanged', paintVoice);     // the list arrives late
clips.load('en').then(paintVoice);
document.body.dataset.phase = phase; paintColors();
// See sw.js. The page has to load once more before the headers count, so do it before anyone starts.
const firstLoad = () => { try { const seen = sessionStorage.getItem('sd_cores'); sessionStorage.setItem('sd_cores', '1'); return !seen; } catch { return false; } };
if (!crossOriginIsolated && isSecureContext && navigator.serviceWorker && firstLoad()){
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { if (!tracker) location.reload(); }, () => {});
} else if (location.protocol !== 'file:') requestIdleCallback(wakeModels, { timeout: 500 });

// for looking inside from the browser console
window.__SD = { players, log, saveLog, roster, guide, history, logs, music,
  state: () => ({ phase, round, left: roundSecs - played, listening, ask: ask && { seat: ask.p?.seat, step: ask.step, at: ask.at, options: ask.options?.map(o => o.player?.name ?? o.does), heard: ask.heard, photo: ask.shoot?.step, looks: ask.shoot?.booth?.looks.length },
    goingOn, chooser, ways: waysNow().map(w => w.does), players: players.map(p => ({ name: p.name, color: p.color, sign: p.hold.sign, spot: p.spot?.state, reps: p.squats, no: { ...p.misses }, depth: p.depth, seen: p.seen,
      known: !!p.known, guest: p.guest, calibrated: !!p.standing, warn: p.warn, judge: p.judge.phase, faces: p.faces.length })) }) };
