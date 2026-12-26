// Builds MediaPipe-style world landmarks (metres, y pointing down) for a
// simple body, seen by a camera pitched down by `tilt` degrees.
const rad = d => d * Math.PI / 180;

export function body({ depth = 0, lean = 0, tilt = 0, size = 1, thigh = 0.42,
                       shin = 0.42, torso = 0.5, kneeUp = false } = {}){
  const L = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.95 }));
  const t = rad(tilt);
  // true space: Y is up, Z points towards the camera
  const set = (i, x, Y, Z) => {
    L[i] = { x: x * size, y: -(Y * Math.cos(t) - Z * Math.sin(t)) * size,
             z: -(Y * Math.sin(t) + Z * Math.cos(t)) * size, visibility: 0.95 };
  };
  const shinTilt = rad(25) * Math.min(1, depth);
  const kneeY = shin * Math.cos(shinTilt), kneeZ = shin * Math.sin(shinTilt);
  const up = thigh * (1 - depth);                       // hip height above knee
  const back = Math.sqrt(Math.max(0, thigh ** 2 - up ** 2));
  const hipY = kneeY + up, hipZ = kneeZ - back;
  for (const [hip, knee, ankle, x] of [[23, 25, 27, 0.1], [24, 26, 28, -0.1]]){
    set(hip, x, hipY, hipZ); set(knee, x, kneeY, kneeZ); set(ankle, x, 0, 0);
  }
  if (kneeUp){ set(25, 0.1, hipY, hipZ + thigh); set(27, 0.1, hipY - shin, hipZ + thigh); }
  const a = rad(lean);
  for (const [i, x] of [[11, 0.18], [12, -0.18]])
    set(i, x, hipY + torso * Math.cos(a), hipZ + torso * Math.sin(a));
  return L;
}
