import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlow } from '../game/jet.mjs';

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
