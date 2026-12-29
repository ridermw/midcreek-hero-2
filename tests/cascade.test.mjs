import test from 'node:test';
import assert from 'node:assert/strict';
import { createCascade, startRun, selectSite, finishOperation, sites, advanceCascade, advanceTool, switchLoad, tickPlant, runScore, outlook, serviceLevel, loopFlow } from '../game/cascade.mjs';
import { pickup, shoreline } from '../game/spill.mjs';
import { incident, respond, calibrate } from '../game/shift.mjs';
import { requestUse, heroStep, stepAway } from '../game/hero.mjs';
import { flightRecorder } from '../game/playback.mjs';

function start(options={}) {
  const state=createCascade(true,()=>.23);
  startRun(state,options.untimed);
  return state;
}

function atStation(state,id) {
  assert.equal(selectSite(state,id),true);
  const job=incident(state);
  state.player=job.target;
  state.lane=64;
  state.hero.yaw=0;
  assert.equal(requestUse(state,job),true);
  heroStep(state,job,.1);
  assert.equal(state.phase,'repair');
  return job;
}

function operate(state,locked=false) {
  const job=incident(state);
  respond(state,job.solution);
  if(locked)calibrate(state,job.sample.target);
  assert.equal(state.phase,'work');
  finishOperation(state);
}

test('three simultaneous faults can be isolated and resumed in a different order',()=>{
  const s=start(),water=incident(s);
  assert.equal(water.type,'coolant');
  assert.equal(sites(s).length,3);
  atStation(s,0);
  operate(s,true);
  assert.equal(s.step,1);
  assert.ok(stepAway(s));
  atStation(s,2);
  assert.equal(incident(s).type,'power');
  operate(s);
  operate(s);
  assert.equal(s.phase,'walk');
  assert.equal(s.history.length,1);
  assert.equal(selectSite(s,2),false);
  atStation(s,0);
  assert.equal(s.step,1);
  assert.equal(s.locked,1);
  operate(s,true);
  assert.equal(s.history[1].marks.score,2);
  atStation(s,1);
  operate(s);
  operate(s);
  assert.equal(s.phase,'done');
  assert.deepEqual(s.history.map(h=>h.type),['power','coolant','thermal']);
  assert.equal(s.marks,4);
});

test('load shedding buys time and costs delivered service; switching focus cannot quiet an unresolved leak',()=>{
  const live=start(),other=start(),shed=start();
  selectSite(other,2);
  switchLoad(shed);
  for(let i=0;i<600;i++)advanceCascade(live,1/60);
  advanceCascade(other,10);
  advanceCascade(shed,10);
  for(const key of ['temp','water','charge','deficit']){
    assert.ok(Math.abs(live.plant[key]-other.plant[key])<1e-7,key);
  }
  assert.ok(live.plant.water<100);
  assert.ok(shed.plant.temp<live.plant.temp);
  assert.ok(shed.plant.charge>live.plant.charge);
  assert.ok(shed.plant.deficit>live.plant.deficit);
  switchLoad(shed);
  assert.equal(shed.plant.shed,false);
});

test('isolation stops the loss but only a fresh seal returns cooling; recovering the bus changes demand',()=>{
  const isolated=start(),sealed=start(),power=start();
  for(const s of [isolated,sealed]){atStation(s,0);operate(s)}
  operate(sealed);
  atStation(power,2);
  operate(power);
  operate(power);
  for(const s of [isolated,sealed,power])advanceCascade(s,10);
  assert.equal(isolated.plant.water,100);
  assert.equal(sealed.plant.water,100);
  assert.ok(isolated.plant.temp>sealed.plant.temp);
  assert.equal(power.plant.charge,100);
  assert.ok(power.plant.temp>sealed.plant.temp);
  advanceCascade(isolated,180);
  assert.equal(isolated.phase,'lost');
  assert.ok(isolated.plant.trip);
  const failed=isolated.plant.time;
  advanceCascade(isolated,3);
  assert.equal(isolated.plant.time,failed);
});

test('in setpoint play decisions cost plant time but reading the controls does not',()=>{
  const s=start({untimed:true});
  tickPlant(s,120);
  assert.equal(s.plant.time,0);
  atStation(s,0);
  tickPlant(s,500);
  assert.equal(s.plant.time,0);
  operate(s,true);
  const parked=s.plant.time;
  assert.ok(parked>0);
  tickPlant(s,128);
  assert.equal(s.plant.time,parked);
  const still=s.plant.water;
  operate(s);
  assert.equal(s.plant.water,still);
});

test('manual order and shed time change the bill, and a precise reseal beats leaking through a rushed repair',()=>{
  const run=(low,precise)=>{
    const s=start();
    if(low)switchLoad(s);
    for(const i of [0,1,2]){
      advanceCascade(s,4.5);
      atStation(s,i);
      operate(s,precise);
      advanceCascade(s,2);
      operate(s,precise);
    }
    assert.equal(s.phase,'done');
    return runScore(s);
  };
  assert.ok(run(false,true)>run(true,true));
  assert.ok(run(false,true)>run(false,false));
});

test('returning to an earlier replay restores pending machine steps and continuous telemetry without aliasing live state',()=>{
  const s=start(),r=flightRecorder();
  r.remember(s,0);
  advanceCascade(s,2);
  r.remember(s,2);
  atStation(s,0);
  operate(s);
  r.remember(s,3);
  stepAway(s);
  selectSite(s,1);
  switchLoad(s);
  r.remember(s,3.1);
  r.open(false);
  r.seek(1);
  const sample=r.sample().state;
  assert.equal(sample.plant.shed,false);
  assert.equal(sites(sample)[0].step,0);
  assert.ok(Math.abs(sample.plant.water-(100-s.plant.leakRate))<.0001);
  sample.plant.sites[0].done=true;
  assert.equal(sites(s)[0].done,false);
  r.seek(3.1);
  assert.equal(sites(r.sample().state)[0].step,1);
});

test('a missed grip can exhaust a nearly empty cell, including on the last tool',()=>{
  const s=start();
  for(const i of [0,1,2]){
    atStation(s,i);
    operate(s,true);
    if(i===2)s.plant.charge=1.6;
    operate(s,i!==2);
  }
  assert.equal(s.phase,'lost');
  assert.equal(s.plant.trip,'Cell empty');
  assert.equal(s.history.length,2);
  assert.equal(runScore(s),0);
});

test('shedding buys a careful operator time without rewarding a wait at the live bus',()=>{
  function complete(wait) {
    const s=start();
    switchLoad(s);
    for(const i of [0,1,2]) {
      advanceCascade(s,5);
      atStation(s,i);
      advanceCascade(s,5.2);
      operate(s,true);
      advanceCascade(s,5.2+(i===2?wait:0));
      operate(s,true);
    }
    assert.equal(s.phase,'done');
    return s;
  }
  const careful=complete(0),waiting=complete(25);
  assert.ok(runScore(careful)>=60);
  assert.ok(waiting.plant.charge>careful.plant.charge);
  assert.ok(runScore(waiting)<runScore(careful));
});

test('the projected danger escalates before a trip and recedes after intervention',()=>{
  const s=start(),p=s.plant;
  assert.equal(p.alert,0);
  advanceCascade(s,outlook(p).remaining-3);
  assert.equal(p.alert,3);
  assert.equal(s.phase,'walk');
  switchLoad(s);
  atStation(s,0);
  operate(s,true);
  operate(s,true);
  assert.ok(p.alert<3);
  assert.equal(outlook(p).risk,'Cell empty');
});

test('shedding on an urgent warning during a stroke can rescue a power-first route at either pressure extreme',()=>{
  for(const roll of [0,.999]){
    const s=createCascade(true,()=>roll),p=s.plant;
    startRun(s);
    for(const [id,first,last] of [[2,7.5,13],[1,25,30],[0,43,48]]){
      const job=atStation(s,id);
      for(const target of [first,last]){
        const task=incident(s);
        respond(s,task.solution);
        while(p.time<target-.00001&&!p.trip){
          advanceCascade(s,Math.min(.1,target-p.time));
          if(!p.shed&&p.alert>=2) {
            const before=outlook(p);
            assert.ok(before.remaining>11,'warn early enough to intervene');
            assert.ok(switchLoad(s));
            assert.equal(s.phase,'work');
            assert.ok(outlook(p).spill<before.spill);
            assert.equal(selectSite(s,0),false);
          }
        }
        calibrate(s,task.sample.target);
        finishOperation(s);
      }
      assert.notEqual(s.phase,'lost',job.type+' '+p.trip);
    }
    assert.equal(s.phase,'done');
    assert.ok(p.peak<39.5&&p.water>0);
    assert.ok(serviceLevel(p)<70);
  }
});

test('each valve tooth reduces measured loss, including a parked handle and a command that spans several teeth',()=>{
  const totals=[];
  for(const steps of [1,30,144]){
    const s=start({untimed:true}),p=s.plant;
    const task=atStation(s,0);
    respond(s,task.solution);
    for(let i=1;i<=steps;i++)advanceTool(s,.5*i/steps);
    assert.equal(outlook(p).spill,p.leakRate/2);
    const water=p.water;
    advanceCascade(s,2);
    assert.ok(Math.abs(water-p.water-p.leakRate)<1e-6);
    for(let i=1;i<=steps;i++)advanceTool(s,.5+.5*i/steps);
    assert.equal(outlook(p).spill,0);
    finishOperation(s);
    assert.ok(Math.abs(p.time-4.5)<1e-6);
    totals.push(p.water);
  }
  assert.ok(Math.max(...totals)-Math.min(...totals)<1e-6);
});

test('the first projected trip matches the interrupted run, even across a long frame',()=>{
  for(const reason of ['Heat trip','Cell empty','Loop dry']) {
    const s=start(),p=s.plant;
    if(reason==='Cell empty')p.charge=3.74;
    if(reason==='Loop dry')p.water=2.71;
    const {remaining,risk}=outlook(p);
    assert.equal(risk,reason);
    advanceCascade(s,remaining-.1);
    assert.equal(s.phase,'walk');
    advanceCascade(s,8);
    assert.equal(p.trip,risk);
    assert.ok(Math.abs(p.time-remaining)<1e-6);
    assert.equal(loopFlow(p),0);
  }
});

test('spilled water spreads, stays underfoot at a different dispatch, then drains after isolation',()=>{
  const s=start(),p=s.plant;
  const wet=()=>pickup(s,incident(s),.285,1.215);
  const before=shoreline(p);
  assert.equal(wet(),0);
  selectSite(s,2);
  advanceCascade(s,12);
  const current=wet();
  assert.ok(current>.3);
  assert.ok(shoreline(p)>before);
  atStation(s,0);
  operate(s,true);
  assert.equal(wet(),current);
  const saved=p.water;
  operate(s,true);
  advanceCascade(s,25);
  assert.equal(p.water,saved);
  assert.ok(wet()<current*.25);
  assert.ok(loopFlow(p)>.8);
});

test('service is time-weighted and charging the bus increases risk until cooling returns',()=>{
  const s=start(),p=s.plant;
  const live=outlook(p);
  switchLoad(s);
  assert.ok(outlook(p).remaining>live.remaining);
  advanceCascade(s,2);
  atStation(s,2);
  operate(s,true);
  operate(s,true);
  const throttled=outlook(p);
  switchLoad(s);
  assert.ok(outlook(p).remaining<throttled.remaining);
  advanceCascade(s,2);
  assert.equal(serviceLevel(p),Math.round((.59+1)*50));
  atStation(s,0);
  operate(s,true);
  operate(s,true);
  atStation(s,1);
  operate(s,true);
  operate(s,true);
  assert.equal(outlook(p).remaining,Infinity);
});
