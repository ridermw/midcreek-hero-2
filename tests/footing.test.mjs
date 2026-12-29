import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { createRig } from '../game/rig.mjs';
import { createShift, incident } from '../game/shift.mjs';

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
