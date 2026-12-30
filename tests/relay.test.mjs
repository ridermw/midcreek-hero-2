import test from 'node:test';
import assert from 'node:assert/strict';
import { createCascade, startRun, selectSite, switchLoad, advanceCascade, advanceTool, finishOperation, sites, travelCost, scorecard } from '../game/cascade.mjs';
import { heroStep, faceGoal, objective } from '../game/hero.mjs';
import { arrive, incident, respond, calibrate } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { Scene } from 'three';
import { createRig } from '../game/rig.mjs';
import { dragStroke, driveFor, valveStroke } from '../game/drive.mjs';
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

test('a recorded reverse stroke carries the hands but not the valve, without steering the live key',()=>{
  const state=createCascade(true,()=>.33);
  startRun(state);
  startRelay(state);
  state.hero.free=false;
  state.player=incident(state).target;
  arrive(state);
  respond(state,incident(state).solution);
  const drive=driveFor(incident(state),.16),grip={},recorder=flightRecorder();
  function turn(t,radians){
    dragStroke(drive,grip,0,0,radians);
    advanceTool(state,drive.travel,.1);
    state.ratchet=drive.ratchet;
    recordLead(state,t);
    recorder.remember(state,t);
    return valveStroke(state.progress,state.ratchet);
  }
  const a=turn(0,.9),b=turn(.1,-.4);
  assert.ok(a.angle>b.angle&&b.closed===a.closed);
  assert.equal(state.leadTape.poses.at(-1).ratchet.angle,b.angle);
  const live=turn(.2,.5);
  recorder.open(false);
  for(const t of [.05,.1,.05]){
    recorder.seek(t);
    const sample=recorder.sample().state;
    assert.ok(Object.isFrozen(sample.ratchet));
    assert.ok(Math.abs(sample.ratchet.angle-(a.angle+(b.angle-a.angle)*t/.1))<1e-7);
    assert.equal(sample.ratchet.closed,a.closed);
    assert.equal(drive.ratchet,live);
  }
});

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

test('a failed or completed partner run can be retried without rerolling the incident or recording again',()=>{
  const bad=follow(),take=structuredClone(bad.leadTape);
  assert.equal(handOver(bad),null);
  switchLoad(bad);
  bad.plant.charge=1;
  advanceRelay(bad,8);
  const retry=handOver(bad);
  assert.equal(retry.phase,'paired');
  assert.equal(retry.plant.charge,100);
  assert.equal(retry.plant.shed,false);
  assert.equal(retry.plant.trip,'');
  assert.equal(retry.ponytail,bad.ponytail);
  assert.deepEqual(retry.leadTape,take);
  assert.deepEqual(retry.signals,bad.signals);
  assert.deepEqual(retry.order,bad.order);
  assert.deepEqual(retry.alternate,bad.alternate);
  startPartner(retry);
  advanceRelay(retry,6);
  assert.equal(retry.history.length,1);
  assert.equal(bad.history.length,0);
  for(const i of [1,2]){
    selectSite(retry,i);
    arrive(retry);
    for(let k=0;k<2;k++){
      respond(retry,incident(retry).solution);
      finishOperation(retry);
    }
  }
  assert.equal(retry.phase,'done');
  assert.deepEqual(handOver(retry).leadTape,take);
});

test('the Relay time grade accounts for the work of both technicians, not just the second pass',()=>{
  const quick=follow(),late=follow();
  quick.plant.time=late.plant.time=25;
  late.plant.finishAt+=12;
  assert.ok(scorecard(quick).total>scorecard(late).total);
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
  for(const reduced of [false,true]) {
    const frame={...s.partner,index:0,jobs:s.jobs,order:s.order,signals:s.signals,alternate:s.alternate,
      plant:s.plant,history:s.history,measured:true,replaying:true,reduced,route:null};
    rig.update(frame,incident(frame),0,0,s);
    scene.updateMatrixWorld(true);
    assert.ok(rig.visor.toArray().every(Number.isFinite));
    scene.traverseVisible(node=>{
      assert.ok(node.matrixWorld.elements.every(Number.isFinite),node.name);
      if(node.morphTargetInfluences)assert.ok(node.morphTargetInfluences.every(Number.isFinite),node.name);
    });
  }
});

test('a neutral operator can step clear of a walking lead without being flung faster than a loaded walk',()=>{
  for(const fps of [20,60,120,144])for(const offset of [0,.19,-.30]){
    const s=follow(),job=incident(s);
    s.player=.89*60;
    s.lane=64+offset*60;
    s.partner={player:-1.35*60,lane:64,hero:{free:true}};
    for(let i=0;i<2*fps;i++){
      const {player,lane}=s;
      s.partner.player=Math.min(50,s.partner.player+1.62*60/fps);
      heroStep(s,job,1/fps);
      const rate=Math.hypot(s.player-player,s.lane-lane)*fps/60;
      assert.ok(rate<=1.33,'involuntary step at '+rate+' m/s');
      assert.ok(Math.hypot(s.player-s.partner.player,s.lane-64)/60>=.59);
    }
    assert.equal(s.distance,0,'the yield cannot consume command distance');
  }
});

test('a moving lead cannot walk through a stationary or approaching operator on the way to B07',()=>{
  for(const fps of [20,60,120])for(const held of [false,true]){
    const lead=createCascade(true,()=>.3);
    startRun(lead);
    startRelay(lead);
    for(let i=0;i<=180;i++) {
      lead.player=-128+Math.min(178,i);
      lead.plant.time=i/60;
      recordLead(lead);
    }
    arrive(lead);
    lead.hero.free=false;
    for(let i=0;i<2;i++) {
      respond(lead,incident(lead).solution);
      lead.plant.time++;
      finishOperation(lead);
    }
    const s=handOver(lead);
    startPartner(s);
    s.player=36;
    if(held)s.hero.axis[1]=-1;
    const tape=structuredClone(s.leadTape.poses);
    for(let i=0;i<fps*3;i++){
      const [x,z]=[s.player/60,s.lane/60];
      advanceRelay(s,1/fps);
      heroStep(s,incident(s),1/fps);
      assert.ok(Math.hypot((s.player-s.partner.player)/60,(s.lane-s.partner.lane)/60)>.58);
      assert.ok(Math.hypot(s.player/60-x,s.lane/60-z)<2.9/fps,'no teleport on contact');
    }
    assert.ok(Math.abs(s.plant.time-3)<1e-6);
    assert.deepEqual(s.leadTape.poses,tape);
    advanceRelay(s,2);
    assert.equal(s.plant.next,2);
    assert.equal(s.history.length,1);
  }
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

test('crew and lead cameras only appear on a two-person recording, never on the next solo take',()=>{
  const s=follow(),r=flightRecorder();
  const walkAngles=n=>{
    const seen=[];
    for(let i=0;i<n;i++){
      r.camera();
      seen.push(r.sample().state.replayAngle);
    }
    return seen;
  };
  r.remember(s,1);
  r.open(false);
  assert.deepEqual(walkAngles(7),[1,2,3,4,5,6,0]);
  const solo=createCascade(true);
  r.remember(solo,0);
  r.open(false);
  assert.deepEqual(walkAngles(5),[1,2,3,4,0]);
});
