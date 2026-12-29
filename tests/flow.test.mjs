import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene } from 'three';
import { createFlow, createJet } from '../game/jet.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { createRig } from '../game/rig.mjs';
import { createIncidents } from '../game/incidents.mjs';
import { enableHero } from '../game/hero.mjs';

test('scrubbing a closing jet restores launch samples without draining the live tail',()=>{
  const parent=new Group(),jet=createJet(parent,{value:0},false);
  const head=()=>parent.children[0].material.uniforms.head.value;
  const state=createShift(),recorder=flightRecorder();
  jet.update(0,1,state,-3);
  jet.update(.1,1,state,-3);
  jet.update(.1,.25,state,1);
  recorder.remember(state,.1);
  const impact=jet.update(.15,0,state,-3);
  const halfway=head().slice();
  jet.update(.2,0,state,-3);
  const live=head().slice();
  jet.update(.2,.25,state,1);
  recorder.remember(state,.2);
  recorder.open(false);
  const seek=cursor=>{
    recorder.seek(cursor);
    const shot=recorder.sample();
    return jet.update(shot.time,0,shot.state,-3);
  };
  seek(.1);
  assert.deepEqual(head(),live);
  assert.deepEqual(seek(.05),impact);
  assert.deepEqual(head(),halfway);
  head().fill(0);
  jet.update(.15,0,recorder.sample().state,1);
  assert.equal(jet.at(.1),.25);
  seek(0);
  assert.equal(jet.at(0),1);
  seek(.05);
  assert.deepEqual(head(),halfway);
  jet.update(.2,0,state,-3);
  assert.deepEqual(head(),live);
  assert.equal(jet.update(.25,0,state,-3).speed,1);
});

test('launched coolant continues to hit the floor after the valve is shut',()=>{
  const stream=createFlow();
  const open=stream.update(0,1);
  assert.ok(Math.abs(.46+.44*open.age-4.905*open.age**2)<.0001);
  const closing=stream.update(.1,0);
  assert.equal(stream.at(0),0);
  assert.equal(closing.speed,1);
  assert.equal(closing.range,open.range);
  assert.equal(stream.update(.6,0).range,0);
  assert.equal(stream.update(.1,1.4,true).speed,Math.fround(1.4));
  assert.equal(stream.update(0,0).speed,0);
});

test('one linear valve stroke produces the same jet at four display rates',()=>{
  const ranges=[];
  for(const hz of [30,60,120,144]){
    const stream=createFlow();
    let impact;
    for(let frame=0;frame<=hz;frame++)impact=stream.update(frame/hz,1-frame/hz);
    ranges.push(impact.range);
    assert.ok(impact.speed>.3&&impact.speed<.4);
  }
  assert.ok(Math.max(...ranges)-Math.min(...ranges)<1e-6);
});

function service() {
  const scene=new Scene(),damage=new Group(),rig=createRig(scene);
  scene.add(damage);
  const calls=createIncidents(damage);
  const state=createShift(), job=incident(state);
  enableHero(state,job);
  state.phase='walk';
  state.hero.bodyYaw=Math.PI;
  state.hero.yaw=0;
  state.lane=44;
  function draw(s,t,dt=1/60) {
    rig.update(s,job,t,dt);
    calls.update(s,job,t,dt);
    return calls.jet?.stop;
  }
  return {state,draw,scene,job};
}

test('the live jet strikes a shin, falls as spray, and leaves a mark that travels with that leg',()=>{
  const {state,draw,scene}=service();
  const direct=draw(state,0);
  state.player=25;
  for(let n=1;n<24;n++)draw(state,n/60);
  const hit=state.wash?.strike;
  assert.equal(hit?.kind,'Shin');
  assert.ok(hit.y>.14&&hit.y<.41);
  assert.ok(draw(state,.4)<direct);
  const stains=()=>scene.getObjectsByProperty('name','Shin').map(f=>f.material.userData.damp.w);
  assert.equal(stains().filter(v=>v>0).length,1);
  const facing=stains().findIndex(v=>v>0);
  state.player=170;
  assert.equal(draw(state,.42),direct);
  assert.equal(state.wash.strike,null);
  assert.ok(state.wash.drops.length>0);
  assert.ok(stains()[facing]>.5);
  draw(state,1.2);
  assert.equal(state.wash.drops.length,0);
  draw(state,23);
  assert.equal(stains()[facing],0);
});

test('recording a deflected stream preserves the contact, but a repeated seek cannot wet live clothes',()=>{
  const {state,draw,scene,job}=service();
  const r=flightRecorder();
  const at=()=>scene.getObjectsByProperty('name','Shin').map(f=>f.material.userData.damp.toArray());
  state.player=25;
  draw(state,0);
  const cut=draw(state,.1), wet=at();
  r.remember(state,.1);
  state.player=job.target;
  state.lane=64;
  state.phase='repair';
  state.hero.free=false;
  for(let i=7;i<=66;i++)draw(state,i/60);
  assert.equal(state.wash.strike,null,'the kneeling stance clears the jet');
  const last=state.wash,dry=at();
  r.remember(state,1.1);
  r.open(false);
  for(const atStart of [true,false,true]){
    r.seek(atStart?0:1);
    const shot=r.sample();
    const stop=draw(shot.state,shot.time,0);
    if(atStart)assert.equal(stop,cut);
    assert.deepEqual(at(),atStart?wet:dry);
  }
  assert.equal(state.wash,last);
  draw(state,1.1,0);
  assert.deepEqual(at(),dry);
});
