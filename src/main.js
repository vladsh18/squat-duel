// Squat Duel: two players, one camera, most correct squats wins.
// This file runs the match. The parts it uses each have their own file.
import { openCamera, openMicrophone, loadTracker, loadFaceMind } from './camera.js';
import { readBody, onePerPerson, Seats, POINT } from './people.js';
import { RULES, SquatJudge, calibrate, measure } from './squat-judge.js';
import { FootSpot } from './foot-spot.js';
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
import { PHOTO } from './photo.js';
import { Roster, likeness, SAME } from './roster.js';
import { DebugLog } from './debug-log.js';
import { Games, Logs } from './games.js';
import { store } from './store.js';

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
const FORGIVE_MS = 400;                      // short tracking gaps are ignored
const HOLD_MS = 3000, HOLD_LOOKS = 15;       // standing still while the body is measured
const LOOK_EVERY = 300, LOOKS_NEEDED = 4, LOOKS_KEPT = 6;      // ms between looks at a face, and looks before deciding who it is

/* ------------------------------- players ------------------------------- */
class Player {
  constructor(seat, color){ this.seat = seat; this.color = color; this.hold = new Hold(); this.judge = new SquatJudge(); this.known = null; this.enter(); }
  enter(){                                    // a new duel
    this.squats = 0; this.mainSquats = 0; this.behind = 0; this.misses = Object.fromEntries(MISSES.map(k => [k, 0]));
    this.standing = this.spot = null;         // learned while they stand still
    this.body = this.points = this.world = null;
    this.seen = false; this.gone = 99; this.wholeAt = -Infinity;
    this.warn = ''; this.cue = null; this.advice = ''; this.adviceAt = 0; this.deepAt = -Infinity; this.record = false;
    this.settle(); this.meet();
  }
  settle(){ this.judge.reset(); this.depth = 0; this.reached = false; }
  // known: the saved player. guest: chose to play without a name. chosen: by hand, so the camera does
  // not overrule it. kept: from the game before, until the camera has looked.
  meet(){ this.known = null; this.guest = this.chosen = this.kept = false; this.faces = []; this.denied = []; this.odd = 0; this.photo = null; this.faceAt = 0; }
  get settled(){ return !!this.known || this.guest; }
  get look(){ return PALETTE[this.color]; }
  get name(){ return displayName(this); }
  get visible(){ return !!this.body && this.gone < 12; }
  inPlace(now){ return now - this.wholeAt < FORGIVE_MS; }
}
const chosen = (setting.read('colors') ?? '').split(',').filter(c => PALETTE[c]);
const players = (new Set(chosen).size === 2 ? chosen : ['blue', 'yellow']).map((color, seat) => new Player(seat, color));
const seats = new Seats(), roster = new Roster(), log = new DebugLog(), logs = new Logs(), history = new Games(roster, { logs });
const video = $('camera'), stage = new Stage($('overlay'), video), sound = new Sound(), music = new Music(() => sound.audio);
const note = (type, data) => log.event(performance.now(), type, data);
const clips = new Clips();                      // English is recorded. Hebrew is spoken by the computer's own voice
const guide = new Guide({ recorded: clips, speaking: () => hearing || !!ears?.cutter.word, onSay: key => note('say', { key, lang: guide.lang }) });

/* -------------------------------- match -------------------------------- */
// START -> SETUP (measured while standing) -> WHO (until both players are known) -> READY (waits for "start")
// -> COUNT -> PLAY -> RESULT. WHO and COLORS are also side steps from READY, PAUSE from COUNT and PLAY, BOARD from START and RESULT.
// Every phase has a way back: see ORDERS and WAYS.
let phase = 'START';
let secs = 60, matchSecs = secs, round = 1, played = 0, roundSecs = secs, roundStartSquats = 0;
let games = 0;                                 // played by the same people, one after another
let holdSince = 0, holdWorlds, holdFeet, crouched = [false, false];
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
  const same = games ? players.map(({ known, guest }) => ({ known, guest, kept: true })) : [];
  players.forEach((p, i) => Object.assign((p.enter(), p), same[i]));
  guide.names = players.map(p => p.known?.name ?? null);
  round = 1; played = 0; crouched = [false, false]; coach = new Coach(); invited = greeted = false;
  gameFrom = performance.now(); measureAgain(gameFrom); enter('SETUP');
}
function measureAgain(now){ holdSince = now; holdWorlds = [[], []]; holdFeet = [[], []]; }

function stepSetup(now){
  const both = players.every(p => p.inPlace(now));
  if (!both) measureAgain(now);
  const left = Math.ceil((HOLD_MS - (now - holdSince)) / 1000);
  if (both && left !== beat && left > 0) sound.play('tick');
  beat = both ? left : -1;
  coachSetup(now);
  if (left > 0 || holdWorlds.some(w => w.length < HOLD_LOOKS)) return;

  const learned = holdWorlds.map(worlds => calibrate(worlds));
  crouched = learned.map(l => !l);
  if (crouched.includes(true)){ note('calib-retry', { standing: learned.map(Boolean) }); measureAgain(now); return; }
  note('calibrated', { refs: learned, fps: Math.round(fps) });
  players.forEach((p, i) => { p.standing = learned[i]; p.spot = new FootSpot(holdFeet[i]); });
  if (players.every(p => p.settled)) proceed(now); else { whoSince = now; enter('WHO'); }
}
// With voice commands the players say when. Without them the round starts by itself.
function proceed(now){
  if (listening === 'on' || listening === 'loading'){ sound.play('ready'); enter('READY'); }
  else countIn(now, secs);
}
// What to say, and mostly what not to: see coach.js.
let coach = new Coach();
function coachSetup(now){
  coach.look(now, players.map(p => p.inPlace(now) ? 'ok' : p.seen ? 'cut' : 'gone'),
    crouched.includes(true) ? crouched.indexOf(true) : null, (key, who) => guide.say(key, { who }));
}

let invited = false, invitedAt = 0, greeted = false, reminders = 0;
function stepReady(now){
  if (listening !== 'on' && listening !== 'loading') return countIn(now, secs);
  const lost = players.find(p => now - p.wholeAt > 1500 || p.spot.state === 'out');
  if (lost){                                               // not set any more, so no offer to start
    note('unready', { player: lost.seat });
    players.forEach(p => { p.standing = p.spot = null; }); invited = false;
    measureAgain(now); return enter('SETUP');
  }
  if (listening !== 'on') return;
  if (players.some(p => !p.settled)){ whoSince = now; return enter('WHO'); }      // someone else stepped in
  if (!guide.quietFor(2000) || speaking()) return;         // people often answer the last line right away
  if (!invited){
    // the whole invitation once per game. After stepping out and back, a short one will do
    invited = guide.say(greeted ? 'sayStart' : 'ready', { game: games + 1, friends: players.every(p => p.known) }) || guide.lang === 'off';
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
  if (beat < 0 && guide.talking && now < countBy) countAt = Math.max(countAt, now + 700);     // first let it finish, and a breath
  if (now < countAt) return;
  guide.due = now;                                         // from here on, only the numbers
  const n = countLeft(now);
  if (n > 0){ if (n !== beat){ beat = n; sound.play('tick'); guide.say('count', { n }); } return; }
  if (!played) roundStartSquats = players[0].squats + players[1].squats;
  players.forEach(p => p.settle());
  enter('PLAY'); sound.play('start'); guide.say('go');
}

const apart = () => Math.abs(players[0].squats - players[1].squats);
function stepRound(now, passed){
  if (stopForAway(now)) return;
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
function goOn(){ goingOn = true; measureAgain(performance.now()); paintListening(); }
function stepPause(now){
  if (!goingOn) return;
  if (!players.every(p => p.inPlace(now))){ measureAgain(now); if (guide.quietFor(2500)) guide.say('places'); return; }
  if (now - holdSince < BACK_MS || holdFeet.some(f => f.length < 5)) return;
  players.forEach((p, i) => { p.spot = new FootSpot(holdFeet[i]); p.warn = ''; });
  countIn(now, roundSecs);
}
// The clock does not run against someone the camera cannot see.
function stopForAway(now){
  const away = players.find(p => now - Math.max(p.wholeAt, enteredAt) > AWAY_MS || p.spot.state === 'out' && now - p.outAt > AWAY_MS);
  if (!away) return false;
  const seen = now - away.wholeAt <= AWAY_MS;
  note('away', { player: away.seat, seen });
  const told = away.lostAt > now - 5000;                    // just heard "I can't see you"
  enter('PAUSE'); guide.say(seen ? 'strayed' : 'away', { who: away.seat, told }); goOn();
  return true;
}

function finish(){
  if (round === 1) players.forEach(p => { p.mainSquats = p.squats; });
  const [a, b] = players.map(p => p.squats);
  sound.play('over');
  if (a === b) guide.say('draw', { a }); else guide.say('win', { who: a > b ? 0 : 1, a: Math.max(a, b), b: Math.min(a, b), behind: players[a > b ? 0 : 1].behind });
  games++;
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
  const before = p.spot.state, state = p.spot.update(p.body.foot, measure(p.world, p.standing).bent);
  if (state === 'out'){ p.warn = WAY_BACK[p.spot.step]; advise(p, p.spot.step, now); }
  if (state === 'out' && before !== 'out') p.outAt = now;
  if (state !== before) log.event(now, 'spot', { player: p.seat, is: state, step: p.spot.step,
    side: +p.spot.side.toFixed(2), near: +p.spot.near.toFixed(2) });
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
  if (phase === 'SETUP') seats.release();                 // until then, your side is your seat
  const before = [...seats.last], placed = seats.take(people);

  const active = phase === 'COUNT' || phase === 'PLAY';
  players.forEach((p, i) => {
    const person = placed[i];
    p.seen = !!person;
    if (!person){
      readSign(p, null, now);
      p.gone++; p.warn = p.gone > 12 ? 'NOT IN VIEW' : '';
      if (active && p.warn) advise(p, 'lost', now);
      if (phase === 'SETUP' && p.gone === 30 && p.faces.length && eyesReady && !p.chosen){ p.meet(); guide.names[i] = null; }
      return;
    }
    // a sudden sideways jump usually means the players were mixed up
    if (before[i] !== null && Math.abs(person.body.across - before[i]) > 0.2)
      log.event(now, 'jump', { player: i, from: +before[i].toFixed(2), to: +person.body.across.toFixed(2) });
    Object.assign(p, person, { gone: 0, warn: person.body.whole ? '' : 'STEP BACK' });
    if (p.warn) readSign(p, p.points, now);
    if (p.warn){ if (active) advise(p, 'stepBack', now); return; }
    p.wholeAt = now;
    if (active && p.spot?.state !== 'out') p.advice = '';
    readSign(p, p.points, now);
    if (phase === 'PAUSE' && goingOn) holdFeet[i].push(p.body.foot);
    if (phase === 'SETUP'){ holdWorlds[i].push(p.world); holdFeet[i].push(p.body.foot); }
    if (p.spot && !['SETUP', 'WHO', 'PAUSE', 'COLORS'].includes(phase)) checkSpot(p, now);
    if (phase === 'PLAY' && p.spot.state !== 'out') judge(p, now);
  });
  const clear = p => p.seen && p.body.whole;
  log.frame(now, phase, players.map(p => clear(p) ? p.world : null), players.map(p => clear(p) ? p.spot : null));
  for (const p of players){
    const is = clear(p) ? 'ok' : p.seen ? 'cut off' : p.gone > 12 ? 'missing' : p.view;
    if (is !== p.view) log.event(now, 'view', { player: p.seat, is: p.view = is, people: people.length });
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
  const mine = phase === 'COLORS' ? players[chooser] === p : !ask?.p || ask.shoot || ask.p === p;
  const way = sign && mine && waysNow().find(w => w.sign === sign);
  const fired = p.hold.update(way ? sign : '', now, sign === 'hand' && way?.does === 'next' ? 900 : calm ? 1800 : undefined);
  if (!fired) return;
  note('sign', { player: p.seat, sign: fired, does: way.does });
  Object.assign(ring, { done: 1, sign: fired, seat: p.seat, until: now + 450 });
  act(way.does, p);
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
let waitFor = '', waitFrom = 0, waiting = null;
// ownVoice: the wait goes on while the game itself is talking.
function waited(now, what, does, patient = PATIENT, ownVoice = false){
  if (what !== waitFor || guide.talking && !ownVoice || speaking() || players.some(p => p.hold.done > 0)){ waitFor = what; waitFrom = now; }
  const done = Math.min(1, (now - waitFrom) / patient);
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
  if (WATCHING.has(phase) && !ask?.shoot){
    if (freshPicture && stage.frame()){ freshPicture = false; look(now); meetPlayers(now); }
    ({ SETUP: stepSetup, WHO: stepWho, READY: stepReady, COLORS: stepColors, COUNT: stepCount, PLAY: stepRound, PAUSE: stepPause })[phase]?.(now, passed);
    stage.paint(players, now, { skeleton, phase, count: phase === 'COUNT' && now>=countAt && countLeft(now) });
    paintPlay(now);
  } else if (freshPicture && stage.frame()){ freshPicture = false; watchSigns(now); }
  if (phase === 'RESULT' || phase === 'BOARD' || ask?.shoot) stepAsk(now);
  paintHold(now); paintWaiting(); tellMusic();
  paintLevel();
}

/* ------------------------------- faces -------------------------------
   Everyone's face is read while they get into place, and kept in memory for
   this duel. Known players get their name and color back. A face is only
   saved with a name. Whoever plays without one is not asked again (refused). */
let brain = null, eyesReady = false, noEyes = false, refused = [];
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
      if (++p.odd > 1){ p.meet(); guide.names[p.seat] = null; } return;
    }
    p.odd = 0;
    at.push(face.vector); if (at.length > LOOKS_KEPT) at.shift();
    if (face.sure > (p.photo?.sure ?? 0)) p.photo = { sure: face.sure, src: photo(face) };
    if (at.length >= LOOKS_NEEDED && (!p.settled || p.kept) && !p.chosen) recognise(p);
  }, problem => { eyesReady = false; noEyes = true; note('error', { message: 'faces: ' + problem.message }); });
}
// a small mirrored photo around the face, taken from the same picture
function portrait(){
  const copy = new OffscreenCanvas(VIEW, VIEW); copy.getContext('2d').drawImage(headshot.canvas, 0, 0);
  return face => {
    const c = document.createElement('canvas'), size = c.width = c.height = 112, side = face.high * 1.5;
    const x = c.getContext('2d'); x.scale(-1, 1);
    x.drawImage(copy, face.x + face.wide / 2 - side / 2, face.y + face.high / 2 - side / 2, side, side, -size, 0, size, size);
    return c.toDataURL('image/jpeg', .82);
  };
}
function recognise(p){
  const found = roster.recognise(p.faces), match = p.denied.includes(found?.player) ? null : found, rival = players[1 - p.seat], face = p.faces.at(-1);
  const kept = p.kept, near = some => some.some(f => likeness(f, face) > .25); p.kept = false;
  if (kept && match?.player === p.known && match) return;
  if (match && rival.known === match.player && rival.kept) wear(rival, null), rival.guest = rival.kept = false;   // they changed sides
  if (!match || rival.known === match.player){
    if (kept && (p.known ? near(p.known.faces) || !p.known.faces.length : near(refused) || !refused.length)) return;
    wear(p, null); p.guest = !match && refused.some(f => likeness(f, face) > SAME.least); return;
  }
  wear(p, match.player);
  sound.play('reach', p.seat);
  note('recognised', { player: p.seat, sure: +match.sure.toFixed(2) });
}
// This saved player stands here: name, and their own color unless the other one has it.
function wear(p, player){
  p.known = player; p.guest = !player; guide.names[p.seat] = player?.name ?? null;
  if (player && !['RESULT', 'BOARD'].includes(phase) && PALETTE[player.color] && players[1 - p.seat].color !== player.color){ p.color = player.color; paintColors(); }
}
// Chosen by hand, before or after a game. player: a saved one, or null to play without a name.
function seatPlayer(p, player){
  const rival = players[1 - p.seat];
  if (player && rival.known === player){ wear(rival, p.known); rival.chosen = true; }          // they were mixed up: trade places
  wear(p, player); p.chosen = true;
  if (player) roster.learn(player, p.faces); else if (p.faces.length) refused.push(p.faces.at(-1));
  if (player && !player.color) roster.paint(player, p.color);
  note('seated', { player: p.seat, known: !!player, after: phase === 'RESULT' });
  if (phase === 'RESULT'){ creditGame(); paintResult(); }
}

/* ---------------------------- who is playing ----------------------------
   A face the camera knows is never asked. One it probably knows gets "Dana?".
   Anyone else says a name, chooses a saved player, or plays under their color: that is what
   happens after a quiet while, or when someone says "start". The same panel
   changes players from READY and RESULT, and names from the leaderboard.
   ask: { p, step: pick | name | check, options, at, heard, guess } or { p, shoot }. */
let toAsk = [], ask = null, whoSince = 0, invitedMore = false;
const OTHERS = 3;                                             // saved players shown at once
const NEW = { does: 'join', word: 'newPlayer' }, GUEST = { does: 'guest', word: 'doGuest' };
// The camera goes first: ask only after a good look, or when there is nothing to compare with.
const puzzled = (p, now) => noEyes || !roster.players.some(q => q.faces.length) || p.faces.length >= LOOKS_KEPT || now - whoSince > (eyesReady ? 4000 : 15000);

function stepWho(now){
  if (ask){ if (ask.auto && ask.p.settled && (ask.step === 'pick' || ask.guess)) return closeAsk(); return stepAsk(now); }
  if (toAsk.length) return askWho(toAsk[0], false);
  const p = players.find(q => !q.settled);
  if (!p) return listening === 'on' || listening === 'loading' ? backToReady() : (measureAgain(now), enter('SETUP'));
  if (puzzled(p, now)) askWho(p, true);
}
// "Players": go through both, starting from who stands there now.
function changePlayers(){
  guide.hush(); toAsk = [...players];
  if (phase === 'RESULT') askWho(toAsk[0], false); else enter('WHO');
}
function askWho(p, auto){
  if (eyesReady) wakeMind();                                  // whoever signs up now has a photo taken next
  const taken = q => auto && players[1 - p.seat].known === q;
  const guess = auto ? roster.guess(p.faces, q => taken(q) || p.denied.includes(q)) : null;
  const saved = roster.alike(p.faces).filter(q => q !== p.known && !taken(q)).map(player => ({ player }));
  const options = p.settled || noEyes ? [...p.known ? [{ player: p.known }] : [], ...saved, NEW, GUEST] : [NEW, ...saved, GUEST];
  const first = auto && saved.every(o => o.player === guess), from = first ? 'name' : 'pick';       // nobody to pick: straight to the name
  ask = { p, auto, step: guess ? 'check' : from, from, first, guess, options, at: p.guest ? options.length - 1 : 0, heard: guess?.name ?? null, wrong: [], tries: 0 };
  if (guess) guide.say('guessName', { heard: guess.name }); else guide.say('whoPlays', { color: guide.colorOf(p.color) });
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
  if (nameless() && !$('typed').name.value && waited(now, 'who' + ask.p.seat + ask.step + ask.at, 'guest')) return playAsColor();
  if (ask || !guide.quietFor(900) || speaking() || phase !== 'RESULT') return;    // a choice waits as long as it takes
  if (toShoot.length) return shoot(toShoot.shift(), 'photoAgain');
  if (!invitedMore && listening === 'on') invitedMore = guide.say('more');
}
// A new player who has not given a name yet
const nameless = () => !!ask?.auto && !ask.guess && ['name', 'pick'].includes(ask.step);
function playAsColor(){ const { p } = ask; seatPlayer(p, null); closeAsk('justPlay', { color: guide.colorOf(p.color) }); }
// done with this question, on to the next one
function closeAsk(line, vars){
  const p = ask?.p;
  ask = null; toAsk = toAsk.filter(q => q !== p); paintAsk(); paintShoot();
  if (line) guide.say(line, vars);
  if (phase === 'RESULT'){ if (toAsk.length) askWho(toAsk[0], false); else if (line) invitedMore = false; }
}
function endAsking(){ guide.forget(); toAsk = []; toShoot = []; ask = null; paintAsk(); paintShoot(); }

function answer({ command, name }){
  guide.enough();
  const what = command?.what;
  if (ask.shoot) return judgePhoto(what);
  if (what === 'stop' || what === 'back' && (ask.step === 'pick' || ask.first && ask.step === 'name')) return leaveAsk(what);
  if (what === 'back' || what === 'no' && ask.step === 'check'){        // one step back, not hearing that name again
    if (ask.heard) ask.wrong.push(ask.heard);
    const wasGuess = !!ask.guess; if (wasGuess){ ask.p.denied.push(ask.guess); ask.guess = null; }
    ask.step = ask.step === 'check' ? ask.from : 'pick'; ask.heard = null; ask.tries = 0;
    paintAsk(); return void guide.say(wasGuess ? 'whoAgain' : ask.step === 'name' ? 'repeatName' : ask.rename ? 'whoseName' : 'whoAgain');
  }
  if (ask.step === 'check') return what === 'yes' ? acceptName(ask.heard) : void guide.say(ask.guess ? 'guessName' : 'checkName', { heard: ask.heard });
  if (what === 'start' && nameless()){                                   // for both, unless the other one looks familiar
    const other = players[1 - ask.p.seat], now = performance.now();
    if (!other.settled && puzzled(other, now) && !roster.guess(other.faces, () => false)) seatPlayer(other, null);
    return playAsColor();
  }
  if (!ask.rename && ['guest', 'no', 'skip'].includes(what)) return playAsColor();
  if (!ask.rename && what === 'join') return askName();
  if (ask.step === 'pick'){
    if (what === 'next') return moveTo((ask.at + 1) % ask.options.length);
    if (what === 'me' || what === 'yes') return take(ask.options[ask.at]);
    const hit = ask.rename && ask.options.find(o => o.player.name === name);
    if (hit) return take(hit);
  }
  if (!name || what || ask.rename && ask.step === 'pick'){                // not understood: twice is enough, then the screen has to do
    if (++ask.tries < 3) guide.say('repeatName'); return;
  }
  Object.assign(ask, { heard: name, from: ask.step, step: 'check' }); paintAsk(); guide.say('checkName', { heard: name });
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
    roster.rename(who, name); players.forEach(q => { if (q.known === who) guide.names[q.seat] = who.name; });
    note('renamed'); if (phase === 'RESULT') paintResult(); else paintBoards();
    return closeAsk('renamed', { heard: who.name });
  }
  if (known) return take({ player: known });
  const player = roster.add(name, p.faces, p.photo?.src ?? '');
  seatPlayer(p, player); roster.paint(player, p.color); note('joined', { player: p.seat });
  if (eyesReady) shoot(p, 'photoCome'); else closeAsk('saved', { heard: player.name });
}
function leaveAsk(what){
  const { p, rename } = ask, first = players.indexOf(p) === 0 || ask.auto || what === 'stop';
  if (!rename && !first && phase === 'WHO'){ toAsk = [...players]; ask = null; return askWho(players[0], false); }
  endAsking();
  if (phase === 'WHO') players.every(q => q.settled) ? backToReady() : goHome();
}

/* ------------------------------- the photo -------------------------------
   One player comes close and smiles. Pictures are taken until three are good, for
   3 seconds at most, and offered side by side, the best one first. Only the chosen
   one is saved; the others are gone with the page. After signing up, and whenever
   someone wants a new one.                                                       */
const KEEP_MS = 5000, ANSWER_MS = 2000;        // the lit photo is kept this long after it appears, and never sooner after the question
let mind = null, toShoot = [], shots = 0;
const wakeMind = () => mind ??= loadFaceMind().catch(problem => note('error', { message: 'photo: ' + problem.message }));
const mirror = $('mirror').getContext('2d');
async function shoot(p, line){
  const s = { step: 'come', since: performance.now(), lookAt: 0, at: 0, done: 0, picks: [], own: ++shots };
  ask = { p, shoot: s, tries: 0 };
  if (line) guide.say(line, { heard: p.name });
  paintAsk(); paintShoot(); paintListening();
  s.booth = new Booth({ video, brain, faces: [...p.known.faces, ...p.faces],
    rivals: players.filter(q => q !== p).flatMap(q => q.faces), mind: await wakeMind() });
}
function stepShoot(now){
  const { shoot: s, p } = ask, { booth } = s;
  if (s.step === 'pick'){ if (waited(now, 'photo' + s.own + s.at, 'yes', KEEP_MS, true) && guide.quietFor(ANSWER_MS)) keepPhoto(); return; }
  paintMirror();
  if (s.step === 'come' && now - s.since > 15000) waiting = { does: 'skip', done: (now - s.since - 15000) / 15000 };
  if (s.step === 'come' && now - s.since > 30000){ endShoot('nobody came'); return; }
  if (s.step === 'smile' && !booth.looks.length && now - s.nearAt > 10000) return endShoot('none good enough');     // eyes shut or cut off all along
  if (booth?.looks.length) $('filled').style.setProperty('--done', s.done = Math.min(1, Math.max(s.done, (now - booth.looks[0].at) / PHOTO.most)));
  if (booth?.enough(now)){
    s.picks = booth.best(); note('photo', { player: p.seat, looks: booth.looks.length, offered: s.picks.length });
    s.step = 'pick'; sound.play('ready'); guide.say('photoPick', { n: s.picks.length }); paintShoot(); paintListening(); return;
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
const NTH = ['first', 'second', 'third'];
function judgePhoto(what){
  const { shoot: s, p } = ask, pick = NTH.indexOf(what);
  if (what === 'again') return shoot(p, s.step === 'come' ? 'photoAgain' : '');       // already close: nothing to explain
  if (['skip', 'stop', 'back', 'no'].includes(what)) return endShoot('refused');
  if (s.step !== 'pick') return;
  if (s.picks[pick]) s.at = pick;
  if (what === 'yes' || s.picks[pick]) return keepPhoto();
  if (what === 'next'){ s.at = (s.at + 1) % s.picks.length; sound.play('tick'); return paintShoot(); }
  if (++ask.tries < 3) guide.say('photoPick', { n: s.picks.length });
}
function keepPhoto(){
  const { p, shoot: s } = ask, src = s.picks[s.at];
  p.photo = { src }; if (!roster.picture(p.known, src)) note('error', { message: 'photo: not saved, storage is full' });
  note('photo', { player: p.seat, kept: s.at + 1 });
  sound.play('reach', p.seat); invitedMore = false;            // the sound says it is saved
  if (phase === 'RESULT') paintResult(); closeAsk();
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
  $('shootTitle').textContent = t(s.step === 'pick' && s.picks.length < 2 ? 'pickOne' : s.step);
  $('shootHow').textContent = s.step === 'pick' ? t('noRush') + ' ' + t('keeps').replace('*', s.at + 1) : t(s.step + 'How');
  if (s.step === 'come') $('filled').style.setProperty('--done', 0);
  const picks = s.step === 'pick' ? s.picks : [], key = s.own + picks.length + voice;
  if ($('shots').dataset.key !== key){
    $('shots').dataset.key = key; localize($('shots'), voice === 'he');
    $('shots').replaceChildren(...picks.map((src, i) => {
      const b = make('button', 'shot', Object.assign(new Image(), { src, alt: '' }), make('b', '', String(i + 1)));
      b.type = 'button'; b.ariaLabel = `${t('photo')} ${i + 1}`; b.onclick = () => act(NTH[i]); return b;
    }));
  }
  [...$('shots').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === s.at)));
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
  SETUP:  { start: () => guide.say('notYet'), stop: goHome, back: goHome },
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
  const list = step === 'pick' ? [['yes', 'doYes', 'go'], ...ask.shoot.picks.length > 1 ? [['next', 'doNext', 'hand']] : [], ['again', 'doAgain'], ['skip', 'doSkip', 'no']]
    : step ? [['skip', 'doSkip', 'no']]
    : ask?.step === 'check' ? [['yes', 'doYes', 'go'], ['no', 'doNo', 'no']]
    : ask?.step === 'name' ? [...ask.first ? [['guest', 'doGuest', 'go']] : [], ['back', 'doBack', 'no']]
    // the main button always says what is lit up now, so no one has to say "yes" to a list of names
    : ask ? [ask.rename ? ['yes', 'doYes', 'go'] : option.does ? [option.does, option.word, 'go'] : ['me', 'doMe', 'go'],
             ...ask.options.length > 1 ? [['next', 'doNext', 'hand']] : [], ['back', 'doBack', 'no']] : WAYS[phase]();
  return list.map(([does, word, sign]) => ({ does, word, sign }));
}
// "Stop" and "back" often do the same: count them as one, under the word on the bar.
function sameHere(){
  const orders = Object.entries(ORDERS[phase]), bar = waysNow().map(w => w.does);
  return Object.fromEntries(orders.map(([what, does]) => {
    const twins = orders.filter(([, d]) => d === does).map(([w]) => w);
    return [what, twins.find(w => bar.includes(w)) ?? twins[0]];
  }));
}
// Voice, signs, buttons and keys all end up here.
function act(what, who){
  guide.enough();
  const b = document.querySelector(`#ways [data-do=${CSS.escape(what)}]`);
  b?.classList.add('used'); setTimeout(() => b?.classList.remove('used'), 600);
  sound.play('heard');
  if (phase === 'READY' && what === 'colors' && who) return nextColor(who);     // the raised hand says whose
  if (ask) return answer({ command: { what } });
  ORDERS[phase][what]?.();
}

for (const now of ['START', 'SETUP', 'READY', 'RESULT', 'BOARD']){
  for (const n of DUEL.lengths) ORDERS[now][n] = () => { setLength(n); guide.say('length', { secs: n }); };
  ORDERS[now].english = () => { setVoice('en'); guide.say('language'); };
  ORDERS[now].hebrew = () => { setVoice('he'); guide.say('language'); };
}
// not during a round: there, every extra phrase makes "pause" harder to hear
for (const now of ['START', 'SETUP', 'READY', 'PAUSE', 'RESULT', 'BOARD'])
  Object.assign(ORDERS[now], { noMusic: () => setMusic('off'), softMusic: () => setMusic('low'), music: () => setMusic('normal') });
// where a question stands, to notice when it moved on while someone was speaking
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
    ? brain.ask('name', { pcm, own: voice, lang: guide.lang === 'he' ? 'he' : 'en', known: roster.players.map(p => p.name), wrong: asking.wrong,
        allowed: ['stop', 'back', ...asking.step === 'pick' ? ['next', ...asking.rename ? ['yes'] : ['me', 'join']] : [], ...asking.rename ? [] : ['guest'], ...asking.auto ? ['start'] : []] })
    // "number two" sounds like "no", so choosing between photos does without it
    : asking ? brain.ask('command', { pcm, own: voice, allowed: asking.shoot?.step === 'pick' ? ['yes', 'next', 'again', 'skip', 'back', ...NTH.slice(0, asking.shoot.picks.length)]
        : ['yes', 'no', 'skip', 'again', 'stop', 'back'].filter(w => asking.shoot ? w !== 'yes' : !['skip', 'again'].includes(w)) })
    : brain.ask('command', { pcm, allowed: Object.keys(ORDERS[from]), same: sameHere(), own: voice })).then(reply => ({ ...reply, ms: brain.lastMs }));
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
    sayHeard(what ? reply.command.text : reply.name ?? '?');
    if (asking) return answer(reply);
    if (what) act(what);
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
async function openEars(){
  if (!mic || ears) return;
  const mine = change;
  try {
    wakeModels();
    const threads = await brain.ask('loadEars');
    if (mine !== change || ears) return;
    ears = new Ears({ onSpeech: hear, deaf: () => guide.aloud, music: () => music.playing });
    await ears.open(mic);
    if (mine !== change) return;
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
  const both = players.every(p => p.inPlace(now) && (!p.seen || p.body.whole));
  if (phase === 'SETUP' && both){
    order = t(crouched.includes(true) ? 'tall' : 'hold'); more = t('arms');
  } else if (phase === 'WHO' && !ask){ order = t('looking'); if (now - whoSince > 1500) more = t('lookHere'); }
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
    const action = instruction(p,now);
    let place = '';
    if (phase === 'SETUP'){
      if (!both) place = p.seen && !p.body.whole ? t('stepBack') : p.inPlace(now) ? '✓' : t(p.body ? 'lost' : 'here');
    } else if (phase === 'PAUSE' || phase === 'COLORS'){
      if (goingOn) place = p.inPlace(now) ? '✓' : t(p.seen ? 'stepBack' : 'lost');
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
  const is = noEyes && !p.settled || !p.seen || !['SETUP', 'WHO', 'READY'].includes(phase) ? '' : p.known ? 'known' : p.guest ? 'new' : looks < 1 ? 'looking' : 'new';
  const best = p.known?.best[secs], src = p.known?.photo || p.photo?.src || '';
  const key = [is, looks, displayName(p), best, src.length, voice, ask?.p === p, !!ask?.guess, p.guest].join();
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.dataset.is = is; el.hidden = !is; paintWays();
  el.classList.toggle('asked', ask?.p === p); el.style.setProperty('--done', looks);
  const name = named('b', '', displayName(p)), about = localize(make('span', ''), voice === 'he');
  about.textContent = is === 'looking' ? t('looking') : is === 'new' ? p.guest || ask?.p === p && ask.guess ? '' : t('newHere') : best ? `${t('top')} ${best}` : '';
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
        roster.remove(p.id); for (const q of players) if (q.known === p){ q.known = null; q.guest = true; q.record = false; guide.names[q.seat] = null; }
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
    if (keep){ roster.rename(p, input.value); players.forEach(q => { if (q.known === p) guide.names[q.seat] = p.name; }); note('renamed'); }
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
  $('chooseTitle').textContent = step === 'check' ? name(heard) + '?' : step === 'name' ? who ? t('instead').replace('*', name(who.name)) : ask.first ? t('who').replace('*', color) : t('whatName')
    : p ? t('who').replace('*', color) : t('whose');
  $('chooseHow').textContent = step === 'check' ? t(ask.guess ? 'isYou' : 'yes') : listening !== 'on' ? '' : step === 'name' ? t(ask.first ? 'sayYours' : 'sayName') : t(!p ? 'sayWhose' : options.length > 2 ? 'sayOrPick' : 'sayNew');
  $('chooseLater').textContent = nameless() ? t('forNow').replace('*', t(p.color)) : '';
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
  if (step === 'check' && ask.guess?.photo) cards.push(Object.assign(new Image(), { src: ask.guess.photo, alt: '', className: 'face' }));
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
  $('micText').textContent = reply === '?' ? t('retry') : reply === '…' ? t('busy') : reply ? '✓' : listening !== 'on' ? t(listening) : '';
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
  heardTimer = setTimeout(() => { feedback = ''; paintListening(); }, text === '…' ? 6000 : 1600);
}
function paintLevel(){ $('mic').style.setProperty('--level', Math.min(1, (ears?.level ?? 0) * 12).toFixed(2)); }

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
    const loaded = await tracking; stay();
    tracker = loaded.tracker;
    log.info = { browser: navigator.userAgent, camera: `${video.videoWidth}x${video.videoHeight}`, cameraFps: camera.frameRate,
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
let sureAt = -Infinity;
function leave(){
  if (['COUNT', 'PLAY', 'PAUSE'].includes(phase) && players.some(p => p.squats) && performance.now() - sureAt > 4000){
    sureAt = performance.now(); if (phase === 'PLAY') pause();
    paintLeave(); setTimeout(paintLeave, 4100); return;
  }
  sureAt = -Infinity;
  if (tracker || opening || video.srcObject || mic){
    left = true; note('left', { phase }); cameraOff(); paintLeave(); return;
  }
  window.close();                                            // browsers may refuse this, then say so
  setTimeout(() => { problemKey = 'closeTab'; paintLanguage(); }, 300);
}
function paintLeave(){
  const sure = performance.now() - sureAt < 4000, b = $('leave');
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
  else if (ask?.shoot?.step === 'pick'){ const s = ask.shoot; s.at = (s.at + by + s.picks.length) % s.picks.length; paintShoot(); }
}
const KEYS = {
  q: leave, s: () => setSkeleton(!skeleton), m: () => setSound(!sound.on), u: nextMusic, l: saveLog, c: newDuel,
  p: () => phase === 'PAUSE' ? goOn() : ORDERS[phase].pause?.(),
  e: () => { if (phase === 'PLAY' || phase === 'PAUSE') finish(); },
  escape: () => act('back'), b: () => act('back'), t: () => { if (!ask) ORDERS[phase].board?.(); },
  j: () => { if (!ask) ORDERS[phase].players?.(); }, g: () => { if (!ask) ORDERS[phase].games?.(); },
  y: () => { if (ask) act('yes'); }, n: () => { if (ask) act('no'); },
  arrowright: () => step(1), arrowleft: () => step(-1), arrowdown: () => step(1), arrowup: () => step(-1), enter: () => { if (ask) KEYS[' '](); },
  ' ': () => { const main = waysNow()[0]; if (main?.sign === 'go') act(main.does); },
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
