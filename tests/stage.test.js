import test from 'node:test';
import assert from 'node:assert/strict';
import { Stage, instruction } from '../src/stage.js';
import { RULES } from '../src/squat-judge.js';
import { PALETTE } from '../src/palette.js';

function player(){
  return { wholeAt:100, seen:true, body:{ whole:true }, spot:{ state:'in' },
    judge:{ phase:'down', bottom:RULES.depth } };
}

test('lost overrides position even if tracking stalls, and clears on the first whole frame', () => {
  const p = player();
  p.spot = { state:'out', step:'left' };
  p.judge.bottom = RULES.deep + .01;
  assert.equal(instruction(p,499),'left');
  assert.equal(instruction(p,500),'lost');
  p.seen = false;
  assert.equal(instruction(p,600),'lost');
  p.seen = true;
  p.body.whole = false;
  assert.equal(instruction(p,620),'back');
  p.body.whole = true;
  p.wholeAt = 640;
  assert.equal(instruction(p,640),'left');
  p.spot.state = 'in';
  assert.equal(instruction(p,640),'deep');
});

test('both endpoints count as target depth and ascent remains latched until reset', () => {
  const p = player();
  for (const [depth,expected] of [[RULES.depth-.001,'lower'],[RULES.depth,'up'],
    [RULES.deep,'up'],[RULES.deep+.001,'deep']]){
    p.judge.bottom = depth;
    p.depth = RULES.stand+.02;
    assert.equal(instruction(p,100),expected);
  }
  p.judge.phase = 'wait';
  assert.equal(instruction(p,100),'up');
  p.judge.phase = 'up';
  assert.equal(instruction(p,100),'lower');
});

const SIZES = [[1366,768],[1728,969],[1920,1080],[390,844]];
// Paints without a browser and returns where the two gauges were drawn.
async function painter(t, w, h){
  Object.assign(globalThis, { Path2D:class { arc(){} }, ResizeObserver:class { observe(){} }, matchMedia:() => ({ matches:true }) });
  t.after(() => { for (const key of ['Path2D','ResizeObserver','matchMedia']) delete globalThis[key]; });
  const { Stage } = await import('../src/stage.js');
  const u = w/(h>w ? 780 : 1000);
  let x, y, found;
  const ink = new Proxy({
    translate(dx,dy){ x=dx; y=dy; },
    roundRect(left,top,wide,tall){ if (wide===70) found.push({ left:x-35*u, right:x+35*u, top:y+top*u, bottom:y+(top+tall)*u }); },
  }, { get:(obj,key) => obj[key] ?? (()=>{}) });
  const stage = new Stage({ clientWidth:w, clientHeight:h, getContext:()=>ink }, { videoWidth:1280, videoHeight:720 });
  stage.measure();
  return (players,now) => { found = []; stage.paint(players,now,{ phase:'PLAY' }); return found; };
}
async function pair(left){
  return [PALETTE.blue, PALETTE.yellow].map((look,seat) => {
    const across = seat ? 1-left : left;
    const points = Array.from({length:33},(_,i) => ({ x:1-across+(i%2 ? .048 : -.048), y:i<11 ? .18 : i<27 ? .55 : .92 }));
    return { ...player(), seat, look, points, depth:0, wholeAt:1e9, inPlace:()=>true,
      body:{ whole:true, across, hips:{ y:.55 } }, spot:{ state:'in', home:{ x:(.5-across)*16/9, y:.92, size:.6 } } };
  });
}

test('the gauge clears hands, heads, feet and the middle line at all four sizes', async t => {
  for (const [w,h] of SIZES) for (const left of [.05,.25,.44]){
    const wide = Math.min(w,h*16/9), tall = wide*9/16, players = await pair(left);
    const gauges = (await painter(t,w,h))(players,0);
    assert.equal(gauges.length,2);
    gauges.forEach((g,i) => {
      assert.ok(g.left>=w*i/2 && g.right<=w*(i+1)/2 && g.top>0 && g.bottom<h);
      for (const p of players) p.points.forEach((q,k) => {
        if (k>=11 && k<15 || k>=23 && k<27) return;
        const x = w/2+(.5-q.x)*wide, y = h/2+(q.y-.5)*tall;
        assert.ok(x<g.left || x>g.right || y<g.top || y>g.bottom, `${w}x${h} at ${left}: point ${k} is covered`);
      });
    });
  }
});

test('the gauge stays put through a squat and when a hand passes, and moves only if blocked while standing', async t => {
  const paint = await painter(t,1366,768), players = await pair(.25), [p] = players;
  const first = paint(players,0)[0], hand = p.points[15], rest = { ...hand };
  p.body.hips.y = .75; p.depth = .9;                                          // down
  assert.deepEqual(paint(players,30)[0],first);
  Object.assign(hand,{ x:1-(first.left+first.right)/2/1366, y:.6 });          // hand held over it
  for (let now=60; now<1500; now+=30) assert.deepEqual(paint(players,now)[0],first);
  Object.assign(hand,rest); p.body.hips.y = .55; p.depth = 0; paint(players,1500);
  Object.assign(hand,{ x:1-(first.left+first.right)/2/1366, y:.6 });
  assert.equal(paint(players,1800)[0].left,first.left);
  assert.notEqual(paint(players,2200)[0].left,first.left);
});

test('asking whether the camera has a picture does not change the size of the picture', () => {
  const stage = Object.assign(Object.create(Stage.prototype), { fit: 1, framed: 5000, high: false, video: { videoWidth: 1280, videoHeight: 720 } });
  assert.equal(stage.frame(), true);
  assert.deepEqual([stage.fit, stage.framed, stage.high], [1, 5000, false]);
});
