// Picks a profile photo: judges many looks at one face, and puts the best first.
// Nothing here is a model. What a model has to see (eyes, smile, head turn) comes in as numbers.
export const PHOTO = {
  high: 100,                              // camera pixels from forehead to chin: enough detail to be worth showing
  shut: 0.5,                              // closed eyes score above this, laughing eyes below it
  turn: 20, dark: 55, bright: 215, uneven: 0.5, sharp: 0.5,
  picks: 3, apart: 600,                   // how many good ones to wait for, and ms between them. Two never rule out a third within most
  every: 150, most: 3000,                 // ms between pictures, and the longest that taking them lasts
  nearer: 1.15, walk: 2000,               // a face this much bigger is still walking up. For so many ms that starts it over
  smile: 0.5,                             // a real smile scores .8, a neutral face about .1
  size: 320,                              // side of the saved photo
};

export const usable = l => l.whole && l.high >= PHOTO.high && l.blink < PHOTO.shut;
const flaws = (l, top) => (l.edges < top * PHOTO.sharp) + (l.light < PHOTO.dark || l.light > PHOTO.bright)
  + (l.uneven > PHOTO.uneven) + (l.turn > PHOTO.turn);
// A strained face lifts the mouth as much as a smile does. Lowered brows and half-shut eyes give it away.
const charm = (l, top) => 2 * l.smile - l.frown - 2 * l.blink + l.edges / (top || 1) - l.turn / PHOTO.turn - l.open;

// The fewest flaws first, then the nicest. Neighbouring looks are nearly the same
// picture, so each one offered is from another moment.
export function best(looks){
  const good = looks.filter(usable), top = Math.max(0, ...good.map(l => l.edges)), picks = [];
  for (const l of good.sort((a, b) => flaws(a, top) - flaws(b, top) || charm(b, top) - charm(a, top)))
    if (picks.length < PHOTO.picks && picks.every(p => Math.abs(p.at - l.at) >= PHOTO.apart)) picks.push(l);
  return picks;
}

// Adds a look to the good ones so far. The first good one starts the clock: looks[0].at.
export function collect(looks, look){
  if (!usable(look)) return looks;
  const [first] = looks, since = first?.since ?? look.at;            // since: when they were first near enough
  if (!first || look.high > first.high * PHOTO.nearer && look.at - since <= PHOTO.walk) return [{ ...look, since }];
  return [...looks, look];
}
// Time to stop: there are three flawless smiles to choose from, or it took long enough.
export function enough(looks, now){
  if (!looks.length) return false;
  const picks = best(looks), top = Math.max(...looks.map(l => l.edges));
  return now - looks[0].at >= PHOTO.most || picks.length === PHOTO.picks && picks.every(l => !flaws(l, top) && l.smile >= PHOTO.smile);
}

// pixels: RGBA of the face alone, side x side. uneven: 0 when both halves are as bright, near 1 when one is black.
export function weigh(pixels, side){
  const grey = Float32Array.from({ length: side * side }, (_, i) => .299 * pixels[i * 4] + .587 * pixels[i * 4 + 1] + .114 * pixels[i * 4 + 2]);
  let left = 0, right = 0, edges = 0;
  grey.forEach((v, i) => { if (i % side < side / 2) left += v; else right += v; });
  for (let y = 1; y < side - 1; y++) for (let x = 1; x < side - 1; x++){
    const i = y * side + x;
    edges += Math.abs(4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - side] - grey[i + side]);
  }
  return { light: (left + right) / grey.length, uneven: Math.abs(left - right) / (Math.max(left, right) || 1), edges: edges / (side - 2) ** 2 };
}

// How straight a face looks at the camera, from its marks: 1 when the nose is halfway between the eyes, 0 from the side.
export function facing({ marks: [a, b, nose], wide }){
  return Math.max(0, 1 - Math.abs((a[0] + b[0]) / 2 - nose[0]) / wide * 5);
}

// matrix: the head's position, column by column. Returns degrees away from facing the camera.
export function turned(matrix){
  const [x, y, z] = matrix.slice(8, 11);
  return Math.acos(Math.min(1, z / Math.hypot(x, y, z))) * 180 / Math.PI;
}

// Where to cut the photo: twice the face, eyes a little above the middle, never past the picture's edge.
export function crop(face, width, height){
  const [a, b] = face.marks, side = Math.min(face.high * 2, width, height);
  const x = (a[0] + b[0]) / 2 - side / 2, y = (a[1] + b[1]) / 2 - side * .44, within = (v, most) => Math.min(Math.max(0, v), most - side);
  return { x: within(x, width), y: within(y, height), side, tilt: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
