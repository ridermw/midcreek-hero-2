import test from 'node:test';
import assert from 'node:assert/strict';
import { journey, travel, pose } from '../game/motion.mjs';
import { createShift, incident, faults } from '../game/shift.mjs';

test('cart reaches both ramp crossings, turns along the aisle and returns to the rack face',()=>{
  const path=journey(-128,50,true);
  const samples=[0,66,244,310].map(d=>travel(path,d/path.distance));
  assert.deepEqual(samples.map(s=>[s.player,s.lane]),[[-128,64],[-128,130],[50,130],[50,64]]);
  assert.deepEqual(samples.map(s=>[s.facing,s.away]),[[-1,false],[1,false],[1,true],[1,true]]);
  assert.equal(travel(journey(50,-94,false),.5).away,true);
});

test('hands stay on the cart bar as boots alternate and the crew turns',()=>{
  const state=createShift();
  const path=journey(50,-94,true);
  for(let i=0;i<=100;i++) {
    Object.assign(state,travel(path,i/100),{phase:'walk',route:'cart'});
    const {hands}=pose(state,incident(state));
    assert.equal(hands[0][0]-hands[1][0],17);
    assert.equal(Math.abs(hands[0][1]-hands[1][1]),12);
    assert.equal(hands[0][1]+hands[1][1],-150);
  }
});

test('all eight repair beats return to rest and reach distinct work points',()=>{
  const targets=new Set();
  for(const [type,fault] of Object.entries(faults)) for(const [,solution] of fault.steps) {
    const sample=progress=>pose({phase:'work',progress},{type,solution});
    assert.deepEqual(sample(0).hands,sample(1).hands);
    const mid=sample(.5);
    assert.equal(mid.kneel,type==='coolant'?1:0);
    targets.add(JSON.stringify(mid.hands));
  }
  assert.equal(targets.size,8);
});
