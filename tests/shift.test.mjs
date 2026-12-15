import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, incident, respond, arrive, readings } from '../game/shift.mjs';

test('inspection distinguishes a live rack, a partial repair and a healthy neighbor',()=>{
  const state=createShift();
  const normal=readings(state,1);
  assert.equal(readings(state,0)[1],30);
  respond(state,'dispatch');
  respond(state,'foot');
  arrive(state);
  respond(state,'Close valve');
  arrive(state);
  assert.equal(readings(state,0)[1],60);
  assert.deepEqual(readings(state,1),normal);
  respond(state,'Fit seal');
  arrive(state);
  assert.deepEqual(readings(state,0),normal);
});

test('rushing an action cannot skip the walk or a repair animation',()=>{
  const state=createShift();
  respond(state,'dispatch');
  respond(state,'foot');
  respond(state,'Close valve');
  assert.equal(state.phase,'walk');
  arrive(state);
  respond(state,'Close valve');
  respond(state,'Fit seal');
  assert.equal(state.phase,'work');
  arrive(state);
  assert.equal(state.phase,'repair');
  assert.equal(incident(state).solution,'Fit seal');
});

test('a wrong tool costs one mistake, leaves the rack active and allows recovery',()=>{
  const state=createShift();
  respond(state,'dispatch');
  respond(state,'cart');
  arrive(state);
  respond(state,'Fit seal');
  assert.equal(state.errors,1);
  assert.equal(state.phase,'repair');
  assert.match(state.hint,/flowing/);
  respond(state,'Close valve');
  arrive(state);
  assert.equal(state.hint,'');
  assert.equal(state.step,1);
});

test('four repairs clear the hall, including the remote suppression sequence',()=>{
  const state=createShift(false);
  for (const pair of [['Close valve','Fit seal'],['Clear vent','Spin up fan'],['Use backup','Boot switch'],['Isolate rack','Suppress']]) {
    respond(state,'dispatch');
    respond(state,'foot');
    arrive(state);
    for(const choice of pair) {
      assert.ok(incident(state).choices.includes(choice));
      respond(state,choice);
      arrive(state);
    }
    assert.ok(['clear','done'].includes(state.phase));
    respond(state,'next');
  }
  assert.equal(state.phase,'done');
  assert.equal(state.errors,0);
  assert.equal(state.ponytail,false);
});

test('saving cart charges for heavy kits can beat any outage order',()=>{
  for(const seed of [0,.28,.5,.72,.99]) {
    const state=createShift(true,true,()=>seed);
    for(let i=0;i<6;i++) {
      const heavy=['power','thermal'].includes(incident(state).type);
      respond(state,'dispatch');
      if (!state.cartCharges) {
        respond(state,'cart');
        assert.equal(state.phase,'route');
      }
      respond(state,heavy&&state.cartCharges?'cart':'foot');
      arrive(state);
      for(let step=0;step<2;step++) {
        respond(state,incident(state).solution);
        arrive(state);
      }
      respond(state,'next');
    }
    assert.equal(state.phase,'done');
    assert.equal(state.energy,2);
  }
});

test('exhaustion ends a challenge and only the last repair can spend the last unit',()=>{
  const state=createShift(true,true);
  state.energy=2;
  respond(state,'dispatch');
  respond(state,'foot');
  arrive(state);
  assert.equal(state.phase,'lost');
  const last=createShift(true,true);
  Object.assign(last,{index:5,step:1,energy:1,phase:'repair'});
  respond(last,incident(last).solution);
  arrive(last);
  assert.equal(last.energy,0);
  assert.equal(last.phase,'done');
});
