import test from 'node:test';
import assert from 'node:assert/strict';
import { createScene } from '../game/audio.mjs';
import { reelMix } from '../game/reel.mjs';
import { advanceRelay } from '../game/relay.mjs';
import { createCascade, startRun, selectSite } from '../game/cascade.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { dragStroke, driveFor, driveStep, valveStops } from '../game/drive.mjs';
import { createFlow } from '../game/jet.mjs';
import { cutAt, returnAt } from '../game/squall.mjs';
import { createAisle, advanceAisle, radio } from '../game/long-aisle.mjs';

// Keep the signal paths and scheduled starts, not a second audio renderer.
function studio() {
  const starts=[];
  const param=()=>({setTargetAtTime(v){this.value=v},setValueAtTime(v){this.value=v},linearRampToValueAtTime(){},
    exponentialRampToValueAtTime(v){this.target=v},cancelScheduledValues(){},setValueCurveAtTime(){}});
  const node=()=>({connect(target){this.out??=target;return target},disconnect(){}});
  const source=()=>({...node(),frequency:param(),playbackRate:param(),start(){starts.push(this)},stop(){this.finite=true}});
  const ctx={currentTime:0,sampleRate:8000,destination:node(),async resume(){},async suspend(){},
    createBuffer:(_,length,rate)=>({duration:length/rate,getChannelData:()=>new Float32Array(length)}),
    createWaveShaper:node,createConvolver:node,createOscillator:source,createBufferSource:source,
    createGain:()=>({...node(),gain:param()}),createStereoPanner:()=>({...node(),pan:param()}),
    createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),createDelay:()=>({...node(),delayTime:param()})};
  const scene=createScene(ctx), state=createCascade(false,()=>.33);
  const band=hz=>starts.find(s=>s.out?.frequency?.value===hz)?.out;
  const hiss=band(3940),body=band(370),tyres=band(175).out.out;
  startRun(state);
  state.plant.role='partner';
  selectSite(state,2);
  state.player=60;
  state.hero.yaw=0;
  function render(subject,dt,event) {
    starts.length=0;
    const job=incident(subject);
    ctx.currentTime+=dt;
    if(event)scene.play(event,subject,job);
    scene.update(subject,job,ctx.currentTime,dt);
    return starts.filter(x=>x.finite);
  }
  function frame(pose) {
    const t=ctx.currentTime+.01;
    state.partner=Object.freeze({t,clock:t,event:0,player:-120,lane:64,hero:{free:true},
      phase:'walk',step:0,progress:0,wet:0,...pose});
    return render(state,.01);
  }
  return {state,scene,frame,render,hiss,body,tyres,ctx,starts};
}

test('reel audio keeps live wrong-tool cues across both partner contacts but ignores imported errors',()=>{
  for(const overlap of [false,true]) {
    const {state,ctx,starts}=studio(), mix=reelMix(ctx);
    state.phase='repair';
    Object.assign(state.plant,{next:0,finishAt:.03});
    const entry={type:'coolant',bay:0,errors:2,marks:{score:0}};
    state.leadTape={strokes:[],poses:[{t:0,player:50,lane:64,phase:'repair',step:0,hero:{free:false}}],
      events:[{at:.02,precise:true},{at:.03,precise:true,entry}]};
    function sample() {
      advanceRelay(state,.01);
      ctx.currentTime+=.01;
      starts.length=0;
      mix({state,job:incident(state),time:ctx.currentTime},.01);
      return starts.filter(s=>s.frequency.value===247).length;
    }
    assert.equal(sample(),0);
    state.errors++;
    assert.equal(sample(),1,'valve');
    if(overlap)state.errors++;
    assert.equal(sample(),overlap?1:0,'collar');
    assert.equal(sample(),0,'no repeat');
  }
});

test('the trolley coasts independently, scrubs once on a loaded turn and never rattles on rejoin',()=>{
  const {scene,render,tyres}=studio(),s=createShift();
  s.phase='walk';
  s.route='cart';
  s.speed=1;
  const h=s.hero={free:true,pushing:true,cartX:0,cartZ:2,cartYaw:0,cartVz:0,
    vx:0,vz:0,bodyYaw:0,yaw:0,hit:0};
  function roll(speed,turn=0) {
    h.cartVx=speed;
    h.cartX+=speed*.05;
    h.cartYaw+=turn;
    return render(s,.05).filter(source=>{
      for(let n=source;n;n=n.out)if(n===tyres.out)return true;
    });
  }
  assert.equal(roll(0).length,0);
  s.distance=48;
  assert.equal(roll(0).length,0);
  assert.equal(tyres.gain.value,0);
  s.speed=0;
  roll(.7);
  assert.ok(tyres.gain.value>0,'rolls after the boots stop');
  h.vx=.7;
  roll(.7,.06);
  assert.ok(roll(.7,.06).length);
  assert.equal(roll(.7,.06).length,0);
  Object.assign(h,{contact:'cart',hit:1,kick:.6});
  assert.ok(roll(.7).length);
  assert.equal(roll(.7).length,0);
  s.frozen=true;
  h.hit++;
  assert.equal(roll(.7,.3).length,0);
  assert.equal(tyres.gain.value,0);
  s.frozen=false;
  assert.equal(roll(.7).length,0);
  scene.gate(false,true);
  scene.gate(true);
  assert.equal(roll(.7).length,0);
  h.pushing=false;
  assert.equal(roll(0).length,0);
  assert.equal(tyres.gain.value,0);
});

function panOf(node) {
  while(node&&!node.pan)node=node.out;
  return node?.pan.value;
}

test('a live coworker has independent heel contacts, not a Relay tape or a second local gait',()=>{
  const {render}=studio(), s=createAisle('practice','fan');
  function step(beat) {
    s.partner.footing=[beat,1,17.9,1.4,0,.02,0,18.1,1.4,0,0,0];
    return render(s,.05);
  }
  s.hero.yaw=0;
  step(.94);
  const right=step(1.03);
  assert.ok(right.length&&right.every(node=>panOf(node)>0));
  assert.equal(step(1.03).length,0);
  s.hero.yaw=Math.PI;
  step(1.96);
  const left=step(2.03);
  assert.ok(left.length&&left.every(node=>panOf(node)<0));
});

test('the sound of B07 follows the partner closing the valve while the observer stands still',()=>{
  const {render,starts}=studio(), s=createAisle();
  render(s,.05);
  const spray=starts.find(n=>n.out?.frequency?.value===3470).out.out.out;
  const initial=spray.gain.value, location=s.player;
  assert.ok(initial>0);
  assert.ok(radio(s,'take','coolant'));
  let throttled=false;
  for (let i=0;i<400&&!s.aisle.tickets.coolant.done;i++) {
    advanceAisle(s,.05);
    render(s,.05);
    throttled||=spray.gain.value<initial*.7&&spray.gain.value>initial*.2;
  }
  assert.ok(throttled&&s.aisle.tickets.coolant.done);
  assert.equal(s.player,location);
  assert.equal(spray.gain.value,0);
});

test('boot and wheel splashes at the B07 edge follow the shared seal progress',()=>{
  function splashes(seal) {
    const {render}=studio(), s=createAisle('practice',seal?'coolant':'fan');
    if(seal)Object.assign(s.aisle.tickets.coolant,seal);
    const h=s.partner.hero;
    Object.assign(h,{pushing:true,cartZ:1.2,cartYaw:0,cartVx:3.1,vx:3.1});
    function cross(beat,x) {
      s.footing=[beat,1,.285,1.2,0,.02,0,.485,1.2,0,0,0];
      s.aisle.cart.x=h.cartX=x;
      return render(s,.02).some(n=>n.out.frequency?.target===3370);
    }
    cross(.94,.30);
    return {boot:cross(1.03,.362),wheel:cross(1.03,.424)};
  }
  assert.deepEqual(splashes({step:1,progress:.3}),{boot:true,wheel:true});
  assert.deepEqual(splashes({step:1,progress:.85}),{boot:false,wheel:false});
  assert.deepEqual(splashes(null),{boot:false,wheel:false});
});

test('a brisk partner cart knocks on a floor joint but never when rejoining or stationary',()=>{
  const {render,tyres}=studio(), s=createAisle('shortest');
  const h=s.partner.hero;
  Object.assign(h,{pushing:true,cartZ:2,cartYaw:0,cartVx:3.1,vx:3.1});
  function axle(x) {
    s.aisle.cart.x=h.cartX=x;
    return render(s,.02).filter(source=>{
      for(let n=source;n;n=n.out) if(n===tyres)return true;
    });
  }
  assert.equal(axle(.30).length,0);
  assert.equal(axle(.362).length,0);
  assert.ok(axle(.424).length,'the right casters have crossed the 600 mm seam');
  assert.equal(axle(.424).length,0);
  assert.equal(axle(7).length,0);
});

test('a transferred feed still runs on the inverter through a squall; only crossing the cut sounds thunder',()=>{
  const {state,render,scene}=studio();
  const p=state.plant;
  p.squall=true;
  p.sites[2].step=1;
  const sound=time=>{
    p.time=time;
    return render(state,.05).map(s=>s.out.frequency).filter(Boolean);
  };
  const thunder=notes=>notes.filter(n=>n.target===50).length;
  assert.equal(thunder(sound(cutAt-.05)),0);
  assert.equal(thunder(sound(cutAt)),1);
  assert.equal(thunder(sound(cutAt+.05)),0);
  scene.gate(false,true);
  scene.gate(true);
  assert.equal(thunder(sound(cutAt+.1)),0);
  scene.changeShift(state);
  const backup=sound(cutAt+1);
  assert.equal(thunder(backup),0);
  assert.ok(backup.some(n=>n.value===586),'inverter whine persists after B09');
  const back=sound(returnAt);
  assert.equal(thunder(back),0);
  assert.ok(back.some(n=>n.value===120),'line hum returns at the utility edge');
  assert.equal(thunder(sound(cutAt)),0,'seeking into a cut is not another strike');
});

test('a drop on the operator glasses taps once in the helmet, never on a frozen seek or after mute',()=>{
  const {render,scene}=studio(),s=createShift();
  s.visor=true;
  const wet=time=>{
    s.wash={bay:0,event:0,glass:[{time,x:.025,y:.003,lead:false}]};
    return render(s,.05).filter(n=>n.out.frequency?.target===2510);
  };
  render(s,.05);
  assert.equal(wet(.09).length,1);
  assert.equal(wet(.09).length,0);
  s.frozen=true;
  assert.equal(wet(.2).length,0);
  s.frozen=false;
  assert.equal(wet(.2).length,0);
  scene.gate(false,true);
  scene.gate(true);
  assert.equal(wet(.3).length,0);
});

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
  assert.ok(work(.33).some(s=>!s.buffer&&s.frequency.target==null),'a frame spanning both strokes still loads the stem');
  assert.equal(work(.9,0,{t:1,clock:1}).length,0);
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

// A clack has a fixed metal mode; drops sweep up in pitch.
const metal=n=>!n.buffer&&n.frequency.target==null;

for(const channel of ['live','Relay']) test(`one manual half-turn loads both valve teeth without a return (${channel})`,()=>{
  const {render,frame}=studio(), s=createShift(), drive=driveFor(incident(s),.16);
  function sample() {
    const pose={phase:'work',progress:driveStep(drive,.01),ratchet:drive.ratchet};
    return channel==='Relay'?frame(pose):render(Object.assign(s,pose),.01);
  }
  sample();
  dragStroke(drive,{},0,0,Math.PI);
  const sounds=sample(), rings=sounds.filter(metal);
  assert.equal(rings.length,2);
  assert.ok(rings[0].frequency.value>rings[1].frequency.value);
  assert.ok(!sounds.some(n=>n.out.frequency?.target>n.out.frequency?.value),'no rising pawl click');
  assert.equal(sample().length,0,'parked grip');
});

test('live tool contacts do not carry over a seek, freeze, mute or change of operation',()=>{
  const {render,scene,ctx}=studio(), s=createShift();
  function rings(progress) {
    s.progress=progress;
    return render(s,.01).filter(metal).length;
  }
  s.phase='work';
  rings(.16);
  ctx.currentTime+=.5;
  assert.equal(rings(.51),0,'seek');
  s.frozen=true;
  assert.equal(rings(.59),0,'frozen');
  s.frozen=false;
  assert.equal(rings(.59),0,'resume');
  scene.gate(false,true);
  scene.gate(true);
  assert.equal(rings(.73),0,'mute');
  s.step=1;
  assert.equal(rings(.75),0,'new tool');
  s.phase='repair';
  rings(0);
  s.phase='work';
  assert.equal(rings(.75),0,'entering work mid-stroke');
});

test('a held valve rings at each visible tooth, never at shaft wind-up or while parked',()=>{
  const {render}=studio(), s=createShift(), drive=driveFor(incident(s));
  s.phase='work';
  for(let i=0;i<115;i++) {
    drive.held=i<15||i>=35;
    const detent=drive.detent, before=s.progress;
    s.progress=driveStep(drive,.02);
    const sounds=render(s,.02,drive.detent!==detent?'detent':null);
    const rings=sounds.filter(metal);
    assert.equal(rings.length,valveStops.filter(m=>before<m&&s.progress>=m).length);
  }
  assert.ok(s.progress>valveStops.at(-1));
});

test('recorded teeth settle lower under load and the pawl catches only on return travel',()=>{
  const {frame}=studio();
  const work=progress=>frame({phase:'work',progress});
  let pitch=Infinity;
  for(const stop of valveStops) {
    work(stop-.01);
    const ring=work(stop+.01).find(s=>!s.buffer&&s.frequency.target==null);
    assert.ok(ring&&ring.frequency.value<pitch);
    pitch=ring.frequency.value;
    assert.equal(work(stop+.01).length,0);
    assert.equal(work(stop+.07).length,0);
    const pawl=work(stop+.09);
    assert.ok(pawl.length&&pawl.every(s=>s.buffer&&panOf(s)<0),'lighter return at the valve');
    assert.equal(work(stop+.09).length,0);
  }
});

test('a hand turn clicks the pawl on reversal, not at the automatic return marker or on a parked grip',()=>{
  const {frame}=studio();
  function grip(progress,angle,effort) {
    return frame({phase:'work',progress,ratchet:{travel:progress,angle,effort,closed:.4}});
  }
  grip(.31,-.17,.5);
  assert.equal(grip(.33,-.14,.5).length,0,'the hand did not reverse');
  const back=grip(.33,-.21,-.28);
  assert.ok(back.length>0&&back.every(s=>s.buffer&&panOf(s)<0),'no freewheel at the actual hand');
  assert.equal(grip(.33,-.25,-.28).length,0);
  assert.equal(grip(.33,-.25,-.28).length,0);
});

test('snugging the seal compresses the joint and rubs the lip before the collar clicks home',()=>{
  const {frame}=studio();
  const work=progress=>frame({phase:'work',step:1,event:1,progress});
  work(.49);
  const snug=work(.51);
  const bands=snug.map(s=>s.out.frequency).filter(Boolean);
  assert.ok(bands.some(n=>n.target<n.value)&&bands.some(n=>n.target>n.value));
  assert.ok(snug.every(s=>s.buffer&&panOf(s)<0));
  assert.equal(work(.51).length,0);
  work(.73);
  const seated=work(.75);
  assert.ok(seated.some(s=>!s.buffer&&s.frequency.target==null&&panOf(s)<0));
  assert.equal(work(.75).length,0);
});

test('the floor follows the last launched water; the isolated union drips only after it lands',()=>{
  const {render,body,hiss}=studio(), s=createShift(), stream=createFlow();
  s.phase='repair';
  const drips=[];
  for(let i=1;i<=56;i++) {
    if(i===6)s.step=1;
    if(i===41)Object.assign(s,{phase:'work',progress:.85});
    const floor=stream.update(i*.05,s.step?0:1,false,s,0);
    const head=stream.head.slice();
    const sounds=render(s,.05);
    assert.deepEqual(stream.head,head);
    assert.equal(hiss.out.out.gain.value,head[0]);
    assert.ok(Math.abs(body.out.out.gain.value-floor.speed)<1e-6);
    if(s.step&&sounds.some(n=>!n.buffer&&n.frequency.target))drips.push(i*.05);
  }
  assert.equal(drips.length,1);
  assert.ok(drips[0]>.5&&drips[0]<2);
});

test('a sustained hit softens the hiss and follows material without chattering or leaving a stale tail',()=>{
  const {render,body,hiss,scene}=studio(), s=createShift();
  createFlow().update(0,1,false,s,0);
  render(s,.01);
  const open=hiss.out.out.gain.value,floor=body.frequency.value;
  s.wash={bay:0,event:1,strike:{kind:'Shin',speed:1}};
  assert.ok(render(s,.04).length);
  assert.ok(hiss.out.out.gain.value<open&&body.frequency.value<floor);
  s.wash={bay:0,event:2,strike:{kind:'Boot',speed:1}};
  assert.equal(render(s,.04).length,0);
  assert.ok(body.frequency.value>floor);
  s.wash={bay:0,event:2,strike:null};
  render(s,.04);
  assert.equal(hiss.out.out.gain.value,open);
  assert.equal(body.frequency.value,floor);
  scene.changeShift(createShift());
  assert.equal(body.out.out.gain.value,0);
  assert.equal(hiss.out.out.gain.value,0);
});

test('muted, paused, frozen or replaced water contacts never turn into a fresh attack',()=>{
  for(const action of ['mute','pause','freeze','swap']) {
    const {scene,render}=studio(), s=createShift();
    createFlow().update(0,1,false,s,0);
    render(s,.01);
    if(action==='swap')scene.changeShift(s);
    else if(action==='freeze')s.frozen=true;
    else {
      scene.gate(false,action==='mute');
      scene.gate(true);
    }
    s.wash={bay:0,event:1,strike:{kind:'Shin',speed:1}};
    // Resuming can restart breathing, but never the water's pitched bead.
    const water=()=>render(s,.01).some(n=>!n.buffer&&n.frequency.target);
    assert.equal(water(),false,action);
    s.frozen=false;
    assert.equal(water(),false,action);
  }
});
