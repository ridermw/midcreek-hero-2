import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, incident, respond, arrive } from '../game/shift.mjs';

test('rushing an action cannot skip the walk or a repair animation',()=>{
  const state=createShift();
  respond(state,'dispatch');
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
