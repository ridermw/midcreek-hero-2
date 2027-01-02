import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Raycaster, Scene, Vector3 } from 'three';
import { createRig } from '../game/rig.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { flightRecorder } from '../game/playback.mjs';

function operator() {
  const scene=new Scene(), rig=createRig(scene);
  const state=createShift(true), job=incident(state);
  const hero=state.hero={free:true,pushing:false,cartX:1,cartZ:2,cartYaw:0,pitch:-.12};
  const tail=scene.getObjectByName('Ponytail');
  const {position,color}=tail.geometry.attributes;
  function tick(i,speed=0,yaw=0,look=0) {
    hero.bodyYaw=yaw;
    hero.yaw=Math.PI-yaw-look;
    hero.vx=speed*Math.sin(yaw);
    hero.vz=speed*Math.cos(yaw);
    state.player+=hero.vx;
    state.lane+=hero.vz;
    state.speed=speed/1.62;
    if(hero.pushing) {
      hero.cartYaw=yaw;
      hero.cartX=state.player/60+.87*Math.sin(yaw);
      hero.cartZ=state.lane/60+.87*Math.cos(yaw);
    }
    rig.update(state,job,i/60,1/60);
    scene.updateMatrixWorld();
  }
  return {scene,rig,state,hero,tail,position,color,tick};
}

test('The amber tie stays pinned while separate locks flex and slide over her shoulder',()=>{
  const {scene,tail,hero,position,color,tick}=operator();
  tick(0);
  const ids=Array.from({length:position.count},(_,i)=>i);
  const tie=ids.find(i=>color.getX(i)>.4);
  const ends=ids.filter(i=>position.getY(i)<-.18).sort((a,b)=>position.getX(a)-position.getX(b));
  const at=i=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(tail.matrix);
  const pin=at(tie), spans=[];
  for(let i=1;i<=92;i++) {
    hero.pushing=i>51;
    if(hero.pushing)hero.pitch=.43;
    tick(i,i<38?1.62:i<52?0:1.32,Math.min(2,i*.04),hero.pushing?-.95:0);
    assert.ok(at(tie).distanceTo(pin)<1e-7);
    spans.push(at(ends[0]).distanceTo(at(ends.at(-1))));
  }
  assert.ok(Math.max(...spans)-Math.min(...spans)>.003);

  // Test the rendered cloth, independently of the solver's collision proxy.
  const vest=scene.getObjectByName('High visibility vest');
  const cloth=[vest,...scene.getObjectsByProperty('name','Sleeve')];
  const ray=new Raycaster();
  ray.layers.enableAll();
  ray.ray.direction.set(0,0,1).applyQuaternion(vest.getWorldQuaternion(new Quaternion()));
  let gap=Infinity;
  for(const i of ids) {
    ray.ray.origin.fromBufferAttribute(position,i).applyMatrix4(tail.matrixWorld)
      .addScaledVector(ray.ray.direction,-.6);
    const hit=ray.intersectObjects(cloth,false)[0];
    if(hit)gap=Math.min(gap,hit.distance-.6);
  }
  assert.ok(gap>=0 && gap<.025,'hair should brush but not pierce a shoulder');
});

test('seeking restores the captured bends without advancing live hair; reduced motion has no ring-down',()=>{
  const {rig,state,position,tail,tick}=operator(), recorder=flightRecorder();
  const snapshots=new Map();
  for(let i=0;i<=100;i++) {
    tick(i,i<58?1.45:0,.024*i);
    recorder.remember(state,i/60);
    if([22,52,76,100].includes(i))snapshots.set(i,position.array.slice());
  }
  recorder.open(false);
  for(const i of [52,76,22,52]) {
    recorder.seek(i/60);
    const sample=recorder.sample();
    rig.update(sample.state,sample.job,sample.time,0);
    assert.deepEqual(position.array,snapshots.get(i));
  }
  rig.update(state,incident(state),100/60,0);
  assert.deepEqual(position.array,snapshots.get(100));
  state.reduced=true;
  tick(101);
  const still=position.array.slice();
  for(let i=102;i<=115;i++)tick(i);
  assert.deepEqual(position.array,still);
  state.ponytail=false;
  tick(116);
  assert.equal(tail.visible,false);
});
