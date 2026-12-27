// Records what the game saw and decided, so a wrong count can be investigated
// later. Holds joint positions and events only: never images or video.
import { RULES, SquatJudge, measure } from './squat-judge.js';

const JOINTS = [11, 12, 23, 24, 25, 26, 27, 28];     // all the judge ever looks at
const FULL = new Set(['COUNT', 'PLAY', 'PAUSE']), THIN = 4;    // a whole evening fits when only every 4th look is kept outside the match
const round = v => Math.round(v * 1000) / 1000;

export class DebugLog {
  constructor({ maxFrames = 6000, maxEvents = 2000 } = {}){
    this.maxFrames = maxFrames; this.maxEvents = maxEvents;
    this.info = {}; this.events = []; this.frames = []; this.droppedFrames = 0; this.looks = 0;
  }
  event(now, type, data = {}){
    this.events.push({ t: Math.round(now), type, ...data });
    if (this.events.length > this.maxEvents) this.events.shift();
  }
  // worlds: one entry per player, world landmarks or null when not usable
  // spots: where each player stands compared with their foot spot, if known
  frame(now, phase, worlds, spots = []){
    if (!FULL.has(phase) && this.looks++ % THIN) return;
    this.frames.push([Math.round(now), phase,
      ...worlds.map(w => w && JOINTS.flatMap(j => [round(w[j].x), round(w[j].y), round(w[j].z)])),
      worlds.map((_, i) => spots[i] ? [round(spots[i].side), round(spots[i].near), spots[i].state === 'out' ? 1 : 0] : null)]);
    if (this.frames.length > this.maxFrames){ this.frames.shift(); this.droppedFrames++; }
  }
  // from: only what happened since then, one game out of a long evening
  toJSON(from = -Infinity){
    return JSON.stringify({ app: 'squat-duel', version: 2, savedAt: new Date().toISOString(),
      info: this.info, rules: RULES, droppedFrames: this.droppedFrames,
      events: this.events.filter(e => e.t >= Math.floor(from)), frames: this.frames.filter(([t]) => t >= from) });
  }
}

function unpack(flat){
  const w = [];
  JOINTS.forEach((j, i) => { w[j] = { x: flat[i * 3], y: flat[i * 3 + 1], z: flat[i * 3 + 2] }; });
  return w;
}

// Runs saved frames through the judge again. Pass rule changes to see how the
// same squats would have been judged. Returns one entry per duel in the log.
export function replay(data, changes = {}){
  const starts = data.events.filter(e => e.type === 'calibrated');
  return starts.map((start, i) => {
    const end = starts[i + 1]?.t ?? Infinity, inside = t => t >= start.t && t < end;
    const players = start.refs.map((ref, p) => {
      const judge = new SquatJudge({ ...RULES, ...data.rules, ...changes });
      const replayed = [], timeline = [];
      let spotted = null;                                 // stays null for logs without foot spots
      let was = null;
      for (const [t, phase, w0, w1, spots] of data.frames){
        const world = [w0, w1][p], spot = spots?.[p];
        if (!inside(t)) continue;
        if (phase === 'PLAY' && was !== 'PLAY' && was !== 'PAUSE') judge.reset();
        was = phase;
        if (phase !== 'PLAY' || !world) continue;
        if (spot){
          spotted ??= { out: 0, side: 0, near: 0 };
          for (const [k, v] of [['side', spot[0]], ['near', spot[1]]]) if (Math.abs(v) > Math.abs(spotted[k])) spotted[k] = v;
          if (spot[2]){ spotted.out++; continue; }        // the game did not judge here either
        }
        const r = judge.update(measure(unpack(world), ref), t);
        if (r) replayed.push(r.ok ? 'ok' : r.why);
        timeline.push([t, round(judge.depth), r ? (r.ok ? 'ok' : r.why) : '']);
      }
      const recorded = data.events.filter(e => e.type === 'verdict' && e.player === p && inside(e.t))
        .map(e => e.ok ? 'ok' : e.why);
      return { recorded, replayed, timeline, spot: spotted };
    });
    return { startedAt: start.t, players };
  });
}
