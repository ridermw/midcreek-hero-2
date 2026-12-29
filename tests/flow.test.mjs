import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { createFlow, createJet } from '../game/jet.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createShift } from '../game/shift.mjs';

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
