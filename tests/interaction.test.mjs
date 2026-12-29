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
