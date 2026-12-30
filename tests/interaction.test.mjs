import test from 'node:test';
import assert from 'node:assert/strict';
import { createShift, incident } from '../game/shift.mjs';
import { lockBand } from '../game/instruments.mjs';
import { dragStroke, driveFor, driveStep, stroke, valveStroke } from '../game/drive.mjs';
import { canStand, patrolStep, resetPatrol, steer, stopPatrol } from '../game/patrol.mjs';

function advanceDrive(drive,frames=60){
  for(let i=0;i<frames;i++)driveStep(drive,1/60);
  return drive.travel;
}

test('a seated tool waits for effort, coasts on release, and finishes without more input',()=>{
  const drive=driveFor(incident(createShift()));
  const seated=advanceDrive(drive,30);
  assert.equal(advanceDrive(drive,30),seated);
  stroke(drive,0,0,Math.PI*.6);
  driveStep(drive,1/60);
  const pushed=drive.travel;
  assert.ok(pushed>seated);
  driveStep(drive,1/60);
  assert.ok(drive.travel>pushed);
  drive.finish=true;
  assert.equal(advanceDrive(drive),1);
});

test('taking a moving tool by hand retains its travel and cannot repeat or back out of a tooth',()=>{
  for(const solution of ['Close valve','Fit seal','Tighten clamp','Clear vent','Change filter','Use backup']) {
    for(const travel of [.17,.216,.458,.62,.739]) {
      const hand=driveFor({solution},travel);
      assert.equal(advanceDrive(hand),travel,solution);
      const previous=hand.notches.filter(n=>n<=travel).length;
      assert.equal(hand.detent,previous);
      hand.held=true;
      for(let i=0;i<32;i++) {
        const before=hand.travel;
        driveStep(hand,1/60);
        assert.ok(hand.travel>=before,'the tool recoiled into an earlier stop');
      }
      assert.ok(hand.travel>travel);
    }
  }
});

test('clockwise touch turns the valve through the same angle; stopping and winding back cannot add flow or travel',()=>{
  for(const fps of [30,60,120]) {
    const key=driveFor({solution:'Close valve'}),grip={};
    advanceDrive(key);
    const pose=()=>valveStroke(key.travel,key.ratchet);
    for(let i=0;i<6;i++) {
      const before=pose();
      for(let j=0;j<4;j++){
        dragStroke(key,grip,0,0,.125);
        driveStep(key,1/fps);
      }
      const turned=pose();
      assert.ok(turned.angle>before.angle,'key swung against the finger');
      assert.ok(Math.abs((turned.closed-before.closed)*4.64-.5)<1e-6,'wheel slipped');
      const travel=key.travel;
      advanceDrive(key,12);
      assert.equal(key.travel,travel,'coasted through the release window');
    }
    const forward=pose(),at=key.travel;
    dragStroke(key,grip,0,0,-.6);
    advanceDrive(key);
    assert.ok(pose().angle<forward.angle);
    assert.equal(pose().closed,forward.closed);
    assert.equal(key.travel,at);
    dragStroke(key,grip,0,0,.4);
    driveStep(key,1/fps);
    assert.ok(key.travel>at,'second turn did not catch');
    key.finish=true;
    advanceDrive(key);
    assert.equal(pose().closed,1);
  }
});

test('a valve key at its stop can only drive through the arc recovered on return',()=>{
  for(const travel of [.24,.4,.56])for(const samples of [1,16]){
    const key=driveFor({solution:'Close valve'},travel),grip={};
    function turn(radians){
      for(let i=0;i<samples;i++){
        dragStroke(key,grip,0,0,radians/samples);
        driveStep(key,1/60);
      }
      return valveStroke(key.travel,key.ratchet);
    }
    const start=valveStroke(travel),blocked=turn(.4);
    assert.equal(blocked.angle,start.angle);
    assert.equal(blocked.closed,start.closed);
    assert.equal(key.travel,travel);
    const back=turn(-.2);
    assert.ok(back.angle<start.angle);
    assert.equal(back.closed,start.closed);
    assert.equal(key.travel,travel);
    const caught=turn(.4);
    assert.equal(caught.angle,start.angle);
    assert.ok(Math.abs((caught.closed-start.closed)*4.64-.2)<1e-6);
    assert.ok(key.travel>travel);
    assert.equal(turn(.4).closed,caught.closed);
  }
});

test('taking a key on the motor return cannot open the valve or double-count the tooth',()=>{
  for(const t of [.17,.22,.26,.31,.43,.595,.7]) {
    const key=driveFor({solution:'Close valve'},t);
    const first=valveStroke(t);
    dragStroke(key,{},0,0,.12);
    driveStep(key,1/60);
    const next=valveStroke(key.travel,key.ratchet);
    assert.ok(Math.abs(next.closed-first.closed-.12/4.64)<1e-6);
    assert.equal(key.detent,Math.floor(4*next.closed));
    key.held=true;
    let last=next.closed;
    for(let i=0;i<120;i++){
      driveStep(key,1/60);
      const {closed}=valveStroke(key.travel,key.ratchet);
      assert.ok(closed>=last);
      last=closed;
    }
    assert.equal(last,1);
  }
});

test('a collar stops under the finger rather than coasting out of the lock band',()=>{
  const drive=driveFor({solution:'Fit seal'}),grip={};
  advanceDrive(drive);
  for(let i=0;i<12;i++) {
    dragStroke(drive,grip,0,0,.17);
    driveStep(drive,1/60);
  }
  const end=drive.travel;
  assert.ok(end>.55&&end<.72);
  assert.equal(advanceDrive(drive),end);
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

test('each challenge control has a reachable drag and a usable held release window',()=>{
  const gestures={
    'Close valve':[0,0,Math.PI], 'Fit seal':[0,0,2.25], 'Tighten clamp':[0,0,2.5],
    'Clear vent':[.3,0], 'Change filter':[0,.23], 'Spin up fan':[0,0,2.6],
    'Use backup':[0,.19], 'Reset feed':[0,-.19], 'Boot switch':[0,.14],
    'Isolate rack':[0,0,Math.PI/2], 'Suppress':[0,.15],
  };
  for(const roll of [.01,.99]){
    const state=createShift(true,true,()=>roll);
    for(const index of state.jobs.keys())for(const step of [0,1]){
      Object.assign(state,{index,step});
      const job=incident(state),{start,end}=lockBand(state);
      const [dx,dy,angle=0]=gestures[job.solution];
      const hand=driveFor(job),button=driveFor(job),grip={};
      advanceDrive(hand,15);
      for(let i=0;i<18;i++){
        dragStroke(hand,grip,(i<9?dx:-dx)/18,dy/18,angle/18);
        driveStep(hand,1/60);
      }
      assert.ok(hand.travel>=start&&hand.travel<=end,job.solution);
      button.held=true;
      let inBand=0;
      for(let i=0;i<60;i++){
        driveStep(hand,1/30);
        const t=driveStep(button,1/30);
        if(t>=start&&t<=end)inBand++;
      }
      assert.ok(hand.travel>=start&&hand.travel<=end,job.solution+' after coasting');
      assert.ok(inBand/30>=.25,job.solution+' held');
      assert.equal(button.travel,.87,job.solution);
    }
  }
});

test('a vertical swipe cannot turn a collar or brush the vent',()=>{
  for(const solution of ['Clear vent','Tighten clamp']){
    const drive=driveFor({solution});
    const seated=advanceDrive(drive);
    stroke(drive,0,.4,0);
    assert.equal(advanceDrive(drive),seated);
  }
});

test('small tremors do not advance a held grip and a fresh grip can carry on',()=>{
  for(const solution of ['Use backup','Reset feed','Boot switch','Tighten clamp','Clear vent']){
    const hand=driveFor({solution}),grip={};
    advanceDrive(hand);
    for(let i=0;i<200;i++){
      const d=i%2?.009:-.009;
      dragStroke(hand,grip,d,d,4*d);
      driveStep(hand,1/60);
    }
    assert.ok(hand.travel<.2,solution);
    const dy=hand.kind==='lift'?-.05:.05;
    dragStroke(hand,grip,.08,dy,.55);
    const first=advanceDrive(hand);
    assert.ok(first>.2,solution);
    dragStroke(hand,{},.08,dy,.55);
    assert.ok(advanceDrive(hand)>first,solution);
  }
});

const phoneStrokeScale=6.4*34; // 68px grip at 390×844.

test('a four-pixel touch tremor cannot brush the vent, but slow reversals work',()=>{
  const drive=driveFor({solution:'Clear vent'}),grip={};
  const seated=advanceDrive(drive);
  for(let i=0;i<16;i++){
    dragStroke(drive,grip,(i%2?-4:4)/phoneStrokeScale,0,0);
    driveStep(drive,1/30);
  }
  assert.equal(advanceDrive(drive),seated);
  for(const sign of [1,-1])for(let i=0;i<30;i++){
    dragStroke(drive,grip,sign*.005,0,0);
    driveStep(drive,1/60);
  }
  assert.ok(drive.travel>.5&&drive.travel<.7);
});

test('a fast press released before mint coasts without tripping the automatic stop',()=>{
  const drive=driveFor({solution:'Boot switch'}),grip={};
  advanceDrive(drive);
  for(let i=0;i<3;i++){
    dragStroke(drive,grip,0,16/phoneStrokeScale,0);
    driveStep(drive,1/60);
  }
  const released=drive.travel,rest=advanceDrive(drive);
  assert.ok(released<.46&&rest>released&&rest<.87);
  dragStroke(drive,{},0,.04,0);
  assert.ok(advanceDrive(drive)>rest);
});

test('a ratchet catches the same tooth across split and coalesced turns',()=>{
  function turn(events){
    const clamp=driveFor({solution:'Tighten clamp'});
    advanceDrive(clamp,15);
    for(let i=0;i<events;i++){
      stroke(clamp,0,0,-1.4/events);
      driveStep(clamp,1/60);
    }
    advanceDrive(clamp);
    assert.ok(clamp.detent>1);
    return clamp.travel;
  }
  assert.ok(Math.abs(turn(1)-turn(18))<1e-8);
});

test('a plunger unloads on early release without losing travel, then snaps through',()=>{
  const drive=driveFor({solution:'Boot switch'});
  stroke(drive,0,.07);
  const before=advanceDrive(drive);
  stroke(drive,0,.01);
  driveStep(drive,1/60);
  assert.ok(drive.load>.5);
  const compressed=advanceDrive(drive);
  assert.ok(drive.load<.01&&compressed>before);
  stroke(drive,0,-.1);
  assert.equal(advanceDrive(drive),compressed);
  stroke(drive,0,.01);
  assert.ok(advanceDrive(drive)-compressed>4*(compressed-before));
  assert.equal(drive.detent,1);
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
