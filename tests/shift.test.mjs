import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, incident, respond, arrive, readings, advancePlant, trace, survey, calibration, calibrate, routes, reservePlan, relief } from '../game/shift.mjs';

function challengeCall(type,alternate=false) {
  const state=createShift(true,true,()=>alternate ? .99 : 0);
  state.index=state.jobs.findIndex(([kind])=>kind===type);
  return state;
}

function startRepair(state) {
  respond(state,'dispatch');
  respond(state,'foot');
  arrive(state);
}

test('the dispatch forecast accounts for future heavy kits before a light cart trip commits the last charge',()=>{
  const state=createShift(true,true,()=>.99);
  state.jobs=[['fire',-2],['power',1],['thermal',0]];
  state.energy=17;
  state.cartCharges=1;
  respond(state,'dispatch');
  assert.equal(reservePlan(state).minimum,17);
  assert.equal(reservePlan(state,'foot').margin,0);
  assert.equal(reservePlan(state,'cart').margin,-4);
  assert.equal(state.energy,17);
  respond(state,'foot');
  assert.equal(reservePlan(state).minimum,15);
  arrive(state);
  respond(state,incident(state).solution);
  assert.equal(reservePlan(state).margin,0);
  arrive(state);
  respond(state,incident(state).choices.find(c=>c!==incident(state).solution));
  assert.equal(reservePlan(state).margin,-2);
});

test('a fire cordon prevents collecting the cart in front of the affected bay without spending a charge',()=>{
  const draws=[.99,.99,.25,.99,.99];
  const state=createShift(true,true,()=>draws.shift()??0);
  startRepair(state);
  for(let i=0;i<2;i++){
    respond(state,incident(state).solution);
    arrive(state);
  }
  respond(state,'next');
  respond(state,'dispatch');
  assert.equal(incident(state).type,'fire');
  assert.equal(routes(state).blocked,true);
  const energy=state.energy;
  respond(state,'cart');
  assert.equal(state.phase,'route');
  assert.equal(state.energy,energy);
  assert.equal(state.cartCharges,2);
  respond(state,'foot');
  arrive(state);
  assert.equal(state.phase,'repair');
});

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

test('pressure affects nearby readings; tracing the fault gives relief only once',()=>{
  const state=createShift();
  const normal=readings(state,-1);
  startRepair(state);
  advancePlant(state,60);
  const near=readings(state,-1), far=readings(state,-2);
  assert.ok(near[2]<far[2] && far[2]<normal[2]);
  assert.deepEqual(readings(state,1),near);
  assert.deepEqual(readings(state,-3),normal);

  state.scan=true;
  trace(state,-1);
  assert.equal(state.traces,0);
  trace(state,0);
  const relieved=readings(state,-1);
  assert.ok(relieved[2]>near[2]);
  trace(state,0);
  assert.equal(state.traces,1);
  assert.deepEqual(readings(state,-1),relieved);
  state.inspect=null;
  for(const choice of ['Close valve','Fit seal']) {
    state.prepared=2.8;
    respond(state,choice);
    arrive(state);
  }
  assert.deepEqual(readings(state,-1),normal);
  assert.deepEqual(state.history[0].marks,{direct:false,clean:true,score:1});
});

test('alternate diagnoses change the evidence and require the matching two-step repair',()=>{
  for(const [type,signal,value,unit,first,second] of [
    ['coolant',/collar/i,4.6,'bar','Close valve','Tighten clamp'],
    ['thermal',/filter/i,24,'°C','Change filter','Spin up fan'],
    ['power',/locked out/i,480,'V','Reset feed','Boot switch'],
  ]) {
    const standard=challengeCall(type), state=challengeCall(type,true);
    const base=incident(standard), job=incident(state);
    assert.notEqual(job.symptom,base.symptom);
    assert.match(job.telemetry,signal);
    assert.notDeepEqual(readings(state,job.bay),readings(standard,base.bay));
    const dial=calibration(state);
    assert.deepEqual([dial.value,dial.unit],[value,unit]);
    assert.ok(dial.choices.includes(value));
    startRepair(state);
    for(const choice of [first,second]) {
      const {choices}=incident(state);
      assert.equal(new Set(choices).size,3);
      assert.ok(choices.includes(choice));
      respond(state,choice);
      arrive(state);
    }
    assert.equal(state.phase,'clear',type);
    assert.equal(state.errors,0);
  }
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

test('field sampling widens the lock band only for the measured alarm and preserves diagnosis credit',()=>{
  const state=challengeCall('thermal',true);
  const job=incident(state);
  state.patrol={z:-1};
  assert.equal(survey(state,job.bay),false);
  state.patrol.z=1.8;
  assert.equal(survey(state,job.bay+1),false);
  assert.equal(survey(state,job.bay),true);
  state.patrol=null;
  startRepair(state);
  for(const [pick,early] of [['Change filter',.48],['Spin up fan',.55]]){
    respond(state,pick);
    state.progress=early;
    assert.equal(calibrate(state),true);
    arrive(state);
  }
  assert.equal(state.history[0].marks.score,2);
  respond(state,'next');
  assert.equal(state.surveyed,false);
  const solo=challengeCall('thermal',true);
  startRepair(solo);
  respond(solo,'Change filter');
  solo.progress=.48;
  assert.equal(calibrate(solo),false);
});

test('measurements identify the failing component before the assisted explanation',()=>{
  for(const alternate of [true,false]) {
    for(const type of ['coolant','thermal','power']) {
      const state=challengeCall(type,alternate);
      startRepair(state);
      if(type==='coolant'){
        respond(state,'Close valve');
        arrive(state);
      }
      const {sample,symptom,solution}=incident(state);
      assert.doesNotMatch(symptom,/clogged|blocked|shifted|loose|split|locked|saturated/i);
      const measured=Number.parseFloat(sample.reading);
      if(type==='thermal')assert.equal(solution,measured>100?'Change filter':'Clear vent');
      if(type==='power')assert.equal(solution,measured===0?'Use backup':'Reset feed');
      if(type==='coolant')assert.equal(solution,Number.parseFloat(sample.reference.slice(5))>.5?'Tighten clamp':'Fit seal');
    }
  }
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

test('the same damaged union passes more coolant at a higher measured pressure',()=>{
  const low=incident(challengeCall('coolant',false)).sample;
  const high=incident(challengeCall('coolant',true)).sample;
  assert.match(low.caption,/2\.3 bar.*13 L\/min/);
  assert.match(high.caption,/4\.6 bar.*18 L\/min/);
  assert.match(incident(createShift()).sample.caption,/2\.8 bar.*14 L\/min/);
});

test('a sampled pressure persists across isolation; untimed credit follows the entire run',()=>{
  const signals=new Set();
  for(const n of [.12,.36,.61,.87]) {
    const state=createShift(true,true,()=>n);
    state.index=state.jobs.findIndex(([kind])=>kind==='coolant');
    const measured=incident(state).sample;
    signals.add(measured.reading);
    startRepair(state);
    respond(state,'Close valve');
    state.progress=.55;
    assert.equal(calibrate(state),true);
    assert.equal(state.usedSetpoint,false);
    arrive(state);
    assert.equal(incident(state).sample.reading,measured.reading);
    state.prepared=Number.parseFloat(measured.reading);
    respond(state,incident(state).solution);
    arrive(state);
    assert.equal(state.history[0].marks.score,2);
    respond(state,'next');
    assert.equal(state.usedSetpoint,true);
  }
  assert.ok(signals.size>2);
});

test('a wrong diagnosis costs two energy and the direct mark; an unavailable action costs nothing',()=>{
  const state=challengeCall('thermal',true);
  startRepair(state);
  const energy=state.energy;
  respond(state,'Use backup');
  assert.equal(state.energy,energy);
  assert.equal(state.errors,0);
  respond(state,'Clear vent');
  assert.equal(state.energy,energy-2);
  assert.equal(state.phase,'repair');
  assert.match(state.hint,/filter/i);

  state.prepared=24;
  respond(state,'Change filter');
  arrive(state);
  respond(state,'Spin up fan');
  arrive(state);
  const [call]=state.history;
  assert.equal(call.errors,1);
  assert.equal(call.locked,1,'one setpoint must not lock both steps');
  assert.deepEqual(call.marks,{direct:false,clean:false,score:0});
});

test('timed locks and untimed setpoints give identical results, without retries or duplicate marks',()=>{
  function suppress(untimed,firstHit) {
    const state=challengeCall('fire');
    startRepair(state);
    advancePlant(state,10);
    for(const [choice,hit] of [['Isolate rack',firstHit],['Suppress',true]]) {
      const before=state.pressure;
      if(untimed) {
        const {choices}=calibration(state);
        assert.ok(choices.includes(0));
        state.prepared=hit ? 0 : choices.find(n=>n!==0);
      }
      respond(state,choice);
      if(!untimed) {
        state.progress=hit ? .6 : .1;
        calibrate(state);
      }
      assert.ok(hit ? state.pressure<before : state.pressure>before);
      state.progress=.6;
      calibrate(state);
      arrive(state);
    }
    arrive(state);
    const score=firstHit ? 2 : 1;
    assert.equal(state.precise,score);
    assert.equal(state.marks,score);
    assert.equal(state.history.length,1);
    assert.deepEqual(state.history[0].marks,{direct:true,clean:firstHit,score});
    return {history:state.history,energy:state.energy};
  }
  for(const hit of [true,false]) assert.deepEqual(suppress(true,hit),suppress(false,hit));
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

// Enumerate each possible draw of the shuffle. Two pairs of calls share a type.
function* shuffleDraws(n) {
  if(n===1) { yield []; return; }
  for(const rest of shuffleDraws(n-1)) {
    for(let i=0;i<n;i++) yield [(i+.5)/n,...rest];
  }
}

test('reserve loans keep every order recoverable on foot after repeated mistakes without padding a fresh run',()=>{
  const orders=new Set();
  for(const draws of shuffleDraws(6)){
    const s=createShift(true,true,()=>draws.shift()??.5);
    const order=s.jobs.map(([type])=>type).join('/');
    if(orders.has(order))continue;
    orders.add(order);
    assert.equal(relief(s),false);
    for(let i=0;i<6;i++){
      respond(s,'dispatch');
      if(reservePlan(s,'foot').margin<0)assert.ok(relief(s));
      respond(s,'foot');
      arrive(s);
      const job=incident(s);
      if(reservePlan(s).margin<2)assert.ok(relief(s));
      respond(s,job.choices.find(c=>c!==job.solution));
      for(let n=0;n<2;n++){
        respond(s,incident(s).solution);
        arrive(s);
      }
      respond(s,'next');
    }
    assert.equal(s.phase,'done');
    assert.ok(s.borrowed>0);
    assert.equal(s.errors,6);
  }
  assert.equal(orders.size,180);
});

for(const calibrated of [false,true]) test(`saving the cart for heavy kits wins all 180 orders ${calibrated?'with':'without'} precision marks`,()=>{
  const orders=new Set();
  for(const draws of shuffleDraws(6)) {
    const state=createShift(true,true,()=>draws.shift()??(calibrated ? .99 : 0));
    const order=state.jobs.map(([type])=>type).join(' ');
    if(orders.has(order)) continue;
    orders.add(order);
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
        if(calibrated) state.prepared=calibration(state).value;
        respond(state,incident(state).solution);
        arrive(state);
      }
      respond(state,'next');
    }
    assert.equal(state.phase,'done',order);
    assert.equal(state.energy,2,order);
    assert.equal(state.marks,calibrated ? 12 : 6,order);
  }
  assert.equal(orders.size,180);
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
