import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift } from '../game/shift.mjs';
import { createWorld } from '../game/world.mjs';

function worldFixture(t, width, height, panelBottom, dispatchTop) {
  const noop=()=>{};
  let camera;
  const context={
    save:noop, restore:noop, translate:noop, scale:noop, rotate:noop, transform:noop,
    beginPath:noop, closePath:noop, moveTo:noop, bezierCurveTo:noop, lineTo:noop,
    rect:noop, ellipse:noop, fill:noop, stroke:noop,
    createLinearGradient:()=>({addColorStop:noop}), fillRect:noop, drawImage:noop,
    setTransform(scale,b,c,d,left,top) { camera={scale,left,top}; },
  };
  const canvas={clientWidth:width,clientHeight:height,getContext:()=>context};
  globalThis.devicePixelRatio=1;
  globalThis.document={
    createElement:()=>({getContext:()=>context}),
    getElementById:id=>({getBoundingClientRect:()=>id==='dispatch'
      ? {top:dispatchTop,bottom:height} : {left:0,right:width,bottom:panelBottom}}),
  };
  t.after(()=>{ delete globalThis.document; delete globalThis.devicePixelRatio; });
  const world=createWorld(canvas,canvas);
  function tourCamera(station,zoom) {
    world.draw({...createShift(),station,zoom},0);
    return camera;
  }
  return {world,context,tourCamera};
}

test('reduced motion freezes coolant droplets in live and replay frames',t=>{
  const {world,context}=worldFixture(t,800,600,100,500);
  const state=createShift();
  function frame(time) {
    const ellipses=[];
    context.ellipse=(x,y)=>ellipses.push([x,y]);
    world.draw(state,time);
    return ellipses;
  }
  assert.notDeepEqual(frame(0),frame(200));
  state.reduced=true;
  assert.deepEqual(frame(0),frame(200));
  state.replaying=true;
  assert.deepEqual(frame(0),frame(200));
});

for (const [width,height,upper,lower] of [[390,844,212,700],[320,568,180,435],[667,375,115,272]]) {
  test(`tour equipment fits between controls at ${width}x${height}`,t=>{
    const {tourCamera:camera}=worldFixture(t,width,height,upper,lower);
    // Projected outer edges of the entrance, cooling plant and perimeter equipment.
    const edges=[[-567,-625,-167,-264],[-924,-493,-498,-14],[165,-628,743,-73]];
    for (const zoom of [.8,1]) {
      for (const station of [2,0,1]) {
        const [x1,y1,x2,y2]=edges[station];
        const {left,top,scale}=camera(station,zoom);
        assert.ok(scale>0);
        assert.ok(left+x1*scale>=0 && left+x2*scale<=width,`station ${station} clipped horizontally at ${zoom}`);
        assert.ok(top+y1*scale>=upper && top+y2*scale<=lower,`station ${station} behind controls at ${zoom}`);
      }
    }
    assert.ok(camera(2,1.6).scale>camera(2,1).scale);
  });
}
