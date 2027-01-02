import test from 'node:test';
import assert from 'node:assert/strict';
import { readChronograph } from '../game/chronograph.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createCascade, startRun, advanceCascade } from '../game/cascade.mjs';

test('the sweep and elapsed display cross a minute and rewind together',()=>{
  const recorder=flightRecorder(), state=createShift();
  state.phase='walk';
  state.elapsed=59.5;
  recorder.remember(state,100);
  state.elapsed=61.5;
  recorder.remember(state,102);
  recorder.open(false);
  function at(cursor) {
    recorder.seek(cursor);
    const {state,job,time}=recorder.sample();
    return readChronograph(state,job,time);
  }
  const before=at(.25), after=at(.75);
  assert.equal(before.whole,59);
  assert.equal(after.whole,60);
  assert.ok(Math.abs(after.angle+Math.PI/120)<1e-10);
  assert.deepEqual(at(.25),before);
});

test('Cascade measures stopped and reduced-motion plant seconds, not animation time',()=>{
  const state=createCascade(true,()=>.31);
  startRun(state,true);
  const read=()=>readChronograph(state,incident(state),42.5);
  assert.equal(read().whole,0);
  advanceCascade(state,5.3);
  const sweep=read();
  state.reduced=true;
  assert.equal(read().whole,5);
  assert.notEqual(read().angle,sweep.angle);
  const tick=read().angle;
  advanceCascade(state,.4);
  assert.equal(read().angle,tick);
  advanceCascade(state,.6);
  assert.notEqual(read().angle,tick);
});

test('reserve and alarms follow the plant independently of an ordinary feed repair',()=>{
  const state=createCascade(false,()=>.31);
  const read=()=>readChronograph(state,incident(state),0);
  const offline=read();
  state.plant.sites[2].step=1;
  state.plant.charge=38;
  const restored=read();
  assert.equal(restored.bars,2);
  assert.notEqual(offline.tint,restored.tint);
  state.plant.trip='Loop dry';
  assert.notEqual(read().tint,restored.tint);

  const ordinary=createShift();
  ordinary.index=ordinary.jobs.findIndex(([type])=>type==='power');
  assert.equal(readChronograph(ordinary,incident(ordinary),0).tint,offline.tint);
  ordinary.step=1;
  assert.equal(readChronograph(ordinary,incident(ordinary),0).tint,restored.tint);
});
