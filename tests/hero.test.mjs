import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { createRig } from '../game/rig.mjs';
import { takeControl, stepHero, engage, objective, followHero } from '../game/hero.mjs';
import { createShift, incident, respond, arrive } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { stopPatrol } from '../game/patrol.mjs';
import { lockBand } from '../game/instruments.mjs';
import { driveFor, driveStep, dragStroke } from '../game/drive.mjs';

function run(keys,seconds,rate=60) {
  const state=createShift();
  takeControl(state);
  for(const key of keys)state.hero.keys.add('Key'+key);
  for(let i=0;i<seconds*rate;i++)stepHero(state,incident(state),1/rate);
  return state;
}

test('the shared helmet anchor stays on the rig with or without a kit and direct input',()=>{
  const rig=createRig(new Scene());
  for(const direct of [false,true]){
    const s=createShift();
    if(direct)takeControl(s);
    for(const [index,route] of [[0,null],[1,'foot'],[1,'cart']]){
      Object.assign(s,{index,route});
      rig.update(s,incident(s),index,1/60);
      assert.ok(Math.hypot(rig.visor.x-s.player/60,rig.visor.z-s.lane/60)<.3);
      assert.ok(rig.visor.y>1.3&&rig.visor.y<1.9);
    }
  }
});

test('free movement is normalized and independent of display rate',()=>{
  const straight=run('W',1,30);
  const diagonal=run('WD',1,120);
  assert.ok(straight.hero.distance>1.4);
  assert.ok(Math.abs(diagonal.hero.distance-straight.hero.distance)<.001);
  assert.equal(straight.phase,'ready');
  assert.equal(straight.player,straight.hero.x*60);
});

test('held turns follow the same arc at 30 and 120 Hz',()=>{
  function arc(rate){
    const s=run('W',1);
    s.hero.keys.add('ArrowRight');
    for(let frame=0;frame<rate;frame++)stepHero(s,incident(s),1/rate);
    return s.hero;
  }
  const a=arc(30),b=arc(120);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.001);
});

test('crossing the leak earns the field sample, but not from the rear aisle',()=>{
  const s=run('W',1),job=incident(s);
  const initial=lockBand(s);
  assert.ok(!s.surveyed);
  stepHero(s,job,1);
  assert.ok(s.surveyed);
  assert.ok(lockBand(s).start<initial.start);
  assert.ok(!s.traced);
  const rear=run('W',1);
  rear.hero.z=-2;
  stepHero(rear,job,1);
  assert.ok(!rear.surveyed);
});

test('approach guidance distinguishes an obstructed rear approach from a lateral correction',()=>{
  const s=run('',0),job=incident(s);
  Object.assign(s.hero,{x:.4,z:-2,yaw:Math.PI});
  assert.equal(objective(s,job).direction,'Circle to front');
  Object.assign(s.hero,{x:.8,z:.73,yaw:0});
  assert.equal(objective(s,job).direction,'Step left');
  s.hero.x=0;
  assert.equal(objective(s,job).direction,'Step right');
  Object.assign(s.hero,{x:.4,z:1.1});
  assert.equal(objective(s,job).direction,'Step closer');
});

test('the leak bearing follows each cabinet, head turn and aisle change',()=>{
  const s=run('',0);
  for(const bay of [-3,0,1]){
    s.jobs=[['coolant',bay]];
    const job=incident(s);
    Object.assign(s.hero,{x:bay*.8+.4,z:1.9,yaw:0});
    stepHero(s,job,0);
    assert.equal(s.hero.front,1);
    s.hero.yaw=Math.PI;
    stepHero(s,job,0);
    assert.equal(s.hero.front,-1);
    assert.equal(s.hero.occluded,false);
    s.hero.z=-1.9;
    stepHero(s,job,0);
    assert.equal(s.hero.occluded,true);
    assert.equal(s.hero.front,1);
  }
});

test('direct seal grip responds to compression, not rotation',()=>{
  const drive=driveFor({solution:'Fit seal'},true);
  for(let i=0;i<5;i++)driveStep(drive,.1);
  const start=drive.travel;
  dragStroke(drive,{},0,0,Math.PI);
  driveStep(drive,.1);
  assert.equal(drive.travel,start);
  dragStroke(drive,{},0,.06,0);
  driveStep(drive,.1);
  assert.ok(drive.travel>start);
});

test('a long frame slides along the cabinet and cannot cross the wall',()=>{
  const state=run('WA',2,1);
  assert.ok(state.hero.z>=.72&&state.hero.z<.74);
  assert.ok(state.hero.x>0);
  stepHero(state,incident(state),10);
  assert.ok(state.hero.x<=8.69);
  stopPatrol(state.hero);
  const x=state.player;
  stepHero(state,incident(state),1);
  assert.equal(state.player,x);
});

test('passing, wrong side, wrong heading and repeated engagement never bill a second route',()=>{
  const state=createShift(true,true,()=>.99);
  takeControl(state);
  const job=incident(state);
  respond(state,'dispatch');
  respond(state,'foot');
  arrive(state);
  assert.equal(engage(state),false);
  Object.assign(state.hero,{x:.4,z:-1.7,yaw:Math.PI});
  assert.equal(engage(state),false);
  state.hero.z=.8;
  assert.equal(engage(state),false);
  state.hero.yaw=0;
  stepHero(state,job,.1);
  assert.equal(state.phase,'walk');
  assert.ok(engage(state));
  respond(state,job.solution);
  arrive(state);
  state.hero.keys.add('KeyS');
  stepHero(state,incident(state),.1);
  assert.equal(state.phase,'walk');
  assert.ok(engage(state));
  assert.equal(state.step,1);
  assert.equal(state.energy,29);
});

test('cart kit requires collection, fire requires the exit and permits escape from a new cordon',()=>{
  const s=createShift(true,true,()=>.99);
  takeControl(s);
  s.index=1;
  respond(s,'dispatch');
  respond(s,'cart');
  assert.equal(engage(s),false);
  s.hero.yaw=-Math.PI;
  assert.ok(engage(s));
  assert.equal(s.phase,'walk');
  assert.equal(s.energy,29);
  assert.equal(s.cartCharges,1);
  s.index=3;
  const job=incident(s);
  assert.equal(job.type,'fire');
  Object.assign(s.hero,{x:job.bay*.8+.4,z:.8,yaw:0});
  assert.ok(!objective(s,job).ready);
  s.hero.keys.add('KeyS');
  stepHero(s,job,1.5);
  assert.ok(s.hero.z>2.22);
  s.hero.keys.clear();
  s.hero.keys.add('KeyW');
  stepHero(s,job,2);
  assert.ok(s.hero.z>=2.22);
  Object.assign(s.hero,{x:-5.93,z:1.09});
  assert.ok(engage(s));
});

test('helmet switch leaves body and budget intact; replay seeks the detour without aliasing input',()=>{
  const s=run('W',1);
  const recorder=flightRecorder(),cam=new PerspectiveCamera(),eye=new Vector3(s.hero.x,1.6,s.hero.z);
  recorder.remember(s,0);
  const before=structuredClone(s);
  followHero(cam,s,incident(s),eye,.1);
  assert.ok(cam.position.x<eye.x);
  s.visor=true;
  followHero(cam,s,incident(s),eye,.1);
  assert.ok(cam.position.equals(eye));
  assert.deepEqual(s,{...before,visor:true});
  stepHero(s,incident(s),1);
  recorder.remember(s,1);
  s.hero.keys.clear();
  s.hero.keys.add('KeyS');
  stepHero(s,incident(s),1);
  recorder.remember(s,2);
  recorder.open(false);
  recorder.seek(1);
  const frame=recorder.sample().state;
  assert.ok(frame.hero.x>s.hero.x+1);
  frame.hero.keys.clear();
  assert.ok(s.hero.keys.has('KeyS'));
  recorder.seek(0);
  assert.deepEqual(recorder.sample().state.hero,before.hero);
});
