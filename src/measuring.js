// Measures one player while they stand still in their place: how they stand, and where. Each player has
// their own, so one who is ready stays ready while the other is still finding a place.
import { calibrate, knees, median } from './squat-judge.js';
import { FootSpot, SPOT } from './foot-spot.js';

export const MEASURE = {
  ms: 2000, looks: 15,         // standing still for this long, seen this often
  gap: 500,                    // not seen for longer than this starts over
  side: 0.06, near: 0.12,      // moving further than this meanwhile is not still, in body lengths: 8 and 16 cm
  patient: 5000,               // after this long, twice as much is fine. A picture can be too shaky for anyone to be still
  sitting: 120,                // knees bent more than this: on a chair or crouching, not just a bit bent
};

export class Measuring {
  constructor(rules = MEASURE){ this.rules = rules; this.clear(); }
  clear(){ this.looks = []; this.since = null; this.low = ''; }
  add(now, world, foot){
    if (this.looks.length && now - this.looks.at(-1).now > this.rules.gap) this.clear();
    this.since ??= now;
    this.looks.push({ now, world, foot });
    while (now - this.looks[0].now > this.rules.ms) this.looks.shift();
  }
  held(now){ return this.since === null ? 0 : now - this.since; }
  // Where they stand, once they stood there for so long.
  spot(now, ms){ return this.held(now) >= ms && this.looks.length >= 5 ? new FootSpot(this.looks.map(l => l.foot)) : null; }
  // { standing, spot } when done, otherwise null. low: '', 'bent' or 'sitting', what kept it from working last time.
  read(now){
    const R = this.rules;
    if (this.held(now) < R.ms || this.looks.length < R.looks) return null;
    const worlds = this.looks.map(l => l.world), standing = calibrate(worlds);
    if (!standing){ this.low = knees(worlds) < R.sitting ? 'sitting' : 'bent'; return null; }
    this.low = '';
    return this.#moved() > (this.held(now) > R.patient ? 2 : 1) ? null : { standing, spot: new FootSpot(this.looks.map(l => l.foot)) };
  }
  // the way from the first third of the looks to the last one, 1 = as far as allowed
  #moved(){
    const n = Math.floor(this.looks.length / 3), part = list => ['x', 'size'].map(key => median(list.map(l => l.foot[key])));
    const [x0, s0] = part(this.looks.slice(0, n)), [x1, s1] = part(this.looks.slice(-n));
    return Math.max(Math.abs(x1 / s1 - x0 / s0) / this.rules.side, SPOT.focal * Math.abs(1 / s0 - 1 / s1) / this.rules.near);
  }
}
