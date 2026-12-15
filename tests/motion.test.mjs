import test from 'node:test';
import assert from 'node:assert/strict';
import { dock, journey, travel, pose } from '../game/motion.mjs';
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
    assert.ok(Math.abs(hands[0][0]-hands[1][0]-17)<1e-10);
    assert.equal(Math.abs(hands[0][1]-hands[1][1]),12);
    assert.ok(hands.every(([,y])=>y>=-94 && y<=-60));
  }
});

test('cart stays docked during collection and follows a continuous path through both corners',()=>{
  for(const [from,to,parked] of [[-128,50,-128],[50,-94,-128],[-94,98,50],[50,-94,50]]) {
    const path=journey(from,to,true,parked);
    let last=[parked-64+dock[0],(parked+64)*.63+dock[1]];
    let jump=0;
    for(let d=0;d<=path.distance;d++) {
      const s=travel(path,d/path.distance);
      if(d<path.pickup) { assert.ok(s.collecting);continue; }
      const next=[s.player-s.lane+s.offset[0],(s.player+s.lane)*.63+s.offset[1]];
      jump=Math.max(jump,Math.hypot(next[0]-last[0],next[1]-last[1]));
      last=next;
    }
    assert.ok(jump<6,`largest displacement per world unit was ${jump}`);
    assert.deepEqual(last,[to-64+dock[0],(to+64)*.63+dock[1]]);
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
