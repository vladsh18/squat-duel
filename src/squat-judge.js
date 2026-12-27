// Decides what counts as a correct squat. No camera, no DOM: pose in, verdict out.
//
// Works on MediaPipe *world* landmarks (3D, metres). Every measurement is taken
// along the player's own "up" direction, learned while they stand still, so it
// does not depend on camera height or tilt, distance, or body size.

import { POINT } from './people.js';

export const RULES = Object.freeze({
  depth:   0.85,   // 0 = standing, 1 = hips level with knees. Must reach this...
  deep:    1.15,   // below this it still counts, with a hint that less is enough
  start:   0.30,   // deeper than this and a rep has begun
  stand:   0.15,   // back above this and the player is standing again
  partial: 0.50,   // rising past this without standing up spoils the rep...
  rebound: 0.20,   // ...once the player has clearly turned around
  upright: 0.55,   // torso height kept, 1 = vertical (0.55 is about a 57 degree lean)
  minMs:   450,    // quicker than this is a bounce, not a squat
  lostMs:  500,    // out of sight for longer than this abandons the rep
});

const SHOULDERS = [POINT.leftShoulder, POINT.rightShoulder], HIPS = [POINT.leftHip, POINT.rightHip], ANKLES = [POINT.leftAnkle, POINT.rightAnkle];
const LEGS = [[POINT.leftHip, POINT.leftKnee, POINT.leftAnkle], [POINT.rightHip, POINT.rightKnee, POINT.rightAnkle]];

const AXES = ['x', 'y', 'z'];
const vector = part => Object.fromEntries(AXES.map(axis => [axis, part(axis)]));
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = a => Math.hypot(a.x, a.y, a.z);
// The way from one joint to another. Two joints stand for the point halfway between them.
const span = (w, from, to) => vector(axis => {
  const at = joints => joints.reduce((sum, joint) => sum + w[joint][axis], 0) / joints.length;
  return at(to) - at(from);
});
const torsoOf = w => span(w, HIPS, SHOULDERS);
const thighOf = (w, [hip, knee]) => span(w, [knee], [hip]);

export function median(values){
  const sorted = Float64Array.from(values).sort(), n = sorted.length;
  return (sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2;
}
function kneeAngle(w, leg){
  const thigh = thighOf(w, leg), shin = span(w, [leg[1]], [leg[2]]);
  const cosine = dot(thigh, shin) / (len(thigh) * len(shin) || 1);
  return Math.acos(Math.min(1, Math.max(-1, cosine))) * 180 / Math.PI;
}

// The more bent knee, in degrees: about 170 when standing, 90 on a chair.
export const knees = frames => Math.min(...LEGS.map(leg => median(frames.map(w => kneeAngle(w, leg)))));

// Learns one player's standing pose. Returns null if they were not standing up
// straight: a crouched reference would make shallow squats look deep.
export function calibrate(frames, { minFrames = 15, minKnee = 150 } = {}){
  if (frames.length < minFrames) return null;
  if (knees(frames) < minKnee) return null;

  const ups = frames.map(w => span(w, ANKLES, HIPS));
  const middle = vector(axis => median(ups.map(up => up[axis]))), size = len(middle);
  if (!(size > 0)) return null;
  const up = vector(axis => middle[axis] / size);

  const thigh = LEGS.map(leg => median(frames.map(w => dot(thighOf(w, leg), up))));
  const torso = median(frames.map(w => dot(torsoOf(w), up)));
  if (Math.min(...thigh, torso) <= 0) return null;
  return { up, thigh, torso };
}

// depth: how far the hips have come down towards knee height, 0 to 1 and beyond.
// The straighter leg decides, so a high knee or a lunge does not read as a squat.
export function measure(w, ref){
  const left = LEGS.map((leg, i) => dot(thighOf(w, leg), ref.up) / ref.thigh[i]);
  // depth follows the straighter leg; bent follows the more bent one
  return { depth: 1 - Math.max(...left), bent: 1 - Math.min(...left), upright: dot(torsoOf(w), ref.up) / ref.torso };
}

export class SquatJudge {
  constructor(rules = RULES){ this.rules = rules; this.reset(); }

  reset(){
    this.phase = 'wait';        // wait (must stand first) -> up <-> down
    this.recent = [];
    this.depth = 0;
    this.lastAt = null;
  }

  // Returns null, { ok:true } for a correct squat, or { ok:false, why } where
  // why is 'low' | 'lean' | 'stand' | 'fast'. A squat that went deeper than needed is
  // { ok:true, deep:true }. Verdicts also carry the numbers
  // behind them: deepest, upright (at its worst) and ms.
  update(sample, now){
    const R = this.rules;
    if (this.lastAt !== null && now - this.lastAt > R.lostMs) this.reset();
    this.lastAt = now;

    // a median of three drops single-frame tracking glitches
    this.recent.push(sample);
    if (this.recent.length > 3) this.recent.shift();
    const depth = this.depth = median(this.recent.map(s => s.depth));
    const upright = median(this.recent.map(s => s.upright));

    if (this.phase === 'wait'){
      if (this.recent.length === 3 && depth <= R.stand) this.phase = 'up';
      return null;
    }
    if (this.phase === 'up'){
      if (depth >= R.start){ this.phase = 'down'; this.#begin(depth, now); }
      return null;
    }

    if (depth > this.bottom){ this.bottom = depth; this.valley = depth; }
    this.valley = Math.min(this.valley, depth);
    if (depth >= R.partial) this.upright = Math.min(this.upright, upright);

    if (depth <= R.stand){
      this.phase = 'up';
      return this.#grade(now);
    }
    // went back down without ever standing up
    if (this.valley < R.partial && this.bottom - this.valley >= R.rebound
        && depth - this.valley >= R.rebound){
      const why = this.bottom >= R.depth ? 'stand' : 'low';
      const result = this.bottom >= R.partial ? { ok: false, why, ...this.#facts(now) } : null;
      this.#begin(depth, now);
      return result;
    }
    return null;
  }

  #begin(depth, now){
    this.startedAt = now; this.bottom = depth; this.valley = depth; this.upright = 1;
  }
  #facts(now){
    const r = v => Math.round(v * 100) / 100;
    return { deepest: r(this.bottom), upright: r(this.upright), ms: Math.round(now - this.startedAt) };
  }
  #grade(now){
    const R = this.rules;
    if (this.bottom < R.partial) return null;              // shuffling, not a squat
    const why = now - this.startedAt < R.minMs ? 'fast'
              : this.bottom < R.depth          ? 'low'
              : this.upright < R.upright       ? 'lean' : null;
    return { ok: !why, ...(why ? { why } : this.bottom > R.deep && { deep: true }), ...this.#facts(now) };
  }
}
