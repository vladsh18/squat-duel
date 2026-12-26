// Body signs, read from the same points that count the squats: no extra model.
//   go    both hands above the head        start, continue, yes
//   no    forearms crossed in front, up    back, pause, no
//   hand  one hand above the head          next color
import { POINT } from './people.js';

export const SIGN = {
  hold: 1200,        // ms a sign must be held, so stretching or waving does nothing
  forgive: 250,      // ms the tracker may lose it
  above: 0.35,       // of the trunk, over the nose. Hands resting on the head stay below this
  cross: 0.25,       // of the shoulder width, how far the wrists pass each other
  upright: 0.12,     // of the trunk, wrists over elbows. Folded arms lie flat, so they do not count
};

export function signOf(points, R = SIGN){
  const at = Object.fromEntries(Object.entries(POINT).map(([name, i]) => [name, points[i]]));
  const { nose, leftShoulder: ls, rightShoulder: rs, leftElbow: le, rightElbow: re, leftWrist: lw, rightWrist: rw } = at;
  if ([ls, rs, lw, rw].some(p => (p.visibility ?? 1) < 0.4)) return '';
  const shoulders = (ls.y + rs.y) / 2, trunk = Math.max(1e-4, (at.leftHip.y + at.rightHip.y) / 2 - shoulders);
  const up = (wrist, elbow, shoulder) => nose.y - wrist.y > R.above * trunk && elbow.y < shoulder.y;
  const left = up(lw, le, ls), right = up(rw, re, rs);
  if (left && right) return 'go';
  if (left || right) return (left ? rw : lw).y > shoulders ? 'hand' : '';
  const width = ls.x - rs.x, passed = (rw.x - lw.x) / (width || 1);      // positive once the wrists have swapped sides
  const front = [lw, rw].every(p => p.y > nose.y - 0.2 * trunk && p.y < shoulders + 0.7 * trunk);
  const raised = le.y - lw.y > R.upright * trunk && re.y - rw.y > R.upright * trunk;
  return front && raised && passed > R.cross ? 'no' : '';
}

// Follows one player's sign. It fires once, and only again after the arms came down.
export class Hold {
  constructor(){ this.sign = ''; this.done = 0; this.spent = false; this.seen = -Infinity; }
  again(now){ this.spent = false; this.since = now; }                     // still up: count once more
  wait(){ this.spent = true; this.done = 0; }                            // a new screen: let go first
  update(sign, now, hold = SIGN.hold){
    if (sign && sign === this.sign) this.seen = now;
    else if (sign && !(this.spent && now - this.seen <= SIGN.forgive)){ this.sign = sign; this.since = this.seen = now; this.spent = false; }
    else if (now - this.seen > SIGN.forgive){ this.sign = ''; this.spent = false; }
    this.done = this.sign && !this.spent ? Math.min(1, (now - this.since) / hold) : 0;
    if (this.done < 1) return '';
    this.spent = true; this.done = 0;
    return this.sign;
  }
}
