import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, incident } from '../game/shift.mjs';
import { driveFor, driveStep, stroke } from '../game/drive.mjs';
import { canStand, patrolStep, resetPatrol, steer, stopPatrol } from '../game/patrol.mjs';

test('a seated tool waits for effort, coasts on release, and finishes without more input',()=>{
  const drive=driveFor(incident(createShift()));
  for(let i=0;i<30;i++)driveStep(drive,1/60);
  const seated=drive.travel;
  for(let i=0;i<30;i++)driveStep(drive,1/60);
  assert.equal(drive.travel,seated);
  stroke(drive,0,0,Math.PI*.6);
  driveStep(drive,1/60);
  const pushed=drive.travel;
  assert.ok(pushed>seated);
  driveStep(drive,1/60);
  assert.ok(drive.travel>pushed);
  drive.finish=true;
  for(let i=0;i<60;i++)driveStep(drive,1/60);
  assert.equal(drive.travel,1);
});

test('one shaft follows the same clock at 30 Hz and 120 Hz',()=>{
  function advance(fps){
    const drive=driveFor(incident(createShift()));
    drive.held=true;
    for(let i=0;i<fps;i++)driveStep(drive,1/fps);
    return drive.travel;
  }
  assert.ok(Math.abs(advance(30)-advance(120))<.001);
});

test('a reset lifts the transfer handle while a replacement filter slides down',()=>{
  for(const [type,sign] of [['thermal',1],['power',-1]]){
    const state=createShift(true,true,()=>.99);
    state.index=state.jobs.findIndex(([kind])=>kind===type);
    const drive=driveFor(incident(state));
    for(let i=0;i<5;i++)driveStep(drive,.05);
    const stop=drive.travel;
    stroke(drive,0,-sign*.22,0);
    assert.equal(driveStep(drive,.05),stop);
    stroke(drive,0,sign*.22,0);
    assert.ok(driveStep(drive,.05)>stop);
  }
});

test('the observer can walk along the row, cannot cross a rack, and stops on pause',()=>{
  const state=createShift();
  const job=incident(state);
  resetPatrol(state,job);
  const p=state.patrol;
  p.yaw=0;
  p.x=.4;
  steer(p,'KeyW',true);
  patrolStep(state,job,2);
  assert.ok(p.z>=.72&&p.z<.75);
  const stop=p.z;
  steer(p,'KeyD',true);
  patrolStep(state,job,.4);
  assert.ok(p.x>.7);
  assert.ok(p.z>=.72 && p.z<=stop);
  stopPatrol(p);
  const before=p.distance;
  patrolStep(state,job,.1);
  assert.equal(before,p.distance);
  assert.equal(state.phase,'ready');
});

test('a live rack fire has a physical cordon in floor view, cleared after suppression',()=>{
  const state=createShift();
  state.index=3;
  const job=incident(state);
  resetPatrol(state,job);
  const x=job.bay*.8+.4;
  assert.ok(canStand(state.patrol.x,state.patrol.z,state,job));
  assert.equal(canStand(x,1.57,state,job),false);
  state.phase='done';
  assert.equal(canStand(x,1.57,state,job),true);
});

test('entering Floor from dispatch leaves walking room even with the cart parked across the sightline',()=>{
  const state=createShift();
  for(const [index,player,parked] of [[0,-128,-128],[1,50,-128],[2,-94,-94],[3,98,-94]]) {
    Object.assign(state,{index,player,parked});
    const job=incident(state);
    resetPatrol(state,job);
    const p=state.patrol;
    assert.ok(canStand(p.x,p.z,state,job));
    patrolStep(state,job,1/60);
    assert.equal(p.selected,job.bay);
    steer(p,'KeyW',true);
    for(let i=0;i<90;i++)patrolStep(state,job,1/60);
    assert.ok(p.distance>1.94,job.rack);
    assert.ok(canStand(p.x,p.z,state,job));
  }
});

test('keyboard turns accelerate and coast consistently, with no motion after pause',()=>{
  function turn(fps) {
    const state=createShift(),job=incident(state);
    resetPatrol(state,job);
    const p=state.patrol,initial=p.yaw;
    steer(p,'ArrowRight',true);
    patrolStep(state,job,1/fps);
    assert.ok(p.yaw-initial>0&&p.yaw-initial<1/fps);
    for(let i=1;i<fps/2;i++)patrolStep(state,job,1/fps);
    steer(p,'ArrowRight',false);
    const before=p.yaw;
    for(let i=0;i<fps/10;i++)patrolStep(state,job,1/fps);
    assert.ok(p.yaw>before);
    stopPatrol(p);
    const stopped=p.yaw;
    patrolStep(state,job,.1);
    assert.equal(p.yaw,stopped);
    return stopped;
  }
  assert.ok(Math.abs(turn(30)-turn(120))<1e-8);
});
