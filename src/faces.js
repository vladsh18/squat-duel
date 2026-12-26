// Finds one face in a square picture and turns it into 128 numbers that are
// close together for the same person. The models are YuNet and SFace.
export const VIEW = 640;                  // side of the square picture YuNet reads
const CHIP = 112;                         // side of the straightened face SFace reads
// where SFace expects both eyes, the nose and both mouth corners
const PLACES = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];

// YuNet looks at three grid sizes; every cell offers one face.
function* offers(out, least){
  for (const cell of [8, 16, 32]){
    const [is, near, box, marks] = ['cls', 'obj', 'bbox', 'kps'].map(k => out[`${k}_${cell}`].data), across = VIEW / cell;
    for (let i = 0; i < is.length; i++){
      const sure = Math.sqrt(Math.min(1, Math.max(0, is[i])) * Math.min(1, Math.max(0, near[i])));
      if (sure < least) continue;
      const col = i % across, row = Math.floor(i / across), [dx, dy, w, h] = box.subarray(i * 4, i * 4 + 4);
      const wide = Math.exp(w) * cell, high = Math.exp(h) * cell;
      yield { sure, x: (col + dx) * cell - wide / 2, y: (row + dy) * cell - high / 2, wide, high,
        marks: PLACES.map((_, k) => [(col + marks[i * 10 + k * 2]) * cell, (row + marks[i * 10 + k * 2 + 1]) * cell]) };
    }
  }
}
// The surest first, each face once: neighbouring cells often offer the same one.
export function everyFace(out, least = 0.6){
  const same = (a, b) => Math.abs(a.x + a.wide / 2 - b.x - b.wide / 2) < (a.wide + b.wide) / 4
                      && Math.abs(a.y + a.high / 2 - b.y - b.high / 2) < (a.high + b.high) / 4;
  return [...offers(out, least)].sort((a, b) => b.sure - a.sure).reduce((kept, f) => kept.some(k => same(k, f)) ? kept : [...kept, f], []);
}
export const strongestFace = (out, least) => everyFace(out, least)[0] ?? null;

// The turn, scale and shift from SFace's places to the found marks. Like OpenCV,
// it finds the best move from the marks to the places and reverses it; fitting the
// other way round gives a slightly different size, and noticeably worse matches.
export function fit(marks){
  const mean = list => [0, 1].map(k => list.reduce((s, p) => s + p[k], 0) / list.length);
  const from = mean(PLACES), to = mean(marks);
  let a = 0, b = 0, size = 0;
  PLACES.forEach((p, i) => {
    const [px, py] = [p[0] - from[0], p[1] - from[1]], [qx, qy] = [marks[i][0] - to[0], marks[i][1] - to[1]];
    a += px * qx + py * qy; b += px * qy - py * qx; size += qx * qx + qy * qy;
  });
  const scale = size / (a * a + b * b);
  a *= scale; b *= scale;
  return { a, b, x: to[0] - a * from[0] + b * from[1], y: to[1] - b * from[0] - a * from[1] };
}

// pixels: RGBA. Returns numbers per colour, one colour after the other.
export function planes(pixels, order){
  const n = pixels.length / 4, out = new Float32Array(n * 3);
  order.forEach((channel, c) => { for (let i = 0; i < n; i++) out[c * n + i] = pixels[i * 4 + channel]; });
  return out;
}
function straighten(pixels, m){
  const out = new Float32Array(3 * CHIP * CHIP);
  for (let v = 0; v < CHIP; v++) for (let u = 0; u < CHIP; u++){
    const x = m.a * u - m.b * v + m.x, y = m.b * u + m.a * v + m.y, x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 + 1 >= VIEW || y0 + 1 >= VIEW) continue;
    const fx = x - x0, fy = y - y0, at = (y0 * VIEW + x0) * 4, below = at + VIEW * 4;
    for (let c = 0; c < 3; c++)
      out[c * CHIP * CHIP + v * CHIP + u] = (pixels[at + c] * (1 - fx) + pixels[at + 4 + c] * fx) * (1 - fy)
                                          + (pixels[below + c] * (1 - fx) + pixels[below + 4 + c] * fx) * fy;
  }
  return out;
}

export class FaceReader {
  static async load(ort, read){
    const r = new FaceReader();
    r.ort = ort;
    [r.finder, r.reader] = await Promise.all(['face_detection_yunet_2023mar.onnx', 'sface.onnx']
      .map(async name => ort.InferenceSession.create(await read(name))));
    return r;
  }
  // Everyone in a VIEW x VIEW picture. pixels: RGBA
  async find(pixels){
    return everyFace(await this.finder.run({
      input: new this.ort.Tensor('float32', planes(pixels, [2, 1, 0]), [1, 3, VIEW, VIEW]) }));
  }
  // pixels: RGBA of a VIEW x VIEW picture with one head in it. Null when there is no clear face.
  async look(pixels){
    const [face] = await this.find(pixels);
    if (!face) return null;
    const { fc1 } = await this.reader.run({
      data: new this.ort.Tensor('float32', straighten(pixels, fit(face.marks)), [1, 3, CHIP, CHIP]) });
    const size = Math.hypot(...fc1.data);
    return { ...face, vector: Array.from(fc1.data, v => Math.round(v / size * 1e4) / 1e4) };
  }
}
