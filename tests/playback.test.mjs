import test from 'node:test';
import assert from 'node:assert/strict';
import { flightRecorder } from '../game/playback.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { createPatrol } from '../game/patrol.mjs';
import { createDrill, drillAction } from '../game/drill.mjs';
import { journey, stride } from '../game/motion.mjs';
import { advanceStorm, createStorm, stormAction } from '../game/storm.mjs';
import { Group } from 'three';
import { createTracks } from '../game/tracks.mjs';
import { createCascade, startRun, switchLoad, advanceCascade } from '../game/cascade.mjs';
import { cutAt, returnAt } from '../game/squall.mjs';

test('Auto cut restores the manual choice on toggle and C advances from the visible angle',()=>{
  const s=createCascade(true),r=flightRecorder();
  startRun(s);
  r.remember(s,0);
  s.phase='repair';
  r.remember(s,1);
  s.phase='work';
  r.remember(s,2);
  r.remember(s,4);
  r.open(false);
  r.seek(2.4);
  r.camera();
  r.direct();
  assert.equal(r.sample().state.replayAngle,4);
  r.direct();
  assert.equal(r.sample().state.replayAngle,1);
  r.direct();
  r.camera();
  assert.equal(r.sample().state.replayAngle,0,'Detail wraps straight to Follow');
  assert.equal(r.directing,false);
  assert.equal(r.cursor,2.4);
  r.direct();
  r.open(false);
  assert.equal(r.directing,false);
});

test('Auto cut leaves the service visor at tool release, not halfway through the reserve hold',()=>{
  const s=createCascade(true),r=flightRecorder();
  s.plant.squall=true;
  startRun(s);
  s.index=1;
  s.step=1;
  for(const [time,phase] of [[15,'repair'],[18,'work'],[19.5,'hold'],[22,'hold'],[23,'done'],[25,'done']]){
    s.plant.time=time;
    s.phase=phase;
    s.hero.free=phase==='hold'||phase==='done';
    r.remember(s,time);
  }
  r.open(false);
  r.direct();
  const view=t=>{r.seek(t-15);return r.sample().state.replayAngle};
  assert.equal(view(19.4),3);
  assert.notEqual(view(19.5),3);
  assert.equal(view(19.5),view(22));
  assert.notEqual(view(22),view(22.9));
  assert.equal(view(22.9),view(24));
});

test('Auto cut anticipates the actual utility edges even in a wrapped take and never changes the incident',()=>{
  const s=createCascade(false),r=flightRecorder();
  s.plant.squall=true;
  startRun(s);
  switchLoad(s);
  for(let i=0;i<490;i++){
    r.remember(s,20+i/20);
    advanceCascade(s,.05);
  }
  const before=structuredClone(s.plant);
  r.open(false);
  const pos=r.cursor;
  r.direct();
  assert.equal(r.cursor,pos);
  const shots=[];
  for(const t of [cutAt-.3,cutAt+.2,cutAt+2,returnAt+.1,cutAt-.3]){
    r.seek(pos-24.45+t);
    const sample=r.sample();
    assert.ok(Math.abs(sample.state.plant.time-t)<1e-5);
    shots.push(sample.state.replayAngle);
  }
  assert.equal(shots[0],shots[1]);
  assert.notEqual(shots[0],shots[2]);
  assert.notEqual(shots[2],shots[3]);
  assert.equal(shots[0],shots[4]);
  r.camera();
  assert.equal(r.directing,false);
  assert.deepEqual(s.plant,before);
  r.remember(createShift(),900);
  r.open(false);
  r.direct();
  assert.equal(r.directing,false,'illustrated shifts have no extra lens');
});

test('seeking over a wet footfall preserves print position, age and the live shoe contact',()=>{
  const hall=new Group(),boot=new Group();
  boot.name='Boot';
  hall.add(boot);
  const tracks=createTracks(hall),recorder=flightRecorder();
  const state=createShift(),job=incident(state);
  state.phase='walk';
  const mesh=hall.getObjectByName('Wet boot prints');
  boot.position.set(.28,.1,.65);
  tracks.update(state,job,1,.02);
  recorder.remember(state,1);
  boot.position.y=0;
  tracks.update(state,job,1.1,.1);
  recorder.remember(state,1.1);
  tracks.update(state,job,1.4,.1);
  recorder.remember(state,1.4);
  assert.equal(mesh.count,1);
  const alpha=mesh.geometry.attributes.color.getW(0);
  assert.ok(alpha>0);
  recorder.open(false);
  const seek=t=>{
    recorder.seek(t);
    const shot=recorder.sample();
    tracks.update(shot.state,shot.job,shot.time,.1);
  };
  seek(0);
  assert.equal(mesh.visible,false);
  seek(.4);
  assert.equal(mesh.geometry.attributes.color.getW(0),alpha);
  seek(0);
  tracks.update(state,job,1.42,.02);
  assert.equal(mesh.count,1);
  assert.equal(mesh.geometry.attributes.color.getW(0),alpha);
  tracks.update(state,job,12,.02);
  assert.equal(mesh.visible,false);
});

test('fan angles survive a bay becoming history, repeated sampling and a new shift',()=>{
  const recorder=flightRecorder(), state=createShift();
  state.index=1;
  state.serviceFan=6;
  state.rackFans={'-3':-6};
  recorder.remember(state,0);
  state.history.push({type:'thermal',bay:-3});
  state.index++;
  state.serviceFan=8;
  state.rackFans[-3]=-8;
  state.rackFans[1]=-1;
  recorder.remember(state,.2);
  recorder.open(false);
  recorder.seek(.1);
  const mid=recorder.sample().state;
  assert.equal(mid.serviceFan,7);
  assert.deepEqual(mid.rackFans,{'-3':-7});
  mid.rackFans[-3]=100;
  assert.equal(recorder.sample().state.rackFans[-3],-7);
  recorder.seek(.2);
  assert.deepEqual(recorder.sample().state.rackFans,{'-3':-8,1:-1});
  recorder.seek(0);
  assert.deepEqual(recorder.sample().state.rackFans,{'-3':-6});
  recorder.remember(createShift(),.3);
  assert.equal(recorder.sample().state.rackFans,undefined);
});

test('the ring retains at most 18 simulation seconds across slow frames, wraps and gaps',()=>{
  const recorder=flightRecorder(), state=createShift();
  let time=0;
  for(let i=0;i<900;i++) {
    time+=[.1,.08,.17][i%3];
    state.player=time;
    recorder.remember(state,time);
  }
  recorder.open(false);
  assert.ok(recorder.duration()<=18 && recorder.duration()>17.8);
  assert.equal(recorder.sample().time,time);
  recorder.seek(-1);
  const first=recorder.sample();
  assert.ok(first.time>=time-18);
  assert.equal(first.state.player,first.time);
  recorder.remember(state,time+20);
  assert.equal(recorder.duration(),0);
  assert.equal(recorder.sample().time,time+20);
  recorder.clear();
  assert.equal(recorder.open(false),false);
});

test('fast step and survey changes are cuts, not motion toward the next scene',()=>{
  const recorder=flightRecorder(), state=createShift();
  Object.assign(state,{phase:'repair',pressure:.8});
  recorder.remember(state,0);
  state.step=1;
  state.pressure=.2;
  recorder.remember(state,.01);
  state.patrol=createPatrol(state,incident(state));
  state.patrol.keys.add('KeyW');
  recorder.remember(state,.02);
  state.patrol.sample=0;
  state.patrol.axis[0]=1;
  state.patrol.keys.clear();
  state.soundDistance=2;
  recorder.remember(state,.03);
  recorder.open(false);
  assert.equal(recorder.sample().state.patrol.sample,0);
  recorder.seek(.02);
  const {patrol,soundDistance}=recorder.sample().state;
  assert.equal(soundDistance,undefined);
  assert.equal(patrol.sample,null);
  assert.ok(patrol.keys.has('KeyW'));
  patrol.axis[0]=5;
  assert.equal(state.patrol.axis[0],1);
  assert.equal(recorder.sample().state.patrol.axis[0],0);
  recorder.seek(.015);
  assert.equal(recorder.sample().state.patrol,null);
  assert.equal(recorder.sample().job.action,'Fit seal');
  recorder.seek(.005);
  assert.equal(recorder.sample().state.pressure,.8);
  assert.equal(recorder.sample().job.action,'Close valve');
});

test('a drill switch cannot leak through an earlier frame or a later resample',()=>{
  const recorder=flightRecorder(), state=createShift();
  state.phase='grid';
  const grid=state.grid=createDrill(()=>.99);
  recorder.remember(state,0);
  drillAction(grid,'A');
  Object.assign(grid,{focus:0,actionAt:.01});
  recorder.remember(state,.01);
  grid.echoes[0]=2;
  recorder.open(true);
  const latest=recorder.sample().state.grid;
  assert.equal(latest.isolated[0],true);
  assert.equal(latest.echoes[0],0);
  latest.ties[0]=true;
  latest.drill.seconds=42;
  assert.equal(grid.ties[0],false);
  assert.equal(grid.drill.seconds,1);
  assert.equal(recorder.sample().state.grid.ties[0],false);
  assert.equal(recorder.sample().state.grid.drill.seconds,1);
  recorder.seek(0);
  const start=recorder.sample().state.grid;
  assert.equal(start.actionAt,undefined);
  assert.equal(start.focus,undefined);
  assert.equal(start.isolated[0],false);
  assert.equal(start.drill.seconds,0);
});

test('an outage can be scrubbed in the visor without advancing the live battery or changing its forecast',()=>{
  const recorder=flightRecorder(),state=createShift();
  const storm=state.storm=createStorm(()=>.99);
  state.phase='storm';
  state.rotorTurns=2.5;
  stormAction(storm,'start');
  stormAction(storm,'skip');
  recorder.remember(state,1);
  stormAction(storm,'shed');
  recorder.remember(state,1.01);
  advanceStorm(storm,2);
  state.rotorTurns=4;
  recorder.remember(state,3.01);
  const live=structuredClone(storm);
  recorder.open(false);
  for(let i=0;i<3;i++)recorder.camera();
  recorder.seek(.51);
  const replay=recorder.sample().state;
  assert.equal(replay.replayAngle,3);
  assert.equal(replay.rotorTurns,2.875);
  assert.deepEqual(replay.storm.live,[0,1,1]);
  assert.ok(replay.storm.flywheel>storm.flywheel && replay.storm.flywheel<100);
  replay.storm.live.fill(1);
  replay.storm.forecast[0].seconds=60;
  replay.storm.plan.draw=0;
  recorder.seek(0);
  assert.equal(recorder.sample().state.storm.phase,'decision');
  recorder.seek(recorder.duration());
  assert.deepEqual(recorder.sample().state.storm,live);
  assert.deepEqual(storm,live);
});

test('cart pose interpolates on one rig path without sharing mutable history or offsets',()=>{
  const recorder=flightRecorder(), state=createShift();
  const path=journey(-128,50,true), a=stride(path,.2), b=stride(path,.25);
  state.history.push({type:'thermal',bay:-3,marks:{score:2}});
  Object.assign(state,a,{phase:'walk',route:'cart',progress:.2});
  recorder.remember(state,0);
  Object.assign(state,b,{progress:.25});
  recorder.remember(state,.1);
  state.history[0].marks.score=1;
  recorder.open(false);
  recorder.play();
  const start=recorder.sample().state;
  const rig=start.gait.path;
  start.history[0].marks.score=0;
  start.offset[0]=100;
  assert.equal(state.history[0].marks.score,1);
  recorder.tick(.1);
  const mid=recorder.sample().state;
  assert.equal(mid.gait.path,rig);
  assert.equal(mid.history[0].marks.score,2);
  assert.equal(mid.gait.time,(a.gait.time+b.gait.time)/2);
  assert.equal(mid.offset[0],(a.offset[0]+b.offset[0])/2);
});
