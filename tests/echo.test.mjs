import test from 'node:test';
import assert from 'node:assert/strict';
import { startEcho, listen, locate, receiver, nextEcho, faceEcho } from '../game/echo.mjs';
import { heroStep } from '../game/hero.mjs';
import { steer } from '../game/patrol.mjs';
import { arrive, incident, respond } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';

test('two spaced floor receivers resolve an unseen fault from quantized sound travel, not a bay lookup',()=>{
  const state=startEcho(false,()=>.24);
  assert.equal(state.phase,'listen');
  assert.ok(!state.ponytail&&state.hero.free);
  assert.equal(state.hero.yaw,Math.PI/2);
  state.jobs[0]=['coolant',1];
  state.player=1.2*60;
  state.lane=1.865*60;
  assert.equal(listen(state),'ping');
  assert.equal(state.echo.pins[0].ms,5);
  assert.equal(locate(state.echo.pins),null);
  state.lane=3.07*60;
  assert.equal(listen(state),'blocked');
  assert.equal(state.echo.pins.length,1);
  state.player-=2.75*60;
  assert.equal(listen(state),'ping');
  const pins=state.echo.pins;
  assert.ok(Math.abs(locate(pins)-1.2)<.04);
  state.jobs[0]=['coolant',-5];
  assert.equal(incident(state).rack,'B02');
  assert.ok(Math.abs(locate(pins)-1.2)<.04);
  assert.equal(receiver(state).target,1);
});

test('an echo still requires physical verification, and a wrong lock costs the direct mark without losing the fix',()=>{
  const state=startEcho(true,()=>.99);
  const deck=flightRecorder();
  const visited=new Set();
  for(let i=0;i<3;i++) {
    const job=incident(state);
    assert.ok(!visited.has(job.bay));
    visited.add(job.bay);
    assert.equal(state.echo.pins.length,0);
    state.lane=-2*60;
    assert.equal(listen(state),'blocked');
    state.player=-2.6*60;
    state.lane=120;
    assert.equal(listen(state),'ping');
    if(!i)deck.remember(state,0);
    state.player=0;
    assert.equal(listen(state),'ping');
    if(!i)deck.remember(state,.1);
    assert.equal(listen(state),'blocked');
    const bay=receiver(state).target;
    assert.equal(job.bay,bay);
    state.hero.yaw=0;
    state.lane=66;
    state.player=(bay-.5)*48;
    assert.equal(listen(state),'wrong');
    assert.equal(state.echo.pins.length,2);
    state.player=(bay+.5)*48;
    state.hero.yaw=Math.PI;
    assert.equal(listen(state),'blocked');
    state.hero.yaw=0;
    assert.equal(listen(state),'found');
    assert.equal(state.phase,'walk');
    assert.equal(listen(state),'blocked');
    arrive(state);
    for(let step=0;step<2;step++) {
      respond(state,incident(state).solution);
      arrive(state);
    }
    assert.equal(state.history.at(-1).marks.direct,false);
    if(i<2)nextEcho(state);
  }
  assert.equal(state.phase,'done');
  deck.open(false);
  deck.seek(0);
  assert.equal(deck.sample().state.echo.pins.length,1);
  deck.seek(.1);
  assert.equal(deck.sample().state.echo.pins.length,2);
});

test('full-length and oblique baselines identify all eligible cabinets without depending on frame rate',()=>{
  for(let bay=-5;bay<=2;bay++)for(const [a,b] of [[-6,-4.39],[6.96,8.63],[-4.1,8.46],[2.7,-2.2]]) {
    const state=startEcho(true,()=>.4);
    state.jobs[0]=['thermal',bay];
    state.player=a*60;
    state.lane=45;
    listen(state);
    state.player=b*60;
    state.lane=180;
    listen(state);
    assert.equal(receiver(state).target,bay);
  }
});

test('the face action lines up a short walk when standing just across a bay seam',()=>{
  const state=startEcho(true,()=>.5);
  state.jobs[0]=['thermal',-1];
  const job=incident(state);
  listen(state);
  state.player=.06*60;
  listen(state);
  faceEcho(state);
  heroStep(state,job,1.5);
  steer(state.hero,'KeyW',true);
  heroStep(state,job,.28);
  steer(state.hero,'KeyW',false);
  heroStep(state,job,.25);
  faceEcho(state);
  heroStep(state,job,1.4);
  assert.equal(listen(state),'found');
});
