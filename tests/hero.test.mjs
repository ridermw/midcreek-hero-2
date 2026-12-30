import test from 'node:test';
import assert from 'node:assert/strict';
import { arrive, createShift, incident, respond } from '../game/shift.mjs';
import { clearHall, fireClearance, steer, stopPatrol } from '../game/patrol.mjs';
import { enableHero, heroStep, engage, stepAway, faceGoal, objective, requestUse, stopHero, setCommand, walkTo } from '../game/hero.mjs';
import { flightRecorder } from '../game/playback.mjs';

function shift(challenge=false) {
  const state=createShift(true,challenge,()=>.01);
  enableHero(state,incident(state));
  return state;
}

function walk(state,keys,seconds,fps=60) {
  for(const key of keys)steer(state.hero,key,true);
  const job=incident(state);
  for(let i=0;i<Math.round(seconds*fps);i++)heroStep(state,job,1/fps);
  for(const key of keys)steer(state.hero,key,false);
}

test('command WASD pans independently of a walking order, which stops short of doing the job',()=>{
  for(const fps of [30,120]){
    const s=shift(true);
    s.jobs[0]=['coolant',0];
    const h=s.hero,job=incident(s);
    const start=[s.player,s.lane,h.yaw];
    setCommand(s,true);
    const x=h.command.x,z=h.command.z;
    walk(s,['KeyD','KeyW'],.5,fps);
    assert.ok(h.command.x>x&&h.command.z<z);
    assert.deepEqual([s.player,s.lane,h.yaw],start);
    respond(s,'dispatch');
    respond(s,'foot');
    const goal=objective(s,job);
    assert.ok(walkTo(s,job,goal.slotX,goal.slotZ,true));
    assert.equal(s.player,start[0]);
    walk(s,['KeyA'],.5,fps);
    assert.ok(s.player>start[0]&&s.player<job.target);
    const camera=[h.command.x,h.command.z];
    walk(s,[],3,fps);
    assert.deepEqual([h.command.x,h.command.z],camera);
    assert.ok(objective(s,job).ready&&objective(s,job).distance<.04);
    assert.ok(s.speed<.01&&!h.destination);
    assert.equal(s.phase,'walk');
    assert.equal(s.energy,30);
    assert.ok(requestUse(s,job));
    walk(s,[],1,fps);
    assert.equal(s.phase,'repair');
  }
});

test('walking orders take the open aisle around the cart, equipment and fire, never through them',()=>{
  for(const [x,z,fire] of [[-3.1,2.96,false],[-2,-2.18,false],[-5.7,64/60,true]]){
    const s=shift(),h=s.hero;
    if(fire){s.index=3;s.player=72}
    const job=incident(s),start=s.player;
    assert.ok(!walkTo(s,job,h.cartX,h.cartZ));
    assert.ok(!walkTo(s,job,-3.6,2.96));
    assert.ok(!walkTo(s,job,0,-.5));
    assert.ok(walkTo(s,job,x,z));
    assert.equal(s.player,start);
    for(let n=0;n<900;n++){
      const before=s.distance;
      heroStep(s,job,1/60);
      const u=s.player/60,v=s.lane/60;
      assert.ok(clearHall(u,v)&&fireClearance(u,v,s,job)>=0);
      assert.ok(Math.hypot(h.cartX-u,h.cartZ-v)>=.72);
      assert.ok(s.distance-before<=1.62+1e-6);
    }
    assert.ok(Math.hypot(s.player/60-x,s.lane/60-z)<.04,`missed ${x}, ${z}`);
    assert.ok(!h.destination&&s.distance>Math.hypot(start-x*60,64-z*60));
  }
});

for(const command of [false,true]){
  test(`${command?'Command':'Direct'} walking orders clear the west bend and reach the back aisle`,()=>{
    const s=shift(),job=incident(s);
    if(command)setCommand(s,true);
    assert.ok(walkTo(s,job,-5.5,-2.4));
    for(let n=0;n<120*8;n++){
      const x=s.player/60,z=s.lane/60;
      heroStep(s,job,1/120);
      assert.ok(clearHall(s.player/60,s.lane/60));
      assert.ok(Math.hypot(s.player/60-x,s.lane/60-z)<=1.62/120+1e-9);
    }
    assert.ok(Math.hypot(s.player/60+5.5,s.lane/60+2.4)<.04,`stopped at ${s.player/60}, ${s.lane/60}`);
    assert.ok(!s.hero.destination&&s.speed<.01);
  });
}

test('a new destination replaces the old one and direct input or a pause cancels the order',()=>{
  const s=shift(),h=s.hero,job=incident(s);
  assert.ok(walkTo(s,job,4,1.1));
  walk(s,[],.4);
  assert.ok(walkTo(s,job,-.5,2.8));
  walk(s,[],3);
  assert.ok(Math.hypot(s.player/60+.5,s.lane/60-2.8)<.04);
  for(const interrupt of [()=>walk(s,['KeyS'],.1),()=>{h.axis=[-1,0];walk(s,[],.1);h.axis=[0,0]},()=>stopHero(s)]){
    assert.ok(walkTo(s,job,4,1.1));
    walk(s,[],.2);
    interrupt();
    walk(s,[],1);
    assert.ok(!h.destination&&s.speed<.01&&s.player<60);
  }
  h.pushing=true;
  assert.ok(!walkTo(s,job,4,1.1));
});

test('replay keeps the camera position but cannot steer or redirect the live technician',()=>{
  const s=shift(),recorder=flightRecorder();
  setCommand(s,true);
  const start=s.hero.command.x;
  walkTo(s,incident(s),2,1.4);
  recorder.remember(s,1);
  walk(s,['KeyD'],.5);
  recorder.remember(s,1.5);
  assert.ok(recorder.open(false));
  recorder.seek(0);
  const shot=recorder.sample().state.hero;
  assert.equal(shot.command.x,start);
  assert.ok(!shot.command.keys&&!shot.destination);
  shot.command.x=-9;
  assert.ok(s.hero.command.x>start&&s.hero.destination);
});

test('WASD moves the selected technician past an alarm before and after dispatch, not a surveyor',()=>{
  for(const visor of [false,true]){
    const state=shift(true);
    state.jobs[0]=['coolant',0];
    state.visor=visor;
    state.hero.yaw=Math.PI/2;
    const start=state.player;
    walk(state,['KeyW'],1);
    assert.ok(state.player>start+60);
    assert.equal(state.phase,'ready');
    assert.equal(state.energy,32);
    assert.ok(!state.patrol);
    respond(state,'dispatch');
    respond(state,'foot');
    state.visor=!visor;
    walk(state,['KeyW'],2);
    assert.ok(state.player>incident(state).target+30);
    assert.equal(state.phase,'walk');
    assert.equal(state.energy,30);
  }
});

test('diagonal contact slides along cabinets, with the same stop at 30 and 120 Hz',()=>{
  const positions=[];
  for(const fps of [30,120]){
    const state=shift();
    state.hero.yaw=0;
    walk(state,['KeyW','KeyD'],2,fps);
    assert.ok(state.lane/60>=.72&&state.lane/60<.74);
    assert.ok(state.player>0&&state.player/60<.25);
    stopPatrol(state.hero);
    const {distance}=state;
    walk(state,[],.5,fps);
    assert.equal(state.distance,distance);
    assert.equal(state.speed,0);
    positions.push(state.player);
  }
  assert.ok(Math.abs(positions[0]-positions[1])<1e-6);
});

test('the torso opens into a sidestep while head and input direction stay fixed; backwards travel is slower',()=>{
  const s=shift();
  const h=s.hero;
  h.yaw=0;
  h.bodyYaw=Math.PI;
  walk(s,['KeyD'],.75);
  assert.ok(h.bodyYaw<Math.PI-.84);
  assert.equal(h.yaw,0);
  assert.equal(s.lane,64);
  const side=h.vx;
  walk(s,['KeyS'],.62);
  assert.ok(h.vz>0 && h.vz<side*.91);
  assert.ok(Math.abs(h.vx)<.01);
});

test('a new fire permits escape, not entry; the outer aisle reaches the remote panel',()=>{
  const state=shift();
  state.index=3;
  state.hero.yaw=0;
  const start=state.player;
  walk(state,['KeyD'],.5);
  assert.equal(state.player,start);
  walk(state,['KeyS'],1.1);
  walk(state,['KeyA'],2.5);
  assert.ok(state.player<-320);
  const across=shift();
  across.index=3;
  across.player=-72;
  across.lane=174;
  across.hero.yaw=0;
  walk(across,['KeyW'],2);
  assert.ok(across.lane/60>=2.22);
  across.phase='clear';
  walk(across,['KeyW'],1);
  assert.ok(across.lane/60<1);
});

test('service needs a deliberate, facing approach; walking away preserves isolation and its cost',()=>{
  const state=shift(true);
  state.jobs[0]=['coolant',0];
  const job=incident(state);
  respond(state,'dispatch');
  respond(state,'foot');
  assert.equal(engage(state,job),false);
  state.player=job.target-11;
  state.lane=-120;
  assert.equal(engage(state,job),false);
  state.lane=64;
  state.hero.yaw=Math.PI;
  assert.equal(engage(state,job),false);
  faceGoal(state,job);
  walk(state,[],1);
  assert.equal(objective(state,job).ready,true);
  assert.equal(state.phase,'walk');
  const before=state.player;
  assert.equal(engage(state,job),true);
  assert.equal(state.player,before);
  walk(state,[],.6);
  assert.equal(state.phase,'repair');
  assert.equal(state.player,job.target);
  respond(state,'Close valve');
  assert.equal(stepAway(state),false);
  arrive(state);
  assert.equal(stepAway(state),true);
  assert.equal(state.step,1);
  assert.equal(engage(state,incident(state)),true);
  walk(state,[],.4);
  assert.equal(state.phase,'repair');
  assert.equal(state.energy,29);
});

test('the cart stays behind until the handle is taken and the brake leaves it where it was parked',()=>{
  const state=shift(true);
  state.jobs[0]=['thermal',0];
  const h=state.hero,job=incident(state);
  const pickup=h.cartX;
  respond(state,'dispatch');
  respond(state,'cart');
  assert.equal(state.cartCharges,1);
  assert.equal(objective(state,job).kind,'take');
  assert.equal(engage(state,job),false);
  faceGoal(state,job);
  walk(state,[],1.4);
  assert.equal(h.cartX,pickup);
  assert.equal(engage(state,job),true);
  walk(state,[],.45);
  assert.equal(h.pushing,true);
  assert.equal(engage(state,job),false);
  walk(state,['KeyA'],2.08);
  assert.ok(h.cartX>pickup+1.8);
  assert.equal(objective(state,job).kind,'park');
  assert.equal(engage(state,job),true);
  const parked=[h.cartX,h.cartZ,h.cartYaw];
  assert.equal(h.pushing,false);
  faceGoal(state,job);
  walk(state,[],1.5);
  if(!objective(state,job).close)walk(state,['KeyW'],.58);
  faceGoal(state,job);
  walk(state,[],1.5);
  assert.equal(engage(state,job),true);
  walk(state,[],.7);
  assert.equal(state.phase,'repair');
  assert.deepEqual([h.cartX,h.cartZ,h.cartYaw],parked);
  assert.equal(state.energy,29);
  assert.equal(state.cartCharges,1);
});

test('replay follows the recorded detour and shortest look angle without steering the live hero',()=>{
  const state=shift(),recorder=flightRecorder();
  const h=state.hero;
  h.yaw=Math.PI-.04;
  h.cartX=-2;
  state.footing=Object.freeze([1.1,.73,-2]);
  recorder.remember(state,1);
  h.yaw=-Math.PI+.04;
  h.cartX=-1.8;
  state.footing=Object.freeze([1.3,.83,-1.88]);
  state.lane+=12;
  recorder.remember(state,1.1);
  state.visor=true;
  h.yaw=.5;
  recorder.remember(state,1.2);
  assert.ok(recorder.open(false));
  recorder.seek(.05);
  const shot=recorder.sample().state;
  assert.equal(shot.lane,70);
  assert.ok(Math.abs(shot.hero.yaw-Math.PI)<1e-6);
  assert.ok(Math.abs(shot.hero.cartX+1.9)<1e-6);
  assert.ok(Math.abs(shot.footing[2]+1.94)<1e-6);
  assert.equal(shot.visor,undefined);
  shot.hero.yaw=2;
  assert.equal(h.yaw,.5);
  recorder.seek(0);
  assert.equal(recorder.sample().state.hero.cartX,-2);
});

test('aiming close to a low valve shows the fixture, not the top of the rack',()=>{
  const state=shift();
  state.player=incident(state).target;
  state.visor=true;
  faceGoal(state,incident(state));
  walk(state,[],1.4);
  const d=Math.hypot(state.player/60-.4,state.lane/60-.23);
  assert.ok(Math.abs(1.6+Math.tan(state.hero.pitch)*d-.63)<.15);
  assert.equal(state.phase,'ready');
});

test('parking a heavy kit cannot close the only bypass between the fire cordon and the field case',()=>{
  const state=shift(true);
  state.jobs[0]=['power',-5];
  const job=incident(state);
  state.phase='walk';
  state.route='cart';
  const h=state.hero;
  Object.assign(h,{pushing:true,cartX:-3.28,cartZ:2.61});
  assert.equal(engage(state,job),false);
  h.cartX=-2.13;
  h.cartZ=2.12;
  assert.equal(engage(state,job),true);
  state.index=1;
  state.jobs[1]=['fire',-5];
  state.player=75;
  state.lane=183;
  h.yaw=-Math.PI/2;
  walk(state,['KeyW'],2.7);
  assert.ok(state.player<-165);
  state.lane=151;
  walk(state,['KeyW'],1.82);
  assert.ok(state.player<-328);
});

test('looking around does not drive a stationary trolley or push it out of its brake zone',()=>{
  const state=shift();
  const job=incident(state),h=state.hero;
  respond(state,'dispatch');
  respond(state,'cart');
  faceGoal(state,job);
  walk(state,[],1.5);
  assert.equal(engage(state,job),true);
  walk(state,[],.5);
  const start=[h.cartX,h.cartZ,state.player,state.lane];
  faceGoal(state,job);
  walk(state,[],1.4);
  assert.deepEqual([h.cartX,h.cartZ,state.player,state.lane],start);
  walk(state,['KeyW'],1.8);
  assert.equal(objective(state,job).ready,true);
});

test('the cart lags a push and coasts into the grip on release, independent of the display',()=>{
  const endings=[];
  for(const fps of [30,60,120]){
    const s=shift(),h=s.hero;
    s.phase='walk';
    s.route='cart';
    Object.assign(h,{pushing:true,cartX:s.player/60+.87,cartZ:s.lane/60,
      cartYaw:Math.PI/2,bodyYaw:Math.PI/2,yaw:Math.PI/2});
    const arm=()=>h.cartX-s.player/60;
    walk(s,['KeyW'],.13,fps);
    assert.ok(arm()<.86&&arm()>.804,'bend elbows to start the load');
    walk(s,['KeyW'],.87,fps);
    walk(s,[],.13,fps);
    assert.ok(arm()>.88&&arm()<.937,'resist a rolling cart');
    walk(s,[],1.87,fps);
    assert.ok(Math.abs(arm()-.87)<1e-5);
    endings.push(h.cartX);
  }
  assert.ok(Math.max(...endings)-Math.min(...endings)<.00001);
});

test('the wheels lag a side step and roll briefly to a stop inside the brake box',()=>{
  let previous;
  for(const fps of [40,60,80,120,240]){
    const s=shift(),h=s.hero,job=incident(s);
    respond(s,'dispatch');
    respond(s,'cart');
    faceGoal(s,job);
    walk(s,[],1.5,fps);
    assert.ok(engage(s,job));
    walk(s,[],.5,fps);
    const start=s.player/60,cart=h.cartX;
    walk(s,['KeyA'],.1,fps);
    const step=s.player/60-start;
    assert.ok(step>.025&&h.cartX>cart&&h.cartX-cart<step-.01);
    walk(s,['KeyA'],1.95,fps);
    const release=h.cartX;
    walk(s,[],.3,fps);
    const stop=[h.cartX,h.cartZ];
    assert.ok(h.cartX-release>.05&&h.cartX-release<.09);
    walk(s,[],1,fps);
    assert.deepEqual([h.cartX,h.cartZ],stop);
    if(previous)assert.deepEqual(stop,previous);
    previous=stop;
    assert.ok(engage(s,job));
  }
});

test('a glancing blow checks the load harder than the operator without losing the slide',()=>{
  const s=shift(),h=s.hero,job=incident(s);
  s.phase='walk';
  s.route='cart';
  s.lane=2.17*60;
  Object.assign(h,{pushing:true,cartX:s.player/60+.87,cartZ:2.17,
    cartYaw:Math.PI/2,bodyYaw:Math.PI/2,yaw:Math.PI/2});
  steer(h,'KeyW',true);
  steer(h,'KeyD',true);
  for(let i=0;i<240;i++){
    const {cartX,cartZ,hit}=h,z=s.lane/60;
    heroStep(s,job,1/120);
    const dx=h.cartX-s.player/60,dz=h.cartZ-s.lane/60;
    assert.ok(Math.abs(dx*Math.cos(h.cartYaw)-dz*Math.sin(h.cartYaw))<1e-7);
    assert.ok(Math.abs(Math.hypot(dx,dz)-.87)<.046&&h.cartZ<=3.07);
    if(h.hit!==hit){
      const recoil=120*(h.cartZ-cartZ),step=120*(s.lane/60-z);
      assert.ok(step<-.15&&recoil<0&&recoil>step+.06);
      assert.ok(120*(h.cartX-cartX)>.7);
    }
  }
  assert.equal(h.hit,1);
  stopHero(s);
  const held=[h.cartX,h.cartZ,h.cartYaw,s.distance];
  walk(s,[],1);
  assert.deepEqual([h.cartX,h.cartZ,h.cartYaw,s.distance],held);
});

test('a rolling cart rebounds once into its operator instead of hammering a rack every frame',()=>{
  const state=shift();
  const job=incident(state),h=state.hero;
  state.phase='walk';
  state.route='cart';
  state.lane=60*2.75;
  Object.assign(h,{pushing:true,cartX:state.player/60,cartZ:1.88,cartYaw:Math.PI,bodyYaw:Math.PI,yaw:0});
  const trail=[];
  steer(h,'KeyW',true);
  for(let i=0;i<146;i++){
    heroStep(state,job,1/60);
    trail.push([h.cartZ,h.vz,h.kick]);
  }
  assert.equal(h.hit,1);
  assert.equal(h.contact,'cart');
  assert.ok(trail.every(([z])=>z>=.88));
  assert.ok(trail.some(([,vz,kick])=>vz>.12&&kick>.65));
  assert.ok(h.kick<.001);
  assert.ok(Math.abs(h.cartZ-state.lane/60+.87)<1e-6);
});

test('a deliberate close interaction can turn toward the controls, but movement cancels that turn',()=>{
  const state=shift(),job=incident(state);
  respond(state,'dispatch');
  respond(state,'foot');
  assert.equal(requestUse(state,job),false);
  state.player=job.target;
  state.hero.yaw=Math.PI;
  assert.equal(requestUse(state,job),true);
  assert.equal(state.phase,'walk');
  heroStep(state,job,.1);
  assert.equal(state.phase,'walk');
  walk(state,['KeyA'],.1);
  walk(state,[],1.5);
  assert.equal(state.phase,'walk');
  assert.equal(requestUse(state,job),true);
  walk(state,[],2);
  assert.equal(state.phase,'repair');
  assert.ok(Math.cos(state.hero.yaw)>.6);
});
