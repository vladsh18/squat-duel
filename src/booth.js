// The photo step: watches the camera until one known face is close,
// then collects looks at it. photo.js decides which are good.
import { VIEW } from './faces.js';
import { likeness } from './roster.js';
import { PHOTO, best, collect, crop, enough, turned, weigh } from './photo.js';

const SAME_FACE = 0.36;                     // near and far looks at one person differ more than two near ones
const PATCH = 96;                           // side of the face when light and sharpness are weighed
const paper = side => new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true });

export class Booth {
  // faces, rivals: what this player and the other one looked like in the match. mind: Google's face model, or null to do without.
  constructor({ video, brain, faces, rivals, mind }){
    Object.assign(this, { video, brain, faces, rivals, mind });
    this.looks = []; this.near = paper(VIEW); this.patch = paper(PATCH);
  }
  // Takes one picture. Says what was in it: 'nobody', 'other' (someone else), 'far' or 'ok'.
  async look(now){
    const { videoWidth: w, videoHeight: h } = this.video;
    const frame = new OffscreenCanvas(w, h); frame.getContext('2d').drawImage(this.video, 0, 0);
    const shrink = Math.min(VIEW / w, VIEW / h), { near } = this;
    const paste = (x, y, side) => { near.fillRect(0, 0, VIEW, VIEW); near.drawImage(frame, x, y, side, side, 0, 0, VIEW, VIEW); };
    paste(0, 0, VIEW / shrink);
    const pixels = near.getImageData(0, 0, VIEW, VIEW).data;
    const people = await this.brain.ask('everyone', { pixels }, [pixels.buffer]);
    let seen = 'nobody';
    for (const p of people.sort((a, b) => b.high - a.high).slice(0, 2)){              // whoever came closest first
      const side = p.high / shrink * 2.5, x = (p.x + p.wide / 2) / shrink - side / 2, y = (p.y + p.high / 2) / shrink - side / 2;
      paste(x, y, side);
      const close = near.getImageData(0, 0, VIEW, VIEW).data;
      const face = await this.brain.ask('face', { pixels: close }, [close.buffer]);
      if (!face) continue;
      const like = some => Math.max(-1, ...some.map(f => likeness(f, face.vector)));
      if (like(this.faces) < SAME_FACE || like(this.faces) <= like(this.rivals)){ seen = 'other'; continue; }
      const back = side / VIEW, real = { x: x + face.x * back, y: y + face.y * back, wide: face.wide * back, high: face.high * back,
        marks: face.marks.map(([a, b]) => [x + a * back, y + b * back]) };
      if (real.high < PHOTO.high) return 'far';
      this.looks = collect(this.looks, { at: now, high: real.high, ...this.#weigh(frame, real), ...this.#read(), photo: this.#cut(frame, real),
        whole: real.x >= 0 && real.y - real.high * .15 >= 0 && real.x + real.wide <= w && real.y + real.high <= h });
      return 'ok';
    }
    return seen;
  }
  #weigh(frame, { x, y, wide, high }){
    this.patch.drawImage(frame, x, y, wide, high, 0, 0, PATCH, PATCH);
    return weigh(this.patch.getImageData(0, 0, PATCH, PATCH).data, PATCH);
  }
  // eyes, smile and head turn, from the picture that is still on the near canvas
  #read(){
    const seen = this.mind?.detect(this.near.canvas), scores = seen?.faceBlendshapes[0]?.categories;
    if (!scores) return { blink: 0, smile: 0, frown: 0, open: 0, turn: 0 };
    const of = name => scores.find(s => s.categoryName === name).score;
    return { blink: Math.min(of('eyeBlinkLeft'), of('eyeBlinkRight')), smile: (of('mouthSmileLeft') + of('mouthSmileRight')) / 2,
      frown: (of('browDownLeft') + of('browDownRight')) / 2, open: of('jawOpen'), turn: turned(seen.facialTransformationMatrixes[0].data) };
  }
  // mirrored, as people know their own face, and turned so that the eyes are level
  #cut(frame, face){
    const { x, y, side, tilt } = crop(face, frame.width, frame.height), c = document.createElement('canvas'), size = c.width = c.height = PHOTO.size;
    const g = c.getContext('2d'), scale = size / side;
    const draw = () => g.drawImage(frame, -x - side / 2, -y - side / 2);
    g.translate(size / 2, size / 2); g.scale(-scale, scale); draw();                   // fills the corners the turn leaves empty
    g.rotate(-tilt); draw();
    return c;
  }
  enough(now){ return enough(this.looks, now); }
  best(){ return best(this.looks).map(l => l.photo.toDataURL('image/jpeg', .86)); }
}
