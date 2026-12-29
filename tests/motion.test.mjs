import test from 'node:test';
import assert from 'node:assert/strict';
import { dock, journey, travel, stride, pose } from '../game/motion.mjs';
import { createShift, incident, faults } from '../game/shift.mjs';

test('cart reaches both ramp crossings, turns along the aisle and returns to the rack face',()=>{
  const path=journey(-128,50,true);
  const samples=[0,66,244,310].map(d=>travel(path,d/path.distance));
  assert.deepEqual(samples.map(s=>[s.player,s.lane]),[[-128,64],[-128,130],[50,130],[50,64]]);
  assert.deepEqual(samples.map(s=>[s.facing,s.away]),[[-1,false],[1,false],[1,true],[1,true]]);
  assert.equal(travel(journey(50,-94,false),.5).away,true);
});

test('walking and pushing accelerate from rest, cruise and brake at the destination',()=>{
  for(const cart of [false,true]) {
    const path=journey(-128,50,cart);
    const at=t=>stride(path,t);
    const displacement=t=>{
      const a=at(t), b=at(t+.05);
      return Math.hypot(b.player-a.player,b.lane-a.lane);
    };
    const [start,rising,cruise,steady,falling,stop]=[0,.05,.3,.6,.9,.95].map(displacement);
    assert.ok(0<start && start<rising && rising<cruise);
    assert.ok(Math.abs(cruise-steady)<1e-9);
    assert.ok(steady>falling && falling>stop && stop>0);
    assert.deepEqual([at(0).speed,at(1).speed],[0,0]);
    assert.deepEqual([at(1).player,at(1).lane],[50,64]);
  }
});

test('fire dispatch crosses the burning bay in the outer aisle, even to collect the cart',()=>{
  const state=createShift();
  state.index=state.jobs.findIndex(([type])=>type==='fire');
  const {bay,target}=incident(state);
  const center=bay*48+24;
  for(const [cart,parked,collecting] of [[false,98,false],[true,98,false],[true,-128,true]]) {
    const path=journey(98,target,cart,parked,false,true);
    const crossing=Array.from({length:501},(_,i)=>stride(path,i/500))
      .filter(s=>Math.abs(s.player-center)<24);
    assert.ok(crossing.length>0);
    assert.ok(crossing.every(s=>s.lane>130 && s.collecting===collecting));
    const end=stride(path,1);
    assert.deepEqual([end.player,end.lane],[target,64]);
  }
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

test('alternate service actions reach the same fixtures as the standard repairs',()=>{
  const state=createShift(true,true,()=>.99);
  const work={phase:'work',progress:.5};
  for(const [type,step,fixture] of [['coolant',1,'Fit seal'],['thermal',0,'Clear vent'],['power',0,'Use backup']]) {
    state.index=state.jobs.findIndex(([kind])=>kind===type);
    state.step=step;
    const job=incident(state);
    assert.notEqual(job.solution,fixture);
    assert.deepEqual(pose(work,job).hands,pose(work,{type,solution:fixture}).hands);
  }
});
