import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { createExtractors } from '../game/extractors.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { createCascade, startRun, advanceCascade, switchLoad, selectSite } from '../game/cascade.mjs';
import { createGrid, gridAction } from '../game/grid.mjs';
import { createStorm, stormAction } from '../game/storm.mjs';
import { flightRecorder } from '../game/playback.mjs';

function bank() {
  const group=new Group();
  const update=createExtractors(group,[0],4.4,new MeshStandardMaterial());
  const through=x=>new Raycaster(new Vector3(x,.64,3),new Vector3(0,0,1)).intersectObjects(group.children);
  const step=(state,dt=.1)=>update(state,incident(state),0,dt);
  return {through,step};
}

function pose({object,batchId}) {
  const m=new Matrix4();
  object.getMatrixAt(batchId,m);
  return m.elements;
}

test('both openings reveal moving blades behind a stationary grille; reduced motion holds their pose',()=>{
  const {through,step}=bank(), state=createShift();
  const face=through(0)[0].point.z;
  for(const x of [-.435,.435]) {
    const [guard,rotor]=through(x);
    assert.ok(guard.point.z<face && rotor.point.z>face+.04);
    const fixed=pose(guard), start=pose(rotor);
    step(state);
    assert.deepEqual(pose(guard),fixed);
    assert.notDeepEqual(pose(rotor),start);
    state.reduced=true;
    const held=pose(rotor);
    step(state);
    assert.deepEqual(pose(rotor),held);
    state.reduced=false;
  }
});

test('Cascade responds to heat and shedding, not the selected site, then coasts after a trip',()=>{
  const {step}=bank(),state=createCascade(true,()=>.23);
  startRun(state);
  step(state);
  const cold=state.chillerSpeed;
  selectSite(state,2);
  step(state);
  assert.equal(state.chillerSpeed,cold);
  advanceCascade(state,8);
  step(state,1);
  const hot=state.chillerSpeed;
  assert.ok(hot>cold);
  switchLoad(state);
  const split=structuredClone(state);
  step(state);
  for(let i=0;i<6;i++)step(split,1/60);
  assert.ok(state.chillerSpeed<hot);
  assert.ok(Math.abs(state.rackFans.chiller-split.rackFans.chiller)<1e-10);
  advanceCascade(state,100);
  const angle=state.rackFans.chiller;
  step(state);
  assert.ok(state.chillerSpeed>0 && state.rackFans.chiller>angle);
  step(state,10);
  assert.ok(state.chillerSpeed<.001);
});

test('a cold start waits for the fan tie and storm orders change extraction',()=>{
  const {step}=bank(),state=createShift();
  const grid=createGrid();
  state.grid=grid;
  for(const id of ['A','C','start','wait','pump','wait'])gridAction(grid,id);
  step(state);
  assert.equal(state.rackFans.chiller,0);
  gridAction(grid,'fan');
  step(state);
  assert.ok(state.rackFans.chiller>0);
  const speed=order=>{
    const s=createShift();
    s.storm=createStorm(()=>.31);
    for(const id of ['start','skip',order])stormAction(s.storm,id);
    step(s);
    return s.chillerSpeed;
  };
  const coast=speed('coast');
  assert.ok(speed('cool')>coast && coast>speed('shed'));
});

test('seeking across a load switch interpolates the rotor without integrating a second time',()=>{
  const {through,step}=bank(),state=createCascade(true,()=>.23);
  const [,rotor]=through(.435), tape=flightRecorder();
  startRun(state);
  step(state);
  tape.remember(state,0);
  const a=state.rackFans.chiller;
  switchLoad(state);
  step(state);
  const live=pose(rotor), b=state.rackFans.chiller;
  tape.remember(state,.1);
  tape.open(false);
  function seek(t) {
    tape.seek(t);
    const sample=tape.sample();
    Object.freeze(sample.state.rackFans);
    step(sample.state);
    return sample.state.rackFans.chiller;
  }
  assert.ok(Math.abs(seek(.05)-(a+b)/2)<1e-10);
  const mid=pose(rotor);
  assert.notDeepEqual(mid,live);
  seek(0);
  seek(.05);
  assert.deepEqual(pose(rotor),mid);
  step(state,0);
  assert.deepEqual(pose(rotor),live);
});
