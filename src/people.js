// From the tracker's raw points to "player on the left" and "player on the right".
// No camera, no page: numbers in, numbers out.

export const POINT = {
  nose: 0, leftEye: 2, rightEye: 5, leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26, leftAnkle: 27, rightAnkle: 28,
};
const FEET_SEEN = 0.25;       // tracker confidence that an ankle is really visible
const FLOOR = 0.985;          // ankles lower than this are at the edge of the picture

const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Distances are in picture heights, with x measured from the middle of the picture.
export function readBody(points, aspect){
  const middle = (a, b) => ({ x: ((points[a].x + points[b].x) / 2 - 0.5) * aspect, y: (points[a].y + points[b].y) / 2 });
  const shoulders = middle(POINT.leftShoulder, POINT.rightShoulder);
  const hips = middle(POINT.leftHip, POINT.rightHip), ankles = middle(POINT.leftAnkle, POINT.rightAnkle);
  const trust = [POINT.leftAnkle, POINT.rightAnkle].map(i => points[i].visibility ?? 1);
  const feetSeen = trust.every(v => v === 0) || trust.some(v => v > FEET_SEEN);   // all zero: tracker gives no confidence
  return {
    shoulders, hips, trunk: Math.max(1e-4, apart(shoulders, hips)),
    whole: feetSeen && ankles.y < FLOOR,
    missing: ankles.y >= FLOOR ? 'feet below the picture' : feetSeen ? '' : 'feet hidden',      // for the log
    foot: { ...ankles, size: Math.max(1e-4, apart(shoulders, ankles)) },          // for foot-spot.js
    across: 0.5 - hips.x / aspect,                                                // 0 left to 1 right, as shown mirrored
  };
}

// The tracker sometimes reports one person twice; that must not become an opponent.
export function onePerPerson(people){
  return people.filter((p, i) => !people.slice(0, i).some(q =>
    Math.max(apart(p.body.shoulders, q.body.shoulders), apart(p.body.hips, q.body.hips))
      < 0.35 * Math.max(p.body.trunk, q.body.trunk)));
}

// Whether someone is in view, without the flicker. Feet at the edge of the picture come and go many times
// a second, so it takes a steady look to change the answer: about 0.4 s, and one that is half right keeps the old one.
export class Sight {
  constructor(){ this.is = false; this.share = 0; this.at = null; this.near = 0; this.here = false; }
  // seen: part of them is in the picture
  update(whole, now, seen = whole){
    const passed = this.at === null ? 0 : Math.min(200, now - this.at); this.at = now;
    this.share += (Number(whole) - this.share) * (1 - Math.exp(-passed / 300));
    if (this.share > .7) this.is = true; else if (this.share < .25) this.is = false;
    this.near += (Number(seen) - this.near) * (1 - Math.exp(-passed / 300));
    if (this.near > .7) this.here = true; else if (this.near < .25) this.here = false;
    return this.is;
  }
  get state(){ return this.is ? 'ok' : this.here ? 'cut' : 'gone'; }
}

// The tracker lists people in any order, so remember who stood where.
export class Seats {
  constructor(){ this.release(); }
  release(){ this.last = [null, null]; }        // forget: whoever is on the left is player 0
  // people: at most two, each with body.across. Returns [left player, right player], null when unseen.
  take(people){
    const seats = [null, null], [a, b] = [...people].sort((p, q) => p.body.across - q.body.across);
    const move = (p, seat) => this.last[seat] === null ? Infinity : Math.abs(p.body.across - this.last[seat]);
    if (b){
      // very close together they cannot be told apart by position: use their order
      const clear = !this.last.includes(null) && b.body.across - a.body.across >= 0.12;
      const crossed = clear && move(a, 1) + move(b, 0) < move(a, 0) + move(b, 1);
      seats[crossed ? 1 : 0] = a; seats[crossed ? 0 : 1] = b;
    } else if (a){
      const nearest = move(a, 0) === move(a, 1) ? Number(a.body.across >= 0.5) : Number(move(a, 1) < move(a, 0));
      seats[nearest] = a;
    }
    seats.forEach((p, i) => { if (p) this.last[i] = p.body.across; });
    return seats;
  }
}
