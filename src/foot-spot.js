// Keeps each player on the spot where they were measured.
// Positions are on the floor, in body lengths (shoulders to ankles, about 1.35 m).

export const SPOT = {
  ring: 0.22,        // allowed drift, about 30 cm
  out: 0.45,         // squats stop counting beyond this, about 60 cm
  standing: 0.15,    // body size is only compared while this upright
  thigh: 0.31,       // share of the body length that a squat folds away
  focal: 1.25,       // typical webcam focal length, in picture heights
  frames: 5,         // smoothing
};

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

// A sample is { x, y, size }: middle of the ankles (x from the picture centre)
// and shoulder-to-ankle length, all in picture heights.
export class FootSpot {
  constructor(samples, rules = SPOT){
    this.rules = rules;
    const of = key => median(samples.map(s => s[key]));
    this.home = { x: of('x'), y: of('y'), size: of('size') };
    this.xs = []; this.sizes = [];
    this.size = this.home.size;
    this.state = 'in'; this.step = ''; this.away = 0; this.side = 0; this.near = 0;
  }
  // bent: how far the more bent leg is folded, 0 when standing (see measure)
  update(sample, bent){
    const R = this.rules, keep = (list, v) => { list.push(v); if (list.length > R.frames) list.shift(); };
    // Squatting makes a body look smaller, so distance is only read while standing.
    // Both legs must be straight: a lunge lowers the body too.
    if (bent <= R.standing){
      keep(this.sizes, sample.size / (1 - R.thigh * Math.max(0, bent)));
      if (this.sizes.length === R.frames) this.size = median(this.sizes);
    }
    keep(this.xs, sample.x);
    this.side = median(this.xs) / this.size - this.home.x / this.home.size;  // + = picture right
    this.near = R.focal * (1 / this.home.size - 1 / this.size);              // + = towards the camera
    this.away = Math.hypot(this.side, this.near);

    if (this.away <= R.ring) this.state = 'in';
    else if (this.away > R.out) this.state = 'out';
    else if (this.state !== 'out') this.state = 'drift';       // "out" ends inside the ring
    // The picture is shown mirrored: picture right is the player's left.
    this.step = this.state === 'in' ? ''
      : Math.abs(this.near) >= Math.abs(this.side) ? (this.near > 0 ? 'back' : 'closer')
      : (this.side > 0 ? 'right' : 'left');
    return this.state;
  }
}
