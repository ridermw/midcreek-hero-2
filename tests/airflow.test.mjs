import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, NormalBlending } from 'three';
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
  return {state,draw};
}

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
