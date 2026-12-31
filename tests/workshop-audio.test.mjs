import test from 'node:test';
import assert from 'node:assert/strict';
import { sites, storage } from '../game/aisle-layout.mjs';
import { acousticPath, workshopMix } from '../game/workshop/sound.mjs';

test('the storage swell is continuous across corners; only open calls lift the capped pulse',()=>{
  const mix=(dx,dz,n)=>{
    const tickets=Array.from({length:16},(_,i)=>({done:i>=n}));
    return workshopMix({x:storage.x1+dx,z:storage.z1+dz},tickets);
  };
  const quiet=mix(0,0,0), busy=mix(0,0,3), far=mix(3,0,3);
  assert.equal(quiet.bed,busy.bed);
  assert.ok(quiet.pulse<busy.pulse&&busy.pulse<mix(0,0,12).pulse);
  assert.deepEqual(mix(0,0,12),mix(0,0,16));
  assert.deepEqual(mix(-1,-2,3),busy);
  assert.ok(far.bed<busy.bed&&far.pulse<busy.pulse);
  assert.equal(far.bed,mix(1.8,2.4,3).bed);
  assert.ok(Math.abs(mix(.9,1.2,3).bed-(far.bed+busy.bed)/2)<1e-8);
});

test('C08 and C09 remain on opposite service faces through a head turn',()=>{
  const ear={x:16.8,z:1,yaw:0};
  const front=acousticPath(ear,sites.fan), rear=acousticPath(ear,sites.supply);
  assert.ok(front.side<0&&rear.side>0);
  assert.ok(front.level>rear.level*2&&front.hz>rear.hz*5);
  ear.yaw=Math.PI;
  assert.ok(acousticPath(ear,sites.fan).side>0);
  ear.z=-2.17;
  assert.ok(acousticPath(ear,sites.supply).hz>acousticPath(ear,sites.fan).hz*5);
});
