import test from 'node:test';
import assert from 'node:assert/strict';
import { MathUtils, Object3D, Scene, Vector3 } from 'three';
import { createTracks } from '../game/tracks.mjs';
import { createRig } from '../game/rig.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { enableHero, heroStep, stepAway } from '../game/hero.mjs';
import { flightRecorder } from '../game/playback.mjs';

const dt=1/60;
function technician(jo) {
  const scene=new Scene(), rig=createRig(scene);
  const state=createShift(jo), job=incident(state);
  const hero={free:true,pushing:false,cartX:1,cartZ:2,cartYaw:.7,
    vx:0,vz:0,bodyYaw:0,yaw:Math.PI,pitch:-.12};
  Object.assign(state,{hero,speed:0,cycle:-.52*Math.PI});
  let time=0;
  function tick(vx=0,vz=0,turn=0) {
    time+=dt;
    hero.vx=vx;
    hero.vz=vz;
    hero.bodyYaw+=turn*dt;
    hero.yaw=Math.PI-hero.bodyYaw;
    state.player+=vx*60*dt;
    state.lane+=vz*60*dt;
    state.speed=Math.hypot(vx,vz)/(hero.pushing?1.32:1.62);
    state.heading=Math.atan2(vx,vz);
    state.cycle+=Math.hypot(vx,vz)*dt/.64*Math.PI;
    if (hero.pushing) {
      hero.cartYaw=hero.bodyYaw;
      hero.cartX=state.player/60+.87*Math.sin(hero.cartYaw);
      hero.cartZ=state.lane/60+.87*Math.cos(hero.cartYaw);
    }
    rig.update(state,job,time,dt);
    return time;
  }
  const find=name=>scene.getObjectsByProperty('name',name);
  return {rig,state,job,hero,tick,root:find('Technician')[0],cart:find('Field cart')[0],
    boots:find('Boot'),hands:find('Glove'),shins:find('Shin'),shadows:find('Sole and caster contacts')[0]};
}

const lugs=boots=>boots.flatMap(boot=>[-.063,.189].map(z=>boot.localToWorld(new Vector3(0,0,z))));

test('wet tread follows the coasting hub, not a walking boot or a replay jump',()=>{
  const floor=new Scene(),wheel=new Object3D(),tracks=createTracks(floor);
  wheel.name='Tyre';
  wheel.position.set(-.1,.057,.94);
  floor.add(wheel);
  const s=createShift(),job=incident(s);
  s.hero={free:true,pushing:true,cartVx:1,cartVz:0,vx:0,vz:0};
  s.speed=0;
  let t=0;
  const splashes=[];
  function sweep(distance) {
    wheel.position.x+=distance;
    tracks.update(s,job,t+=.05,.05,(x,z,power)=>splashes.push(power));
  }
  sweep(0);
  for(let i=0;i<3;i++)sweep(.05);
  const marks=s.tyreMarks;
  assert.equal(marks?.length,1);
  assert.ok(Math.abs(marks[0].x+.04)<1e-6);
  s.hero.vx=1;
  sweep(.05);
  sweep(.05);
  assert.ok(splashes[1]<splashes[0]);
  const live=s.tyreMarks;
  s.replaying=true;
  sweep(.2);
  s.replaying=false;
  sweep(.05);
  s.speed=1;
  s.hero.cartVx=0;
  sweep(.15);
  assert.equal(s.tyreMarks,live);
});

test('both technicians plant a heel or toe through strafing, reverse, turns and stopping',()=>{
  for (const jo of [true,false]) {
    const {state,root,tick,boots,hands,shins}=technician(jo);
    tick();
    let last=lugs(boots);
    for (const [vx,vz,turn] of [[0,1.62,0],[1.62,0,0],[0,-1.62,0],[0,0,1.69]]) {
      const lift=[0,0];
      let opposed=false;
      for (let i=0;i<90;i++) {
        tick(vx,vz,turn);
        assert.equal(root.position.x,state.player/60);
        assert.equal(root.position.z,state.lane/60);
        assert.equal(root.rotation.y,state.hero.bodyYaw);
        const current=lugs(boots);
        assert.ok(Math.abs(Math.min(...current.map(p=>p.y)))<1e-8);
        current.forEach((p,k)=>{
          if (p.y<1e-8 && last[k].y<1e-8) assert.ok(p.distanceTo(last[k])<1e-7,'sliding lug');
        });
        for (const k of [0,1]) lift[k]=Math.max(lift[k],Math.min(current[k*2].y,current[k*2+1].y));
        const stride=boots[0].position.z-boots[1].position.z;
        if (stride*(hands[0].position.z-hands[1].position.z)<-.1) opposed=true;
        if (vx && i>20) assert.ok(boots[0].position.x+.14<boots[1].position.x);
        assert.ok(shins.every(b=>b.scale.y<1.01));
        last=current;
      }
      assert.ok(lift.every(h=>h>.025));
      if (vz) assert.ok(opposed);
    }
    for (let i=0;i<60;i++) tick();
    assert.ok(lugs(boots).every(p=>Math.abs(p.y)<1e-8));
  }
});

test('a loaded turn and a stopped push hold the actual bar, which stays put after release',()=>{
  for (const jo of [true,false]) {
    const {hero,state,tick,cart,hands}=technician(jo);
    state.phase='walk';
    state.route='cart';
    hero.pushing=true;
    for (let i=0;i<120;i++) {
      const speed=i<80?1.32:0;
      tick(speed*Math.sin(hero.bodyYaw),speed*Math.cos(hero.bodyYaw),speed);
      hands.forEach((hand,k)=>{
        const grip=hand.localToWorld(new Vector3(0,-.076,.034));
        const bar=cart.localToWorld(new Vector3(k ? .155 : -.155,1.025,-.458));
        assert.ok(grip.distanceTo(bar)<1e-7);
      });
    }
    hero.pushing=false;
    for (let i=0;i<45;i++) tick(-1);
    assert.deepEqual(cart.position.toArray(),[hero.cartX,0,hero.cartZ]);
    assert.equal(cart.rotation.y,hero.cartYaw);
  }
});

test('choosing a route brings the scanner to the pointing glove only at rest',()=>{
  const {state,root,tick,hands,rig,job}=technician(true);
  const scanner=root.getObjectByName('Wrist scanner');
  const gap=()=>hands[0].localToWorld(new Vector3(-.03,-.157,.007))
    .distanceTo(scanner.localToWorld(new Vector3(-.029,0,.012)));
  const wrist=()=>scanner.getWorldPosition(new Vector3());
  for(let i=0;i<65;i++)tick();
  const down=wrist();
  state.phase='route';
  tick();
  assert.ok(wrist().distanceTo(down)<.1,'scanner jumped on dispatch');
  for(let i=0;i<6;i++)tick();
  const time=tick(),saved={...state,hero:{...state.hero},replaying:true},mid=wrist();
  for(let i=0;i<15;i++)tick();
  assert.ok(gap()<.001,'missed the scanner button');
  assert.equal(state.scan,false);
  for(let i=0;i<20;i++)tick(0,1.62);
  assert.ok(gap()>.25,'still reading while walking');
  rig.update(saved,job,time,0);
  assert.ok(wrist().distanceTo(mid)<1e-7,'seek changed the scanner lift');
});

test('scrubbing back to a captured step restores the limbs, caster roll and contact shadows',()=>{
  const {state,hero,job,rig,tick,boots,hands,cart,shadows}=technician(true);
  const parts=[...boots,...hands,...cart.getObjectsByProperty('name','Tyre')];
  function snapshot() {
    const pose=parts.flatMap(node=>{
      node.updateWorldMatrix(true,false);
      return node.matrixWorld.toArray();
    });
    return [...pose,...rig.visor.toArray(),...shadows.instanceMatrix.array];
  }
  hero.pushing=true;
  for (let i=0;i<35;i++) tick(.3,1.2,.6);
  const time=tick(.3,1.2,.6);
  const saved={...state,hero:{...hero},replaying:true};
  const expected=snapshot();
  for (let i=0;i<60;i++) tick(-1,0,-1);
  assert.ok(Object.isFrozen(saved.footing) && saved.footing.every(Number.isFinite));
  rig.update(saved,job,time,0);
  assert.deepEqual(snapshot(),expected);
});

test('paused repairs and work restore the parked casters without steering the live cart',()=>{
  const {state,hero,rig,tick,cart}=technician(true), recorder=flightRecorder();
  const tyres=cart.getObjectsByProperty('name','Tyre');
  const angles=()=>tyres.flatMap(wheel=>[wheel.parent.rotation.y,wheel.rotation.x]);
  state.phase='walk';
  hero.pushing=true;
  for(let i=0;i<30;i++)tick(.3,1.2,.6);
  hero.pushing=hero.free=false;
  state.phase='repair';
  const repair=tick(), parked=angles();
  recorder.remember(state,repair);
  state.phase='work';
  const work=tick();
  recorder.remember(state,work);
  state.phase='walk';
  hero.free=hero.pushing=true;
  for(let i=0;i<30;i++)tick(-1,0,-1);
  const end=tick(), live=angles();
  recorder.remember(state,end);
  assert.notDeepEqual(live,parked);

  recorder.open(false);
  for(const time of [repair,repair,work,end,work,repair]) {
    recorder.seek(time-repair);
    const sample=recorder.sample();
    rig.update(sample.state,sample.job,sample.time,0);
    assert.deepEqual(angles(),time===end?live:parked);
  }
  tick();
  assert.deepEqual(angles(),live);
});

test('the kneeling leg clears the falling jet without losing either valve grip',()=>{
  // Pressure changes the range, not the jet's horizontal direction.
  // Allow 21 mm for wave radius and lateral wobble in jet.mjs.
  const normal=new Vector3(1.7,0,.35).normalize();
  for (const jo of [true,false]) {
    const {hero,state,job,tick,root,boots,shins,hands}=technician(jo);
    hero.free=false;
    state.player=job.target;
    state.phase='repair';
    tick();
    state.phase='work';
    state.progress=.5;
    tick();
    root.updateMatrixWorld(true);
    const origin=new Vector3(job.bay*.8+.4,.46,.21),point=new Vector3();
    let clearance=Infinity;
    for (const mesh of [...boots,...shins]) {
      const vertices=mesh.geometry.attributes.position;
      for (let i=0;i<vertices.count;i++) {
        point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld);
        clearance=Math.min(clearance,point.sub(origin).dot(normal));
      }
    }
    assert.ok(clearance>.021);
    const key=root.getObjectByName('Valve key');
    hands.forEach((hand,k)=>{
      const palm=hand.localToWorld(new Vector3(0,-.076,.034));
      assert.ok(palm.distanceTo(key.localToWorld(new Vector3(k ? .111 : -.111,0,-.092)))<1e-7);
    });
  }
});

test('coolant tools leave and return to the belt in hand, without lifting off a held stop',()=>{
  for(const jo of [true,false]) {
    const {hero,state,root,hands,rig}=technician(jo);
    hero.free=false;
    const belt=root.getObjectByName('Utility belt');
    const palm=i=>hands[i].localToWorld(new Vector3(0,-.076,.034));
    for(const [step,alternate] of [[0,false],[1,false],[1,true]]) {
      state.step=step;
      state.alternate[state.index]=alternate;
      const job=incident(state);
      const tool=root.getObjectByName(step?'Collar spanner':'Valve key');
      const grip=step?new Vector3(-.144,0,-.1):new Vector3(-.111,0,-.092);
      Object.assign(state,{player:job.target,phase:'repair'});
      rig.update(state,job,0,dt);
      const ready=palm(0);
      state.phase='work';
      for(const t of [.045,.08,.12,.16,.36,.5,.74,.87,.91,.96]) {
        state.progress=t;
        rig.update(state,job,t,dt);
        assert.ok(tool.visible);
        const handle=tool.localToWorld(grip.clone());
        assert.ok(palm(0).distanceTo(handle)<1e-7,`${job.solution} floating at ${t}`);
        if(t<.05||t>.95) {
          assert.ok(handle.distanceTo(ready)<.12,'hand jumped away from the pouch');
          assert.ok(belt.worldToLocal(handle).z<.18,'missed the pouch');
        }
        if(t<.16||t>.87)continue;
        const z=.181+(alternate?.023:.122)*(1-MathUtils.smoothstep(t,.22,.74));
        const axis=new Vector3(job.bay*.8+.4,step?.46:.63,step?z:.264);
        assert.ok(tool.getWorldPosition(new Vector3()).distanceTo(axis)<1e-7,'unseated tool');
        const brace=step?new Vector3(axis.x-.082,.702,.241):tool.localToWorld(new Vector3(.111,0,-.092));
        assert.ok(palm(1).distanceTo(brace)<1e-7,'lost the brace');
      }
    }
  }
});

test('neither elbow locks while the open spanner turns clear of the backing plate',()=>{
  for(const jo of [true,false]) {
    const {hero,state,root,hands,rig}=technician(jo);
    hero.free=false;
    state.step=1;
    const job=incident(state);
    Object.assign(state,{player:job.target,phase:'work'});
    const shoulders=root.getObjectsByProperty('name','Sleeve');
    const elbows=root.getObjectsByProperty('name','Forearm');
    const spanner=root.getObjectByName('Collar spanner');
    for(const t of [.16,.25,.4,.58,.75,.87]) {
      state.progress=t;
      rig.update(state,job,t,dt);
      root.updateMatrixWorld(true);
      for(const [i,elbow] of elbows.entries()) {
        const upper=elbow.position.clone().sub(shoulders[i].position);
        const lower=hands[i].position.clone().sub(elbow.position);
        assert.ok(upper.angleTo(lower)>.3,`locked elbow ${i} at ${t}`);
      }
      assert.ok(padDepth(spanner,p=>p.z)>.153,`jaw in backing plate at ${t}`);
    }
  }
});

test('scrubbing into a nearby walk cannot replace the live work stance on return',()=>{
  const {rig,hero,state,job,tick,boots}=technician(true);
  state.player=job.target-33;
  state.phase='walk';
  const time=tick();
  const prior={...state,hero:{...hero},replaying:true};
  state.player=job.target;
  state.phase='repair';
  hero.free=false;
  for(let n=0;n<60;n++)tick();
  const contacts=lugs(boots);
  rig.update(prior,job,time,0);
  tick();
  lugs(boots).forEach((p,i)=>assert.ok(p.distanceTo(contacts[i])<1e-5,'replay foot leaked into live pose'));
});

test('standing up from a repair keeps a support foot and carries the head back into free movement',()=>{
  for (const jo of [true,false]) {
    const {rig,hero,state,job,root,boots,tick}=technician(jo);
    state.player=job.target;
    state.phase='repair';
    hero.free=false;
    hero.bodyYaw=-2.52;
    for(let i=0;i<48;i++)tick();
    const eye=rig.visor.clone(),center=root.position.clone();
    let captured,pose;
    hero.free=true;
    state.phase='walk';
    for(let i=0;i<42;i++) {
      const time=tick();
      assert.ok(root.position.distanceTo(center)<.044,'jump from service lane');
      assert.ok(rig.visor.distanceTo(eye)<.064,'head jumped on standing');
      assert.ok(Math.abs(Math.min(...lugs(boots).map(p=>p.y)))<.00001,'no support');
      if(i===10) {
        captured={...state,hero:{...hero},replaying:true,time};
        pose=lugs(boots);
      }
      center.copy(root.position);
      eye.copy(rig.visor);
    }
    assert.ok(Math.abs(root.position.z-state.lane/60)<1e-6);
    rig.update(captured,job,captured.time,0);
    assert.ok(lugs(boots).every((p,i)=>p.distanceTo(pose[i])<1e-6));
  }
});

test('a held backstep transfers load through the planted boot before leaving the valve',()=>{
  for(const jo of [true,false]){
    const {rig,state,job,root,boots}=technician(jo);
    state.player=job.target;
    enableHero(state,job);
    state.phase='repair';
    state.hero.free=false;
    const hip=root.getObjectByName('Utility belt'),at=new Vector3();
    const frame=n=>{heroStep(state,job,dt);rig.update(state,job,n*dt,dt)};
    for(let i=0;i<52;i++)frame(i);
    const start=root.position.clone();
    stepAway(state);
    state.hero.keys.add('KeyS');
    for(let i=52;i<112;i++) {
      frame(i);
      if(hip.getWorldPosition(at).y<.8*root.scale.x) {
        assert.ok(root.position.distanceTo(start)<.33,'walked before unloading the knee');
        assert.ok(Math.abs(Math.min(...lugs(boots).map(p=>p.y)))<.00001,'lifted both boots');
      }
    }
    assert.ok(root.position.distanceTo(start)>.86,'held input was lost');
  }
});

// Check the rendered pads, not just the wrist target. A fist can be centred
// on a control but curl straight through its shaft.
function padDepth(mesh,distance) {
  const points=mesh.geometry.attributes.position;
  const p=new Vector3();
  let depth=Infinity;
  for(let i=0;i<points.count;i++) {
    p.fromBufferAttribute(points,i).applyMatrix4(mesh.matrixWorld);
    depth=Math.min(depth,distance(p));
  }
  return depth;
}

test('the filter grip and both finger pads follow the tilted cartridge clear of the paper',()=>{
  const axis=new Vector3(1,0,0);
  for(const jo of [true,false]){
    const {hero,state,rig,root,hands}=technician(jo);
    hero.free=false;
    state.index=state.jobs.findIndex(([type])=>type==='thermal');
    state.alternate[state.index]=true;
    const job=incident(state),pads=hands.map(h=>h.getObjectsByProperty('name','Fingertips')[1]);
    Object.assign(state,{player:job.target,phase:'work'});
    for(const t of [.16,.47,.8]){
      state.progress=t;
      const pin=rig.update(state,job,t,dt);
      root.updateMatrixWorld(true);
      const slide=MathUtils.smoothstep(t,.17,.8);
      const center=new Vector3(job.bay*.8+.4,1.48-.39*slide,.263+.095*slide);
      const local=p=>p.sub(center).applyAxisAngle(axis,.26*slide);
      assert.ok(local(pin).distanceTo(new Vector3(0,-.23,.025))<1e-7);
      for(const [i,pad] of pads.entries()){
        assert.ok(padDepth(pad,p=>local(p).z)>.008,'buried fingertip');
        const gap=padDepth(pad,p=>{
          const {y,z}=local(p);
          return i?Math.max(Math.abs(y-.256)-.0115,Math.abs(z)-.012)
            :Math.max(Math.abs(y+.23)-.018,Math.abs(z-.025)-.019);
        });
        assert.ok(Math.abs(gap)<.006,'lost lip or rail');
      }
    }
  }
});

test('the throwing elbow follows both ATS directions and the isolator while the other arm braces',()=>{
  for(const jo of [true,false]) {
    const {hero,state,job,tick,root,hands,rig}=technician(jo);
    hero.free=false;
    const forearms=root.getObjectsByProperty('name','Forearm');
    const shoulders=root.getObjectsByProperty('name','Sleeve');
    const pads=[...hands[0].getObjectsByProperty('name','Fingertips'),hands[0].getObjectByName('Thumb')];
    for(const [type,alternate] of [['power',false],['power',true],['fire',false]]) {
      state.index=state.jobs.findIndex(([fault])=>fault===type);
      state.alternate[state.index]=alternate;
      Object.assign(job,incident(state));
      state.player=job.target;
      state.phase='repair';
      tick();
      state.phase='work';
      const elbows=[];
      for(const t of [.16,.23,.34,.45,.55,.68,.8]) {
        state.progress=t;
        const pin=rig.update(state,job,t,dt);
        root.updateMatrixWorld(true);
        elbows.push(forearms[0].position.clone());
        const a=(alternate?-1:1)*(-.85+1.76*MathUtils.smoothstep(t,.31,.62));
        const center=new Vector3(job.bay*.8+.4,1.21,.181),axis=new Vector3(1,0,0);
        if(type==='power')assert.ok(pin.distanceTo(new Vector3(0,0,.072).applyAxisAngle(axis,a).add(center))<1e-7);
        for(const pad of pads) {
          const depth=padDepth(pad,p=>{
            if(type==='fire')return Math.max(
              Math.hypot(p.x-job.target/60+.23,p.y-1.113)-.05,Math.abs(p.z-.522)-.017);
            p.sub(center).applyAxisAngle(axis,-a);
            return Math.max(Math.abs(p.x)-.1025,Math.abs(p.y)-.0265,Math.abs(p.z-.072)-.0235);
          });
          assert.ok(Math.abs(depth)<.01,job.solution+' '+pad.name+' depth '+depth);
        }
        for(const [i,elbow] of forearms.entries()) {
          const upper=elbow.position.clone().sub(shoulders[i].position);
          const lower=hands[i].position.clone().sub(elbow.position);
          assert.ok(upper.angleTo(lower)>.4,'locked elbow');
        }
      }
      assert.ok(elbows.some(p=>elbows.some(q=>p.distanceTo(q)>.065)),job.solution+' elbow travel');
    }
  }
});
