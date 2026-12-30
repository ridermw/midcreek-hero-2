import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { createFlow, createJet, streamRadius } from '../game/jet.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { createRig } from '../game/rig.mjs';
import { createIncidents } from '../game/incidents.mjs';
import { enableHero } from '../game/hero.mjs';
import { createCascade, startRun } from '../game/cascade.mjs';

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

test('the stream narrows in free fall without inventing coolant or leaking through a closed valve',()=>{
  const flow=createFlow();
  const impact=flow.update(0,1);
  const bore=streamRadius(1,0),foot=streamRadius(1,impact.age);
  assert.ok(foot<bore);
  const litres=(r,v)=>Math.PI*r*r*v*60000;
  assert.ok(Math.abs(litres(bore,1.791)-14)<.01);
  assert.ok(Math.abs(litres(foot,Math.sqrt(1.791**2+2*9.81*.46))-14)<.01);
  assert.equal(streamRadius(0,.1),0);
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
    calls.update(s,job,t,dt,rig.spanner);
    return calls.jet?.stop;
  }
  return {state,draw,scene,job};
}

test('the sight float loses flow at the valve, holds on the return stroke and stays down through resealing',()=>{
  const {state,draw,scene}=service();
  state.hero.free=false;
  state.phase='work';
  let time=0;
  function level(progress) {
    state.progress=progress;
    draw(state,time+=1/60);
    const float=scene.getObjectByName('Flow float');
    assert.ok(float?.visible,'flow cannot be read at the valve');
    return float.position.y;
  }
  const open=level(.16), first=level(.24);
  assert.ok(open>first);
  assert.equal(level(.31),first);
  assert.ok(level(.56)<first);
  const shut=level(.72);
  assert.ok(open-shut>.09);
  state.step=1;
  assert.equal(level(.5),shut);
  assert.equal(level(.99),shut);
});

test('the replacement ferrule arrives in the spanner, stays in a paused grip and remains on the union on withdrawal',()=>{
  const {state,draw,scene,job}=service();
  state.hero.free=false;
  Object.assign(state,{step:1,phase:'work',player:job.target,handsOn:true});
  Object.assign(job,incident(state));
  const at=mesh=>mesh.getWorldPosition(new Vector3());
  const tool=scene.getObjectByName('Collar spanner');
  for(const t of [.07,.11,.16,.32,.58,.74,.86,.956]){
    state.progress=t;
    draw(state,t);
    const part=scene.getObjectByName('Repair collar');
    assert.ok(part?.visible,'missing ferrule at '+t);
    if(t<.87)assert.ok(at(tool).distanceTo(at(part))<.001,'detached from spanner');
    if(t>=.74)assert.ok(at(part).distanceTo(new Vector3(.4,.46,.181))<.001,'pulled back off the pipe');
  }
});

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

test('a second operator can catch the live leak without staining the first operator or the next shift',()=>{
  const hall=new Scene(),damage=new Group(),other=new Group();
  const player=createRig(hall),lead=createRig(other,true);
  hall.add(other,damage);
  const calls=createIncidents(damage);
  const state=createCascade(false,()=>.25);
  startRun(state);
  const job=incident(state);
  const partner=createShift(true);
  enableHero(partner,job);
  Object.assign(partner,{player:25,lane:44,phase:'walk'});
  Object.assign(partner.hero,{bodyYaw:Math.PI,yaw:0});
  state.partner=partner;
  const damp=node=>node.getObjectsByProperty('name','Shin').some(m=>m.material.userData.damp?.w>.5);
  for(let n=0;n<25;n++){
    player.update(state,job,n/60,1/60);
    lead.update(partner,job,n/60,1/60);
    calls.update(state,job,n/60,1/60);
  }
  assert.ok(calls.jet.stop<.32);
  assert.ok(damp(other));
  assert.ok(!damp(hall.getObjectByName('Technician')));
  other.visible=false;
  const next=createShift();
  calls.update(next,incident(next),1,1/60);
  assert.equal(calls.jet.stop,1);
  assert.ok(!damp(other));
});

test('fine spray from a live union leaves pinpricks on the actual moving grip and drains on release',()=>{
  for(const jo of [true,false]){
    const {state,draw,scene,job}=service();
    state.player=job.target;
    state.lane=64;
    state.ponytail=jo;
    state.hero.free=false;
    state.phase='repair';
    draw(state,0);
    state.phase='work';
    state.progress=.16;
    const camera=flightRecorder();
    camera.remember(state,0);
    for(let k=1;k<=90;k++){
      const t=k/60;
      assert.equal(draw(state,t),1,'fine mist cannot turn off the main flow');
      camera.remember(state,t);
    }
    const key=scene.getObjectByName('Valve key');
    const damp=node=>node.material.userData.damp?.w??0;
    assert.ok(damp(key)>.15,'dry key');
    assert.ok(scene.getObjectsByProperty('name','Glove').some(node=>damp(node)>.15),'dry gloves');
    assert.ok(scene.getObjectsByProperty('name',jo?'Rolled sleeve':'Long sleeve').some(node=>damp(node)>.15),'dry cuffs');
    const prior=state.wash;
    assert.ok(prior.mist.length>0&&prior.mist.length<80);
    draw(state,1.5,0);
    assert.equal(state.wash,prior);
    state.progress=.87;
    for(let k=91;k<=190;k++)draw(state,k/60);
    assert.equal(state.wash.mist.length,0);
    assert.ok(damp(key)>0);
    camera.open(false);
    const sample=camera.sample();
    draw(sample.state,sample.time,0);
    assert.deepEqual(sample.state.wash,prior);
    assert.equal(state.wash.mist.length,0);
    state.reduced=true;
    draw(state,4);
    assert.equal(damp(key),0);
  }
});

test('only spray reaching lowered safety glasses can wet them; replay preserves a hit after the lens drains',()=>{
  for(const jo of [true,false]) {
    const {state,draw,job}=service(), reel=flightRecorder();
    state.ponytail=jo;
    state.player=job.target;
    state.lane=64;
    for(let n=0;n<=60;n++)draw(state,n/60);
    assert.ok(!state.wash?.glass?.length,'standing above the spray');
    state.hero.free=false;
    state.phase='repair';
    for(let n=61;n<=254;n++)draw(state,n/60);
    const glass=state.wash.glass;
    assert.ok(glass?.length,'no droplets reached the glasses');
    assert.ok(glass.every(d=>!d.lead&&Math.abs(d.x)<.075&&Math.abs(d.y)<.025));
    reel.remember(state,254/60);
    state.step=1;
    for(let n=255;n<=585;n++)draw(state,n/60);
    assert.equal(state.wash.glass.length,0);
    reel.remember(state,585/60);
    reel.open(false);
    reel.seek(0);
    const shot=reel.sample();
    draw(shot.state,shot.time,0);
    assert.deepEqual(shot.state.wash.glass,glass);
    assert.equal(state.wash.glass.length,0);
  }
});
