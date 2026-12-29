import test from 'node:test';
import assert from 'node:assert/strict';
import { createScene } from '../game/audio.mjs';
import { createCascade, startRun, selectSite } from '../game/cascade.mjs';
import { incident } from '../game/shift.mjs';

// Keep the signal paths and scheduled starts, not a second audio renderer.
function studio() {
  const starts=[];
  const param=()=>({setTargetAtTime(v){this.value=v},setValueAtTime(){},linearRampToValueAtTime(){},
    exponentialRampToValueAtTime(){},cancelScheduledValues(){},setValueCurveAtTime(){}});
  const node=()=>({connect(target){this.out??=target;return target},disconnect(){}});
  const source=()=>({...node(),frequency:param(),playbackRate:param(),start(){starts.push(this)},stop(){this.finite=true}});
  const ctx={currentTime:0,sampleRate:8000,destination:node(),async resume(){},async suspend(){},
    createBuffer:(_,length,rate)=>({duration:length/rate,getChannelData:()=>new Float32Array(length)}),
    createWaveShaper:node,createConvolver:node,createOscillator:source,createBufferSource:source,
    createGain:()=>({...node(),gain:param()}),createStereoPanner:()=>({...node(),pan:param()}),
    createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),createDelay:()=>({...node(),delayTime:param()})};
  const scene=createScene(ctx), state=createCascade(false,()=>.33);
  startRun(state);
  state.plant.role='partner';
  selectSite(state,2);
  state.player=60;
  state.hero.yaw=0;
  function frame(pose) {
    starts.length=0;
    const t=ctx.currentTime+=.01;
    state.partner=Object.freeze({t,clock:t,event:0,player:-120,lane:64,hero:{free:true},
      phase:'walk',step:0,progress:0,wet:0,...pose});
    scene.update(state,incident(state),t,.01);
    return starts.filter(x=>x.finite);
  }
  return {state,scene,frame};
}

function panOf(node) {
  while(node&&!node.pan)node=node.out;
  return node?.pan.value;
}

test('recorded heels follow the moving lead, not the selected power cabinet or a stationary pivot',()=>{
  const {state,frame}=studio();
  const walk=(beat,pace=1)=>frame({footing:[beat,pace,-2,1,0,.02,0,-1.8,1,0,0,0]});
  walk(.98);
  const left=walk(1.02);
  assert.ok(left.length&&left.every(s=>panOf(s)<0));
  assert.equal(walk(1.02).length,0);
  state.hero.yaw=Math.PI;
  walk(1.98);
  const right=walk(2.02);
  assert.ok(right.length&&right.every(s=>panOf(s)>0));
  walk(2.98,0);
  assert.equal(walk(3.02,0).length,0);
  assert.equal(state.plant.time,0);
  assert.equal(state.history.length,0);
});

test('only forward valve and collar contacts sound, never event changes, holds, seeks or frozen frames',()=>{
  const {frame,state}=studio();
  const work=(progress,step=0,extra={})=>frame({phase:'work',progress,step,event:step,...extra});
  work(.17);
  assert.ok(work(.19).length);
  assert.equal(work(.19).length,0);
  assert.equal(work(.9).length,0);
  assert.equal(work(.21,1).length,0);
  const collar=work(.23,1);
  assert.ok(collar.length&&collar.every(s=>panOf(s)<0));
  work(.49,1);
  assert.equal(work(.51,1,{t:0,clock:0}).length,0);
  work(.73,1);
  state.frozen=true;
  assert.equal(work(.75,1).length,0);
  state.frozen=false;
  assert.equal(frame({phase:'repair',step:1,event:2}).length,0);
});

test('pause, mute and shift changes cannot replay a missed collar strike',()=>{
  function rejoin(action,progress) {
    const {frame,scene,state}=studio();
    const work=progress=>frame({phase:'work',step:1,event:1,progress});
    work(.7);
    work(.73);
    if(action==='swap')scene.changeShift(state);
    else {
      scene.gate(false,action==='mute');
      scene.gate(true);
    }
    return work(progress).length;
  }
  for(const action of ['pause','mute','swap'])
    assert.equal(rejoin(action,.75),rejoin(action,.73),action);
});
