import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { arrive, createShift, incident, respond } from '../game/shift.mjs';
import { controlPoint } from '../game/visor.mjs';
import { createTracer } from '../game/tracer.mjs';
import { createCascade, startRun, advanceCascade, switchLoad, selectSite, finishOperation } from '../game/cascade.mjs';
import { cutAt } from '../game/squall.mjs';

function instrument() {
  const scene=new Group();
  const scan=createTracer(scene);
  const [root]=scene.children;
  const {uniforms}=root.children.find(mesh=>mesh.isInstancedMesh).material;
  return {root,scan,uniforms};
}

test('no residual light or geometry outside Trace, including before a hidden alarm is tagged',()=>{
  const {root,scan}=instrument();
  const state=createShift(), job=incident(state);
  state.scan=true;
  assert.ok(scan(state,job,1,.1)>0);
  assert.equal(state.traced,false);
  assert.equal(root.visible,true);
  for(const hidden of [{scan:false},{station:0},{phase:'listen'},{phase:'hunt'},{sweep:{}},{grid:{}},{storm:{}}]) {
    const sample=Object.freeze({...state,...hidden,replaying:true});
    assert.equal(scan(sample,null,2,.01),0);
    assert.equal(root.visible,false);
  }
  state.scan=false;
  assert.equal(scan(state,job,2,.001),0);
  assert.equal(root.visible,false);
});

test('flow is still for reduced motion and replay, and a frozen replay never changes the live clock',()=>{
  const {scan,uniforms}=instrument();
  const state=createShift(), job=incident(state);
  state.scan=true;
  scan(state,job,1,.1);
  const first=uniforms.clock.value;
  scan(state,job,2,.1);
  assert.notEqual(uniforms.clock.value,first);
  const gain=state.traceGain;
  for(const still of [{...state,reduced:true},Object.freeze({...state,replaying:true})]) {
    scan(still,job,3,.1);
    const held=uniforms.clock.value;
    scan(still,job,9,.1);
    assert.equal(uniforms.clock.value,held);
  }
  assert.equal(state.traceGain,gain);
});

test('Trace follows the slowing pump, backup supply and the actual last service on reserve',()=>{
  const {scan,uniforms}=instrument();
  const s=createCascade(true,()=>.42);
  s.plant.squall=true;
  startRun(s);
  function trace() {
    s.scan=true;
    scan(s,incident(s),s.plant.time,.06);
    return {branch:uniforms.flow.value.clone(),row:uniforms.supply.value.clone()};
  }
  const before=trace();
  advanceCascade(s,cutAt);
  const cut=trace();
  assert.ok(cut.row.x<before.row.x);
  assert.ok(cut.branch.y<before.branch.y);
  switchLoad(s);
  assert.ok(trace().branch.y<cut.branch.y);
  for(const i of [0,1,2]){
    selectSite(s,i);
    arrive(s);
    for(let step=0;step<2;step++){
      respond(s,incident(s).solution);
      finishOperation(s);
    }
  }
  assert.equal(s.phase,'hold');
  assert.ok(trace().branch.w>0,'the switch is running even while the utility is down');
});

test('Trace can start mid-filter stroke and follow either direction without rebuilding the take-off',()=>{
  const {root,scan}=instrument();
  const state=createShift(true,false,()=>.75,false,[['thermal',0]]);
  state.scan=true;
  state.phase='work';
  const draw=progress=>{
    state.progress=progress;
    const job=incident(state);
    scan(state,job,1,.1);
    return controlPoint(new Vector3(),state,job);
  };
  draw(.5);
  const tap=root.children.find(mesh=>mesh.geometry.attributes.stock?.getW(0)===1);
  const {geometry}=tap;
  const {position,stock}=geometry.attributes;
  const elbow=[];
  for(let i=0;i<stock.count;i++)if(stock.getW(i)===3)elbow.push(i);
  const top=draw(0).y;
  assert.ok(elbow.length&&elbow.every(i=>stock.getZ(i)===2&&stock.getX(i)<0&&Math.abs(position.getY(i)-top)<.12),
    'only the upper elbow of the air return follows the grip');
  for(const progress of [.25,.6,.8,.5,0]) {
    const grip=draw(progress);
    assert.ok(tap.geometry===geometry);
    assert.ok(tap.material.uniforms.grip.value.equals(grip));
  }
  assert.equal(position.version,0);
  assert.equal(stock.version,0);
  arrive(state);
  draw(0);
  assert.notEqual(tap.geometry,geometry,'the fan uses a different connection');
  state.step=0;
  draw(0);
  assert.deepEqual(tap.geometry.attributes.position.array,position.array);
  assert.deepEqual(tap.geometry.attributes.stock.array,stock.array);
});

test('the active take-off follows real tool changes, including link boot and the remote fire console',()=>{
  const {scan,uniforms,root}=instrument();
  const state=createShift();
  state.scan=true;
  const sample=()=>{
    const job=incident(state);
    scan(state,job,1,.1);
    const grip=controlPoint(new Vector3(),state,job);
    assert.ok(grip.equals(uniforms.grip.value));
    const point=new Vector3();
    const connected=root.children.some(({geometry})=>{
      if(!geometry.hasAttribute('stock'))return false;
      const positions=geometry.attributes.position;
      for(let i=0;i<positions.count;i++) {
        point.fromBufferAttribute(positions,i);
        if(point.distanceTo(grip)<.17)return true;
      }
      return false;
    });
    assert.ok(connected,job.action);
    return uniforms.flow.value.clone();
  };
  const operate=()=>{respond(state,incident(state).solution);arrive(state)};
  for(const [type] of state.jobs) {
    respond(state,'dispatch');
    respond(state,'foot');
    arrive(state);
    const initial=sample();
    operate();
    const isolated=sample();
    operate();
    const restored=sample();
    if(type==='coolant'||type==='thermal'){
      const channel=type==='coolant'?'y':'z';
      assert.ok(initial[channel]>0&&isolated[channel]===0&&restored[channel]>0);
    }else if(type==='power'){
      assert.ok(initial.x===0&&isolated.x>0);
      assert.ok(isolated.w===0&&restored.w>0);
    }else assert.ok(initial.x>0&&isolated.x===0);
    if(state.phase==='clear')respond(state,'next');
  }
});
