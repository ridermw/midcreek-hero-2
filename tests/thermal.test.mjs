import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, respond, incident, arrive, callMarks } from '../game/shift.mjs';
import { duration, probeAction, reading, runPulse, width } from '../game/thermal.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { seeded } from '../game/random.mjs';

test('each pulse exposes only the damaged bay, and its repair leads to the next blind search',()=>{
  for(const random of [()=>0,()=>.999,seeded(39),seeded(722)]) {
    const state=createShift(true,false,random,true);
    for(let i=0;i<3;i++) {
      const {sweep}=state;
      assert.equal(state.phase,'hunt');
      respond(state,'dispatch');
      probeAction(state,'tag');
      assert.equal(state.phase,'hunt');
      assert.equal(reading(state).change,0);
      probeAction(state,'pulse');
      assert.equal(runPulse(state,1),false);
      assert.equal(runPulse(state,2),true);
      assert.equal(runPulse(state,2),false);
      const matches=[];
      for(let j=0;j<width;j++) {
        const {change}=reading(state);
        assert.equal(sweep.matches(Number(change.toFixed(1))),sweep.matches(change));
        if(sweep.matches(change))matches.push(state.inspect);
        probeAction(state,'next');
      }
      assert.deepEqual(matches,[incident(state).bay]);
      probeAction(state,'select',matches[0]);
      assert.equal(probeAction(state,'tag'),'precision');
      assert.equal(state.inspect,null);
      assert.equal(state.phase,'ready');
      respond(state,'dispatch');respond(state,'foot');arrive(state);
      for(let j=0;j<2;j++){
        respond(state,incident(state).solution);
        arrive(state);
      }
      if(i<2)respond(state,'next');
    }
    assert.equal(state.phase,'done');
    assert.equal(state.marks,3);
  }
});

test('a repeated pulse is a measurement, not a fresh attempt at the direct mark',()=>{
  const state=createShift(true,false,()=>0,true);
  state.reduced=true;
  probeAction(state,'pulse');
  const idle=reading(state);
  assert.equal(state.pulse,duration);
  assert.equal(probeAction(state,'tag'),'wrong');
  probeAction(state,'pulse');
  assert.deepEqual(reading(state),idle);
  probeAction(state,'previous');
  assert.equal(probeAction(state,'tag'),'precision');
  assert.equal(callMarks(state).direct,false);
});

test('an interpolated scan is independent of render rate, live selection and replay seeking',()=>{
  const state=createShift(true,false,()=>.49,true);
  const film=flightRecorder();
  probeAction(state,'pulse');
  runPulse(state,.5);
  film.remember(state,.5);
  runPulse(state,1);
  film.remember(state,1.5);
  probeAction(state,'next');
  probeAction(state,'infrared');
  film.remember(state,2);
  film.open(false);
  film.seek(.5);
  const result=film.sample().state;
  const control=createShift(true,false,()=>.49,true);
  probeAction(control,'pulse');
  for(let i=0;i<120;i++)runPulse(control,1/120);
  assert.ok(Math.abs(reading(result).now-reading(control).now)<1e-8);
  assert.notEqual(result.inspect,state.inspect);
  assert.ok(result.infrared&&!state.infrared);
  assert.equal(state.pulse,1.5);
});
