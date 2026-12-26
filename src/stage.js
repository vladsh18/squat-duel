// Everything drawn over the camera picture. Reads the players, changes nothing.
import { mountArt } from './art.js';
import { WORDS } from './words.js';
import { RULES } from './squat-judge.js';
import { SPOT } from './foot-spot.js';
import { POINT } from './people.js';

const INK = '#101d46';
const WARN = '#ffffff';
const HEADROOM = .2;             // nose above this part of the picture: the buttons would cover the head
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const seen = point => (point.visibility ?? 1) >= .2;
// limbs as chains of points, drawn in one go
const { leftShoulder, rightShoulder, leftElbow, rightElbow, leftWrist, rightWrist,
        leftHip, rightHip, leftKnee, rightKnee, leftAnkle, rightAnkle } = POINT;
const CHAINS = [[leftWrist, leftElbow, leftShoulder, rightShoulder, rightElbow, rightWrist],
                [leftShoulder, leftHip, leftKnee, leftAnkle], [rightShoulder, rightHip, rightKnee, rightAnkle], [leftHip, rightHip]];
const DOTS = [[8, [leftHip, rightHip, leftKnee, rightKnee]],
              [5, [leftShoulder, rightShoulder, leftElbow, rightElbow, leftWrist, rightWrist, leftAnkle, rightAnkle]]];

let ctx;                        // set by the Stage while it paints
const view = { w: 1, h: 1, left: 0, top: 0, wide: 1, tall: 1, aspect: 16 / 9,
  x: across => view.left + (1 - across) * view.wide,          // the picture is shown mirrored
  y: down => view.top + down * view.tall };

function box(x, y, w, h, color){
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(10, h / 2)); ctx.fill();
}

export class Stage {
  constructor(canvas, video){
    if (canvas.ownerDocument){
      mountArt();
      this.labels = [0,1].map(i => ({
        sign:document.getElementById('setup'+(i+1)), card:document.getElementById('face'+(i+1))
      }));
      contact = contactShadow(canvas.ownerDocument);
    }
    rim = new Path2D('M-1 0 A1 .31 0 0 0 1 0');
    rear = new Path2D('M-1 0 A1 .31 0 0 1 1 0');
    burst = new Path2D('M-1.1 -.12 L-1.53 -.5 M-1.22 .05 L-1.73 .07 M1.1 -.12 L1.53 -.5 M1.22 .05 L1.73 .07');
    plusOne = new Path2D('M-29 0H-1M-15 -14V14M8 -10L21 -19V19');
    ring = new Path2D();
    ring.arc(0, 0, 1, 0, 2*Math.PI);
    stepArrow = new Path2D('M-.82 -.18 H.06 V-.46 L.83 0 .06 .46 V.18 H-.82 Z');
    reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.fit = 1; this.framed = 0; this.high = false;
    this.canvas = canvas; this.video = video; this.ink = canvas.getContext('2d', { alpha: false });
    new ResizeObserver(() => this.measure()).observe(canvas);
  }
  measure(){
    const sharp = Math.min(2, globalThis.devicePixelRatio || 1), { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.canvas.width = w * sharp; this.canvas.height = h * sharp;
    this.ink.scale(sharp, sharp);
    view.w = w; view.h = h; gauges = new WeakMap();
    numberFont = `900 ${Math.min(w*.19,h*.29)}px system-ui`;
  }
  // Fits the whole camera picture on the screen. False until the camera delivers one.
  frame(phase){
    const { videoWidth: w, videoHeight: h } = this.video;
    if (!w) return false;
    view.aspect = w / h;
    const cards = ['SETUP', 'WHO', 'READY'].includes(phase), wide = view.w > view.h;
    const room = view.h * (cards && !wide ? .32 : this.fit);
    view.wide = Math.min(view.w, room * view.aspect); view.tall = view.wide / view.aspect;
    view.left = (view.w - view.wide) / 2;
    view.top = wide ? view.h - room + (room - view.tall) / 2 : (view.h - view.tall) / 2;
    return true;
  }
  // On desktop every phase uses the same full-size mirror. Only when someone's head
  // reaches the row of buttons does the picture glide down to make room for it.
  makeRoom(phase, players, now){
    this.high = view.w > view.h && ['SETUP', 'WHO', 'READY', 'COLORS'].includes(phase) &&
      (this.high || players.some(p => p.seen && p.points[POINT.nose].y < HEADROOM));
    const goal = this.high ? .85 : 1, ease = reduceMotion.matches ? 1 : 1 - Math.exp(Math.min(0, this.framed - now) / 200);
    this.fit = Math.abs(goal - this.fit) < .001 ? goal : this.fit + (goal - this.fit) * ease;
    this.framed = now;
  }
  get aspect(){ return view.aspect; }
  across(p){ return view.x((p.points[POINT.leftShoulder].x + p.points[POINT.rightShoulder].x) / 2); }

  paint(players, now, { skeleton, phase, count }){
    ctx = this.ink;
    // A scored regulation tie is the only route into extra time.
    const extra = players[0].mainSquats > 0 && players[0].mainSquats === players[1].mainSquats;
    if (extra !== this.extra && this.canvas.ownerDocument){
      this.extra = extra;
      this.canvas.classList.toggle('extra', extra);
      document.getElementById('roundInfo').textContent = extra ? WORDS.extra[Number(document.documentElement.lang === 'he')] : '';
    }
    ctx.fillStyle = INK; ctx.fillRect(0, 0, view.w, view.h);
    this.makeRoom(phase, players, now);
    if (!this.frame(phase)) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(view.left, view.top, view.wide, view.tall); ctx.clip();
    ctx.save(); ctx.scale(-1, 1); ctx.drawImage(this.video, -view.left - view.wide, view.top, view.wide, view.tall); ctx.restore();
    drawHalves();
    for (const p of players){
      if (this.labels && view.w > view.h && ['SETUP', 'WHO', 'READY', 'PLAY'].includes(phase))
        placeLabels(this.labels[p.seat],p,phase);
      if (phase === 'SETUP') drawTarget(p, now);
      else if (p.spot) drawSpot(p, now, phase);
      if (skeleton && p.visible && p.inPlace(now)){ drawLimbs(p); drawDots(p); }
    }
    ctx.restore();
    if (phase === 'PLAY'){
      for (const p of players){
        const cue = instruction(p, now);
        if (p.seen && (cue === 'up' || cue === 'lower' || cue === 'deep'))
          drawGauge(p, players, cue, now);
        const v = spotVisuals.get(p.spot);
        if (v?.hit) drawPoint(p, players, v);
      }
    }
    if (count) drawCount(count, now, players);
    else lastBeat = 0;
  }
}

function drawHalves(){
  const gap = view.tall / 14, x = view.w / 2;
  for (let y = view.top + gap / 2; y < view.top + view.tall; y += gap){
    ctx.fillStyle = INK; ctx.fillRect(x-5,y-2,10,4);
    ctx.fillStyle = '#fff'; ctx.fillRect(x-4,y-1,8,2);
  }
}

function drawLimbs(p){
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const chain of CHAINS){
    let pen = false;
    for (const i of chain){
      const point = p.points[i];
      if (seen(point)) ctx[pen ? 'lineTo' : 'moveTo'](view.x(point.x), view.y(point.y));
      pen = seen(point);
    }
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}
function drawDots(p){
  ctx.save();
  ctx.fillStyle = p.look.main; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  const dotScale = Math.min(1, view.tall / 920);
  for (const [size, points] of DOTS) for (const i of points){
    const point = p.points[i];
    if (!seen(point)) continue;
    ctx.beginPath(); ctx.ellipse(view.x(point.x), view.y(point.y), size * dotScale, size * dotScale, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// Visual state belongs to this calibration only. Leave the scoring state untouched.
let ring, rim, rear, burst, plusOne, stepArrow, reduceMotion, contact;

// One small alpha falloff, stretched under both spots.
function contactShadow(doc){
  const tile = doc.createElement('canvas');
  tile.width = tile.height = 128;
  const ink = tile.getContext('2d');
  const shade = ink.createRadialGradient(64,64,0,64,64,64);
  shade.addColorStop(0,'#101d4600');
  shade.addColorStop(.6,'#101d4612');
  shade.addColorStop(.77,'#101d4678');
  shade.addColorStop(1,'#101d4600');
  ink.fillStyle = shade;
  ink.fillRect(0,0,128,128);
  return tile;
}
const spotVisuals = new WeakMap();
const stepAngles = { right:0, left:Math.PI, back:-Math.PI/2, closer:Math.PI/2 };

function freeSpotX(seat){
  return view.left + view.wide*(seat ? .75 : .25);
}

// Only write to the HUD on a change of lane or camera geometry.
function placeLabels(label,p,phase){
  const { sign, card } = label;
  const free = phase === 'SETUP' && !p.seen;
  const across = p.seen ? view.x(p.points[POINT.nose].x)/view.w : .5;
  const fromEdge = p.seat ? 1-across : across;
  // A little hysteresis keeps the cue still near the middle of a lane.
  const inner = fromEdge < (label.inner ? .26 : .23);
  if (inner !== label.inner){
    label.inner = inner;
    sign.classList.toggle('inside',inner);
    card.classList.toggle('inside',inner);
  }
  if (free !== label.free){
    label.free = free;
    sign.classList.toggle('vacant',free);
  }
  if (free && (label.width !== view.wide || label.height !== view.tall)){
    label.width = view.wide; label.height = view.tall;
    sign.style.setProperty('--target-x',(freeSpotX(p.seat)-view.w/2)+'px');
    sign.style.setProperty('--target-y',(view.y(.9)-view.h/2-view.wide*.052)+'px');
  }
  if (phase === 'PLAY') return;
  // A tall player may reach the top row. Move the card beside the head.
  const low = p.seen && view.y(p.points[POINT.nose].y) < view.h*(label.low ? .24 : .21);
  if (label.low !== low){
    label.low = low;
    card.classList.toggle('beside',low);
    sign.classList.toggle('beside',low);
  }
}

// Shows where to stand, then slides under the feet of whoever took the place.
const targets = new WeakMap();
function drawTarget(p, now){
  const at = p.inPlace(now) && p.body, r = at ? SPOT.ring*at.foot.size*view.tall : view.wide*.078;
  const goal = [at ? view.x(at.foot.x/view.aspect+.5) : freeSpotX(p.seat),
    at ? Math.min(view.y(at.foot.y)+r*.2, view.y(1)-r*.45) : view.y(.9), r];
  const v = targets.get(p) ?? { time:now, now:goal };
  const ease = reduceMotion.matches ? 1 : 1-Math.exp((v.time-now)/80);
  targets.set(p,v); v.time = now;
  v.now = v.now.map((n,i) => n+(goal[i]-n)*ease);
  floor(p,v.now[0],v.now[1],v.now[2],now,at ? 'occupied' : 'free');
}

function stroke(path, color, width){
  ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(path);
}

// Unit radius in floor coordinates. Leave the back open behind the ankles.
function floor(p,x,y,r,now,state,hit=0){
  const free = state === 'free', locked = state === 'in';
  const idle = reduceMotion.matches ? 0 : Math.sin(now*.0024);
  const opacity = ctx.globalAlpha;
  const color = p.look.main;
  ctx.save();
  ctx.translate(x,y); ctx.scale(r,r);
  ctx.lineCap = 'round';
  ctx.save();
  if (contact) ctx.drawImage(contact,-1.26,-.35,2.52,.82);
  ctx.scale(.98,.3);
  ctx.fillStyle = color; ctx.globalAlpha = opacity*(.12 + idle*.035); ctx.fill(ring);
  ctx.restore();
  ctx.globalAlpha = opacity*(free ? .95 : .36);
  if (free) ctx.setLineDash(freeDash);
  stroke(rear,INK,.065); stroke(rear,color,.035);
  ctx.globalAlpha = opacity;
  ctx.save(); ctx.translate(0,.044); stroke(rim,INK,.107); ctx.restore();
  stroke(rim,INK,.115);
  stroke(rim,color,free ? .05+idle*.013 : .075+idle*.009);
  if (locked){
    ctx.save(); ctx.scale(.85,.63); stroke(rim,INK,.16); stroke(rim,'white',.092); ctx.restore();
  }
  if (hit){
    const travel = reduceMotion.matches ? .42 : 1-hit;
    ctx.globalAlpha = reduceMotion.matches ? 1 : Math.min(1,hit*3);
    ctx.scale(1+travel*.32,1+travel*.24);
    stroke(burst,INK,.21); stroke(burst,color,.15);
    stroke(rim,color,.09);
  }
  ctx.restore();
}
const freeDash = [.38,.18];

// The phone has a dedicated landing area under each spot. On a wide
// screen try both sides of the shins, leaving the score as fallback.
function drawPoint(p,players,v){
  const phone = view.h > view.w && view.top > view.h*.23;
  const u = phone ? view.w/325 : Math.min(view.w/1000,view.h/560)*1.55;
  const rise = reduceMotion.matches ? .5 : 1-v.hit*v.hit;
  const y = phone ? view.y(1)+u*(67-rise*12) : v.y-v.r*.7-u*(30+rise*32);
  if (y < 110*u) return;
  const g = gauges.get(p.spot);
  for (let side=-1; side<=1; side+=2){
    const x = phone ? view.w*(.25+.5*p.seat) : v.x+side*(v.r+50*u);
    if (x < view.w*p.seat/2+46*u || x > view.w*(p.seat+1)/2-46*u ||
        (g && Math.abs(x-g.x)<44*u+35*g.unit && y-34*u<g.top+g.height+BELOW*g.unit) ||
        (!phone && !clearAt(players,x,y,34*u,u/1.55,44*u))) continue;
    ctx.save(); ctx.translate(x,y); ctx.scale(u,u);
    ctx.lineJoin = 'round';
    box(-44,-34,88,68,INK);
    box(-40,-30,80,60,p.look.main);
    stroke(plusOne,INK,10);
    ctx.restore();
    break;
  }
}

function drawSpot(p, now, phase){
  const { home, state, step } = p.spot;
  const body = home.size * view.tall;
  const x = view.x(home.x / view.aspect + .5);
  const r = SPOT.ring * body, ry = r * .34;
  const unit = Math.min(view.w / 1000, view.h / 560);
  const bottom = view.y(1) - 2*unit;
  const y = Math.min(view.y(home.y) + body * .05, bottom - r*.43);
  const active = state !== 'in', out = state === 'out';
  let v = spotVisuals.get(p.spot);
  if (!v){
    v = { time:now, step, arrow:0, drift:0, out:0, score:p.squats, at:-Infinity };
    spotVisuals.set(p.spot, v);
  }
  // Settle 95% in 150 ms, even if tracking slows the frame rate.
  const ease = reduceMotion.matches ? 1 : 1 - Math.exp((v.time - now) / 50);
  v.time = now;
  v.drift += (Number(active) - v.drift) * ease;
  v.out += (Number(out) - v.out) * ease;
  // Fade through a direction change without pointing through unrelated directions.
  if (step && (!v.step || reduceMotion.matches || v.arrow < .1)) v.step = step;
  const switching = step && step !== v.step;
  v.arrow += (Number(active && !switching) - v.arrow) * (switching ? ease*(2-ease) : ease);

  if (p.squats > v.score) v.at = now;
  v.score = p.squats;
  const absent = !p.inPlace(now) || !p.body?.whole;
  v.hit = phase === 'PLAY' && !absent && !out && !p.cue?.why && p.seen ? Math.max(0,1-(now-v.at)/690) : 0;
  v.x = x; v.y = y; v.r = r;
  ctx.save();
  if (phase === 'PAUSE' && !absent && !active) ctx.globalAlpha = .55;
  floor(p,x,y,r,now,absent ? 'free' : state,v.hit);
  ctx.translate(x,y);
  ctx.lineJoin = 'round';
  if (v.drift > .01){
    ctx.globalAlpha = v.drift;
    ctx.save(); ctx.scale(r,r);
    stroke(rim,WARN,.07);
    if (v.out > .01){
      ctx.globalAlpha = v.out;
      ctx.translate(0,-.15);
      stroke(rim,INK,.12); stroke(rim,WARN,.065);
    }
    ctx.restore();
  }

  if (v.arrow > .01 && v.step && !absent){
    // Foreshorten across the floor, keeping the vertical arrowhead wide.
    const vertical = v.step === 'back' || v.step === 'closer';
    const scale = .8 + .2*v.out;
    ctx.scale(r*scale, ry*scale);
    ctx.rotate(stepAngles[v.step]);
    ctx.scale(1, vertical ? .95 : 1.5);
    ctx.lineJoin = 'round';
    ctx.lineWidth = .11;
    ctx.globalAlpha = v.arrow;
    ctx.strokeStyle = p.look.shade;
    ctx.stroke(stepArrow);
    ctx.fillStyle = p.look.pale;
    ctx.fill(stepArrow);
    ctx.globalAlpha = v.arrow * v.out;
    ctx.fillStyle = WARN;
    ctx.fill(stepArrow);
  }
  ctx.restore();
}

// A reached target stays reached through ascent, even above the band.
export function instruction(p, now){
  if (p.seen && !p.body.whole) return 'back';
  if (now - p.wholeAt >= 400) return 'lost';
  if (p.spot?.state === 'out') return p.spot.step;
  if (p.judge.phase === 'wait') return 'up';
  if (p.judge.phase !== 'down') return 'lower';
  if (p.judge.bottom > RULES.deep) return 'deep';
  return p.judge.bottom >= RULES.depth ? 'up' : 'lower';
}

// The gauge stands still beside the player, so the eyes have one place to rest. It starts at their standing
// hip height and is as long as their thigh: the marker comes down together with the hips.
const SPAN = RULES.deep+.22, ABOVE = 94, BELOW = 17, MOVE_AFTER = 600;
let gauges = new WeakMap();
function gaugeFor(p, players, now, u){
  const { home } = p.spot, standing = p.depth <= RULES.stand;
  const reach = clamp(SPOT.thigh*home.size*view.tall, 85*u, 150*u), height = reach*SPAN;
  const top = clamp(view.y(p.body.hips.y), (95+ABOVE)*u, view.h-(75+BELOW)*u-height);
  let g = gauges.get(p.spot);
  if (!g) gauges.set(p.spot, g = { x:null, top, time:now, freeAt:now });
  if (standing) g.top += (top-g.top)*(1-Math.exp((g.time-now)/300));
  g.time = now; g.height = height;

  const free = x => clearAt(players, x, g.top+(height+(BELOW-ABOVE)*u)/2, (height+(ABOVE+BELOW)*u)/2, u);
  if (g.x !== null && free(g.x)) g.freeAt = now;
  // A hand passing by must not chase it away: it only moves when blocked for a while, and never during a squat.
  if (g.x === null || standing && now-g.freeAt > MOVE_AFTER){
    const hip = view.x(home.x/view.aspect+.5), low = view.w*p.seat/2+40*u, high = low+view.w/2-80*u;
    const offset = clamp(home.size*view.tall*.38, 105*u, 175*u), outside = p.seat ? 1 : -1;
    const slots = [0,20,40,60].flatMap(d => [outside,-outside].map(side => hip+side*(offset+d*u))).filter(x => x>=low && x<=high);
    g.x = slots.find(free) ?? g.x ?? slots[0] ?? (hip < (low+high)/2 ? high : low);
    g.freeAt = now;
  }
  return g;
}
// Face, hands and feet of both players stay uncovered.
function clearAt(players, x, y, half, u, halfWidth=35*u){
  for (const p of players){
    if (!p.seen) continue;
    for (let i=0; i<33; i++){
      if (i>=11 && i<15 || i>=23 && i<27) continue;
      const q = p.points[i], pad = (i<11 ? 45 : 22)*u;
      if (Math.abs(view.x(q.x)-x)<halfWidth+pad && Math.abs(view.y(q.y)-y)<half+pad) return false;
    }
  }
  return true;
}

function drawGauge(p, players, cue, now){
  const u = Math.min(view.w/(view.h>view.w ? 780 : 1000),view.h/560);
  const g = gaugeFor(p, players, now, u), height = g.height/u;
  g.unit = u;
  const over = cue === 'deep', down = cue === 'lower', reached = cue === 'up' && p.judge.phase === 'down';
  const start = height*RULES.depth/SPAN, end = height*RULES.deep/SPAN;
  ctx.save();
  ctx.translate(g.x,g.top); ctx.scale(u,u);
  box(-35,-ABOVE,70,ABOVE+BELOW+height,INK);
  ctx.save();
  ctx.translate(over ? 12 : 0,-52);
  ctx.rotate(down ? Math.PI/2 : -Math.PI/2);
  ctx.scale(42,over ? 37 : 48); ctx.fillStyle = reached ? p.look.main : WARN; ctx.fill(stepArrow);
  ctx.restore();
  if (over){
    ctx.strokeStyle = WARN; ctx.lineWidth = 5; ctx.beginPath();
    ctx.moveTo(-26,-61); ctx.lineTo(-8,-43); ctx.moveTo(-26,-43); ctx.lineTo(-8,-61); ctx.stroke();
  }
  // Offset the slider so neither the check nor the limit disappears.
  const color = p.look.main, mid = (start+end)/2;
  box(-26,-10,52,height+19,'#2a3e6a');
  box(-16,-5,8,height+10,INK);
  for (let i=1; i<5; i++) box(4,start*i/5,14,3,'#adbfdf');
  box(-2,start,30,end-start,reached ? color : '#fff');
  ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.beginPath();
  ctx.moveTo(5,mid); ctx.lineTo(11,mid+5); ctx.lineTo(21,mid-6); ctx.stroke();
  ctx.fillStyle = over ? WARN : '#adbfdf';
  ctx.fillRect(-23,end+3,46,5);
  ctx.fillRect(-23,end+11,46,3);
  const pos = height*clamp(p.depth/SPAN,0,1);
  box(-15,-4,6,pos+5,color);
  box(-33,pos-11,30,22,INK);
  box(-30,pos-8,24,16,over ? WARN : color);
  box(-25,pos-2,14,4,INK);
  ctx.restore();
}

let numberFont;
let lastBeat = 0, beatAt = 0;
function drawCount(n, now, players){
  if (n !== lastBeat){ beatAt = now; lastBeat = n; }
  const pulse = reduceMotion.matches ? 0 : Math.max(0,1-(now-beatAt)/320);
  const size = Math.min(view.w*.17,view.h*.25);
  ctx.save();
  ctx.translate(view.w/2,view.h*(view.h > view.w ? .25 : .5));
  const kick = 1+.16*pulse*pulse;
  ctx.scale(kick,kick);
  box(-.78*size,-.8*size,1.56*size,1.6*size,INK);
  for (let i=0; i<3; i++){
    const y = size*(.84+i*.145);
    const width = size*(.75-.09*i);
    box(-width-2,y,width,size*.115,i<n ? players[0].look.main : INK);
    box(2,y,width,size*.115,i<n ? players[1].look.main : INK);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.font = numberFont; ctx.fillText(n,0,0);
  ctx.restore();
}

