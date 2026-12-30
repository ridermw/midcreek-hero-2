import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, NormalBlending, Raycaster, Vector3 } from 'three';
import { createIncidents } from '../game/incidents.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createShift, incident } from '../game/shift.mjs';

function vent() {
  const state=createShift(), scene=new Group(), calls=createIncidents(scene);
  state.index=1;
  state.phase='work';
  function draw(t,source=state) {
    calls.update(source,incident(source),t,.1);
    const grains=[];
    scene.traverseVisible(({geometry,material})=>{
      if(!geometry?.isInstancedBufferGeometry || material.blending!==NormalBlending)return;
      const {center}=geometry.attributes;
      for(let i=0;i<geometry.instanceCount;i++){
        grains.push([center.getX(i),center.getY(i),center.getZ(i)]);
      }
    });
    return grains;
  }
  return {state,draw,scene};
}

test('relief vanes shudder at stall, draw in with the rotor and hold still in reduced motion',()=>{
  const {state,draw,scene}=vent();
  function reach(t,source) {
    draw(t,source);
    const vanes=scene.getObjectByName('Relief shutters');
    assert.ok(vanes?.visible);
    vanes.geometry.computeBoundingBox();
    const pose=new Matrix4();
    vanes.getMatrixAt(0,pose);
    return new Vector3(0,vanes.geometry.boundingBox.min.y,0).applyMatrix4(pose).z;
  }
  const idle=reach(0);
  assert.ok(Math.abs(reach(.25)-idle)>.008);
  state.step=1;
  const stopped=reach(.5);
  state.progress=.6;
  assert.ok(reach(.75)<stopped-.05);
  const replay={...state,replaying:true,step:0,progress:0,alternate:[false,true]};
  assert.equal(reach(0,replay),idle);
  assert.ok(reach(.75)<stopped-.05);
  state.reduced=true;
  state.step=state.progress=0;
  assert.equal(reach(1),reach(2));
});

test('the dropped transfer knife crosses to the live feed, stays seated during boot and replays either throw',()=>{
  const {state,draw,scene}=vent();
  state.index=2;
  function tip(t,source) {
    draw(t,source);
    const arm=scene.getObjectByName('Transfer knife');
    assert.ok(arm?.visible);
    arm.geometry.computeBoundingBox();
    return new Vector3(0,arm.geometry.boundingBox.max.y,0).applyQuaternion(arm.quaternion);
  }
  for(const alternate of [false,true]) {
    state.alternate[2]=alternate;
    state.step=state.progress=0;
    const down=tip(0);
    state.progress=.7;
    const up=tip(.7);
    assert.ok((alternate?1:-1)*down.x>.2 && down.x*up.x<0 && up.y-down.y>.12);
    state.step=1;
    state.progress=.42;
    assert.deepEqual(tip(1),up);
    const replay={...state,replaying:true,step:0,progress:0};
    assert.deepEqual(tip(0,replay),down);
    assert.deepEqual(tip(1),up);

    // The parked batch must retain the same contact even if this pooled
    // panel was previously archived with the opposite feed selected.
    const arm=scene.getObjectByName('Transfer knife');
    const eye=arm.localToWorld(arm.geometry.boundingBox.getCenter(new Vector3()));
    eye.z+=.5;
    const ray=new Raycaster(eye,new Vector3(0,0,-1));
    const hit=ray.intersectObject(arm)[0];
    draw(2,{...replay,index:1,history:[incident(state)]});
    scene.updateMatrixWorld(true);
    const parked=arm.parent.children.filter(m=>m.visible && !m.material.transparent);
    const contact=ray.intersectObjects(parked)[0];
    assert.ok(contact && Math.abs(hit.distance-contact.distance)<1e-5);
    assert.deepEqual(tip(1),up);
  }
});

test('loose lint falls during a manual regrip, settles in place, and only a new sweep sheds more',()=>{
  const {state,draw}=vent();
  const idle=draw(0).length;
  state.progress=.37;
  const fresh=draw(.1).slice(idle);
  assert.ok(fresh.length>0 && fresh.every(([,y])=>y>1.2));
  const loose=draw(.9).slice(idle);
  assert.equal(loose.length,fresh.length);
  assert.ok(loose.some(([,y])=>y<.01) && loose.some(([,y])=>y>.3));
  const settled=draw(1.8).slice(idle);
  assert.ok(settled.length && settled.every(([,y])=>y>0 && y<.01));
  assert.deepEqual(draw(2).slice(idle),settled);
  assert.equal(draw(3).length,idle);
  state.progress=.54;
  assert.ok(draw(3.1).length>idle);
});

test('seeking across the two brush strokes restores the same airborne lint without restarting live flight',()=>{
  const {state,draw}=vent(), recorder=flightRecorder();
  const frames=[0,.36,.36,.59,.8].map((travel,i)=>{
    state.progress=travel;
    const grains=draw(i/4);
    recorder.remember(state,i/4);
    return grains;
  });
  assert.notEqual(frames[2].length,frames[3].length);
  recorder.open(false);
  for(const i of [1,3,2,0,4,2]) {
    recorder.seek(i/4);
    const sample=recorder.sample();
    assert.deepEqual(draw(sample.time,sample.state),frames[i]);
  }
  assert.deepEqual(draw(1),frames[4]);
  state.reduced=true;
  assert.deepEqual(draw(1.1),[]);
});
