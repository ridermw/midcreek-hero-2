import test from 'node:test';
import assert from 'node:assert/strict';
import { createCascade, startRun, selectSite, switchLoad, advanceCascade, advanceTool, finishOperation, sites, travelCost } from '../game/cascade.mjs';
import { heroStep, faceGoal, objective } from '../game/hero.mjs';
import { arrive, incident, respond, calibrate } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { Scene } from 'three';
import { createRig } from '../game/rig.mjs';
import { recordLead, handOver, startRelay, startPartner, advanceRelay } from '../game/relay.mjs';

function lead() {
  const state=createCascade(true,()=>.33);
  startRun(state);
  startRelay(state);
  const task=incident(state);
  recordLead(state);
  advanceCascade(state,2);
  state.player=task.target;
  state.hero.free=false;
  arrive(state);
  respond(state,task.solution);
  recordLead(state);
  advanceCascade(state,.5);
  state.progress=.52;
  calibrate(state,task.sample.target);
  recordLead(state);
  advanceCascade(state,.5);
  state.progress=0;
  finishOperation(state);
  recordLead(state);
  advanceCascade(state,2);
  respond(state,incident(state).solution);
  advanceCascade(state,.6);
  recordLead(state);
  advanceCascade(state,.4);
  finishOperation(state);
  return state;
}

function follow() {
  const state=lead();
  assert.equal(state.phase,'handoff');
  const second=handOver(state);
  assert.notEqual(state,second);
  assert.equal(second.ponytail,false);
  assert.equal(second.plant.time,0);
  assert.deepEqual(second.signals,state.signals);
  startPartner(second);
  return second;
}

test('lead and partner share a fresh incident, not free repairs or two copies of the service case',()=>{
  const s=follow();
  assert.equal(selectSite(s,0),false);
  assert.equal(s.history.length,0);
  assert.equal(s.plant.sites[0].step,0);
  advanceRelay(s,2.5);
  assert.equal(s.partner.phase,'work');
  assert.equal(sites(s)[0].progress,.52);
  advanceRelay(s,1);
  assert.equal(s.plant.sites[0].step,1);
  assert.equal(s.history.length,0);
  assert.equal(s.plant.sites[0].done,undefined);
  const water=s.plant.water;
  assert.ok(Math.abs(water-(100-3*s.plant.leakRate))<1e-6);
  advanceRelay(s,2.6);
  assert.equal(s.history.length,1);
  assert.equal(s.plant.water,water);
  assert.equal(s.history[0].type,'coolant');
  assert.equal(s.precise,1);
  assert.equal(s.plant.sites[0].done,true);
  advanceRelay(s,1.3);
  assert.equal(s.history.length,1);
  assert.equal(s.precise,1);
});

test('crossing both recorded repairs in a single frame is equivalent to fine steps, and does not replay the lead load policy',()=>{
  const a=follow(), b=follow();
  switchLoad(a);
  switchLoad(b);
  advanceRelay(a,7);
  for(let i=0;i<700;i++)advanceRelay(b,.01);
  for(const key of ['temp','time','charge','water','deficit','peak','low'])
    assert.ok(Math.abs(a.plant[key]-b.plant[key])<1e-6,key);
  assert.ok(a.plant.shed);
  assert.deepEqual(a.history,b.history);
});

test('a trip before a recorded action preempts the partner and freezes both operators',()=>{
  const s=follow();
  s.plant.charge=1;
  advanceRelay(s,14);
  assert.equal(s.phase,'lost');
  assert.equal(s.history.length,0);
  assert.equal(s.plant.sites[0].step,0);
  const time=s.plant.time;
  advanceRelay(s,1);
  assert.equal(s.plant.time,time);
});

test('the partner closes each real valve tooth on the recorded clock but drains at the current pump speed',()=>{
  const a=createCascade(true,()=>.4);
  startRun(a);
  startRelay(a);
  recordLead(a);
  advanceCascade(a,2);
  arrive(a);
  a.hero.free=false;
  respond(a,incident(a).solution);
  advanceTool(a,.5,1);
  recordLead(a);
  advanceCascade(a,4);
  advanceTool(a,1,1);
  finishOperation(a);
  respond(a,incident(a).solution);
  advanceTool(a,1,1);
  finishOperation(a);
  const b=handOver(a);
  startPartner(b);
  advanceRelay(b,5);
  const water=b.plant.water;
  advanceRelay(b,2);
  assert.ok(Math.abs(water-b.plant.water-b.plant.leakRate)<1e-7);
  assert.equal(b.plant.sites[0].step,0);
  advanceRelay(b,3);
  assert.ok(Math.abs(b.plant.water-a.plant.water)<1e-7);
  const c=handOver(a);
  startPartner(c);
  switchLoad(c);
  advanceRelay(c,10);
  assert.ok(c.plant.water>b.plant.water&&c.plant.water<100);
  assert.equal(c.plant.isolatedAt,b.plant.isolatedAt);
});

test('the replay timeline includes both technicians but seeking never rewinds the live work order',()=>{
  const s=follow(), recorder=flightRecorder();
  recorder.remember(s,0);
  advanceRelay(s,2.5);
  recorder.remember(s,2.5);
  advanceRelay(s,4);
  recorder.remember(s,6.5);
  recorder.open(false);
  recorder.seek(2.5);
  const playback=recorder.sample().state;
  assert.equal(playback.partner.phase,'work');
  assert.equal(playback.partner.progress,.52);
  assert.equal(playback.history.length,0);
  assert.equal(s.history.length,1);
  assert.equal(s.plant.sites[0].done,true);
  assert.ok(!playback.leadTape);
});

test('finishing the two live jobs first waits for the recorded seal and completes exactly once',()=>{
  const s=follow();
  for(const i of [1,2]){
    assert.equal(selectSite(s,i),true);
    arrive(s);
    for(let k=0;k<2;k++){
      const job=incident(s);
      respond(s,job.solution);
      calibrate(s,job.sample.target);
      finishOperation(s);
    }
  }
  assert.equal(s.phase,'hold');
  advanceRelay(s,10);
  assert.equal(s.phase,'done');
  assert.equal(s.history.length,3);
  assert.equal(s.plant.time,6);
  assert.equal(s.precise,5);
});

test('a forward stick skirts the kneeling lead from B09 to B03, including reduced motion',()=>{
  for(const reduced of [true,false])for(const fps of [30,120]){
    const s=follow();
    advanceRelay(s,7);
    s.reduced=reduced;
    s.player=incident(s).target;
    s.lane=64;
    if(!reduced)s.partner.servicePose=Object.freeze([50/60,.58,2.65,1]);
    selectSite(s,1);
    const job=incident(s);
    faceGoal(s,job);
    s.hero.axis[1]=-1;
    for(let i=0;i<5*fps&&!objective(s,job).close;i++){
      heroStep(s,job,1/fps);
      assert.ok(Math.hypot((s.player-50)/60,s.lane/60-.58)>=.59-1e-6);
    }
    assert.ok(objective(s,job).close,'the direct approach must clear B07 and the parked cart');
  }
});

test('setpoint footage follows tool travel on plant time rather than replaying only the last pose',()=>{
  const first=createCascade(true,()=>.33);
  startRun(first,true);
  startRelay(first);
  recordLead(first,3);
  travelCost(first,3);
  first.hero.free=false;
  arrive(first);
  for(let i=0;i<2;i++) {
    first.progress=0;
    recordLead(first,8+i*20);
    respond(first,incident(first).solution);
    for(const fraction of [0,.5,.9]){
      advanceTool(first,fraction);
      recordLead(first,10+i*20+fraction);
    }
    finishOperation(first);
  }
  const s=handOver(first);
  startPartner(s,true);
  advanceRelay(s,3.25);
  assert.equal(s.partner.step,0);
  assert.equal(s.partner.phase,'work');
  assert.equal(s.partner.progress,.5);
  advanceRelay(s,2.5);
  assert.equal(s.partner.step,1);
  assert.equal(s.partner.progress,.5);
  advanceRelay(s,1.25);
  assert.equal(s.history.length,1);
  assert.equal(s.plant.time,7);
});

test('the lead can be drawn at time zero before a solved walking pose is available',()=>{
  const s=follow();
  const scene=new Scene(),rig=createRig(scene,true);
  const frame={...s,...s.partner,index:0,replaying:true,route:null};
  rig.update(frame,incident(frame),0,0);
  scene.updateMatrixWorld(true);
  assert.ok(rig.visor.toArray().every(Number.isFinite));
  for(const boot of scene.getObjectsByProperty('name','Boot'))
    assert.ok(boot.matrixWorld.elements.every(Number.isFinite));
});

test('a slow replay interpolates the lead root and both planted feet without mutating the take',()=>{
  const s=follow(), recorder=flightRecorder();
  advanceRelay(s,2.1);
  s.partner.servicePose=Object.freeze([.85,1,Math.PI-.02,0]);
  const first=s.partner;
  recorder.remember(s,1);
  advanceRelay(s,.1);
  s.partner.servicePose=Object.freeze([.83,.8,-Math.PI+.02,.4]);
  recorder.remember(s,1.1);
  recorder.open(false);
  recorder.seek(.05);
  const frame=recorder.sample().state;
  assert.ok(Math.abs(frame.partner.progress-(first.progress+s.partner.progress)/2)<1e-6);
  assert.ok(Math.abs(frame.partner.servicePose[1]-.9)<1e-6);
  assert.ok(Math.abs(frame.partner.servicePose[2]-Math.PI)<1e-6);
  assert.equal(first.servicePose[1],1);
  assert.equal(s.partner.servicePose[1],.8);
});
