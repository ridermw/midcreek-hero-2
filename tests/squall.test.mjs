import test from 'node:test';
import assert from 'node:assert/strict';
import {createCascade,startRun,advanceCascade,advanceTool,tickPlant,switchLoad,finishOperation,
  selectSite,outlook,serviceLevel,waitUntil} from '../game/cascade.mjs';
import {createShift,incident,arrive,respond,calibrate} from '../game/shift.mjs';
import {startRelay,recordLead,handOver,startPartner,advanceRelay} from '../game/relay.mjs';
import {flightRecorder} from '../game/playback.mjs';
import {gridDown,frontWeather,cutAt,returnAt} from '../game/squall.mjs';

function storm(untimed=false){
  const s=createCascade(true,()=>.78);
  s.plant.squall=true;
  startRun(s,untimed);
  return s;
}

function fix(s,site,steps=2){
  assert.ok(selectSite(s,site));
  arrive(s);
  for(let k=0;k<steps;k++){
    const j=incident(s);
    respond(s,j.solution);
    calibrate(s,j.sample.target);
    finishOperation(s);
  }
}

test('a predicted outage has two exact edges; a long tool frame cannot skip the reserve drain',()=>{
  const a=storm(),b=storm();
  fix(a,2,1);
  fix(b,2,1);
  switchLoad(a);
  switchLoad(b);
  const duration=returnAt+2;
  advanceCascade(a,duration);
  for(let n=0;n<duration*120;n++)advanceCascade(b,1/120);
  for(const key of ['water','time','temp','low','charge','deficit','peak'])
    assert.ok(Math.abs(a.plant[key]-b.plant[key])<1e-6,key);
  assert.ok(a.plant.low<80&&a.plant.charge>a.plant.low);
  assert.equal(gridDown(a.plant),false);
  assert.equal(a.phase,'repair');
  const c=storm(true);
  advanceCascade(c,cutAt-1);
  fix(c,2,1);
  assert.ok(gridDown(c.plant));
  const charge=c.plant.charge;
  tickPlant(c,700);
  assert.equal(c.plant.charge,charge);
  respond(c,incident(c).solution);
  advanceTool(c,.5,.2);
  assert.ok(c.plant.charge<charge);
});

test('forecast predicts the first actual failure through a power cut, with a distinct recovery path',()=>{
  const fast=storm(),careful=storm();
  const before=structuredClone(fast.plant);
  const eta=outlook(fast.plant);
  assert.deepEqual(fast.plant,before);
  assert.equal(eta.risk,'Cell empty');
  advanceCascade(fast,returnAt+5);
  assert.equal(fast.plant.trip,eta.risk);
  assert.ok(fast.plant.time>cutAt&&fast.plant.time<returnAt);
  assert.ok(Math.abs(fast.plant.time-eta.remaining)<1e-7);
  advanceCascade(careful,cutAt);
  assert.ok(gridDown(careful.plant));
  switchLoad(careful);
  advanceCascade(careful,4);
  fix(careful,2);
  advanceCascade(careful,returnAt-cutAt-4);
  assert.ok(!gridDown(careful.plant)&&careful.plant.charge>10);
  assert.equal(careful.phase,'walk');
  assert.ok(serviceLevel(careful.plant)<serviceLevel(fast.plant));
});

test('finishing on reserve waits for utility power and awards no extra elapsed time on overshoot',()=>{
  const state=storm(true);
  switchLoad(state);
  for(const i of [0,2,1])fix(state,i);
  assert.equal(state.phase,'hold');
  assert.equal(waitUntil(state),returnAt);
  const reserve=state.plant.charge;
  advanceCascade(state,100);
  assert.equal(state.phase,'done');
  assert.equal(state.plant.time,returnAt);
  assert.ok(state.plant.charge<reserve);
  assert.equal(state.plant.load,1);
  assert.equal(state.history.length,3);
});

test('comparing loads predicts the charge at grid return without committing either choice',()=>{
  for(const at of [0,cutAt,returnAt-2]) {
    const state=storm();
    fix(state,0);
    fix(state,2,1);
    switchLoad(state);
    advanceCascade(state,at);
    const before=structuredClone(state.plant);
    for(const shed of [true,false]) {
      const plan=outlook(state.plant,shed);
      const run=structuredClone(state);
      if(!shed)switchLoad(run);
      advanceCascade(run,returnAt-at);
      assert.equal(run.plant.trip,'');
      assert.ok(Math.abs(plan.reserve-run.plant.charge)<1e-7);
    }
    assert.deepEqual(state.plant,before);
  }
  const p=storm().plant;
  assert.equal(outlook(p).reserve,undefined,'do not promise a reserve if the plant will trip');
  assert.ok(outlook(p,true).reserve>0);
});

test('both passes share the same weather clock; replay can revisit the flash without changing the real grid',()=>{
  const a=storm(true),r=flightRecorder();
  startRelay(a);
  recordLead(a);
  advanceCascade(a,6);
  fix(a,0);
  const b=handOver(a);
  startPartner(b);
  assert.equal(b.plant.squall,true);
  switchLoad(b);
  r.remember(b,0);
  advanceRelay(b,cutAt);
  r.remember(b,cutAt);
  assert.ok(gridDown(b.plant));
  assert.ok(frontWeather(b.plant).flash>.5);
  assert.equal(frontWeather(b.plant,true).flash,0);
  assert.equal(frontWeather({...b.plant,untimed:true}).flash,0);
  advanceRelay(b,returnAt-cutAt);
  r.remember(b,returnAt);
  assert.equal(b.history.length,1);
  r.open(false);
  r.seek(0);
  assert.ok(gridDown(r.sample().state.plant));
  assert.ok(!gridDown(b.plant));
  assert.equal(frontWeather(createShift().plant),null);
  const retry=createCascade(true);
  retry.plant.time=cutAt;
  assert.ok(!gridDown(retry.plant));
});
