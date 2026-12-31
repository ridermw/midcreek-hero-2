import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { bounds, boxes, hitBox, sites } from '../game/aisle-layout.mjs';
import { dolly, toggleVisor, wheelMetres } from '../game/dolly.mjs';
import { heroStep, panCommand, setCommand } from '../game/hero.mjs';
import { createLens } from '../game/lens.mjs';
import { advanceAisle, createAisle, leaveWork, radio, work } from '../game/long-aisle.mjs';
import { steer } from '../game/patrol.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createRig } from '../game/rig.mjs';
import { incident } from '../game/shift.mjs';
import { controlPoint } from '../game/visor.mjs';

const desktop={clientWidth:1280,clientHeight:720};
const phone={clientWidth:390,clientHeight:844};

function checkView(camera,s,head) {
  const {yaw,pitch}=s.hero;
  const wanted=new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
  assert.ok(camera.getWorldDirection(new Vector3()).distanceTo(wanted)<1e-8,'input lost to body turn');
  assert.ok(camera.layers.isEnabled(0)&&camera.layers.isEnabled(7),'hands or partner missing');
  assert.ok(!camera.layers.isEnabled(3),'observer arm visible over the real gloves');
  if(head.distanceTo(camera.position)<.32)assert.ok(!camera.layers.isEnabled(5),'inside helmet');
  for(const b of boxes)if(b.kind==='bank'||b.kind==='wall'){
    assert.equal(hitBox(head,camera.position,b),Infinity,'arm crossed a partition');
  }
  for(const x of [-1,1])for(const y of [-1,1]) {
    const p=new Vector3(x,y,-1).unproject(camera);
    assert.ok(p.x>bounds.x0&&p.x<bounds.x1&&p.z>bounds.z0&&p.z<bounds.z1&&p.y>0);
    for(const b of boxes) {
      assert.ok(p.x<b.x0||p.x>b.x1||p.z<b.z0||p.z>b.z1||p.y>b.h,'near corner in '+b.kind);
    }
  }
}

test('wheel units preserve small reversals, ignore browser zoom and cross a deliberate visor detent',()=>{
  const s=createAisle();
  const notch=wheelMetres({deltaY:-100,deltaMode:0});
  assert.ok(notch<0);
  assert.equal(wheelMetres({deltaY:-3,deltaMode:1}),notch);
  assert.ok(wheelMetres({deltaY:1,deltaMode:2})>-notch);
  assert.equal(wheelMetres({deltaY:.5}),-notch/200);
  for(const key of ['ctrlKey','metaKey'])assert.equal(wheelMetres({deltaY:200,[key]:true}),0);
  s.scan=true;
  dolly(s,1.2);
  const chosen=s.hero.boom;
  dolly(s,-chosen);
  for(let i=0;i<15;i++){
    dolly(s,.1);
    dolly(s,-.1);
    assert.equal(s.visor,true);
  }
  toggleVisor(s);
  assert.equal(s.hero.boom,chosen);
  toggleVisor(s);
  dolly(s,.22);
  dolly(s,-.11);
  assert.equal(s.visor,false);
  dolly(s,-.11);
  assert.equal(s.visor,true);
  assert.equal(s.scan,true);
});

test('keyboard turns and repeated zoom reversals in the loaded old-bank cut keep the near plane clear',()=>{
  for(const [canvas,hz] of [[desktop,60],[phone,30]]) {
    const s=createAisle(),job=incident(s),lens=createLens(canvas),rig=createRig(new Scene());
    const h=s.hero,dt=1/hz;
    s.carrying.push('HDD');
    s.player=-13.8*60;
    s.lane=.55*60;
    Object.assign(h,{yaw:0,pitch:-.13,bodyYaw:Math.PI});
    lens.camera.layers.enable(3);
    const keys=[[0,'KeyW',true],[.52,'KeyW',false],[.54,'ArrowRight',true],
      [1.9,'ArrowRight',false],[1.93,'ArrowLeft',true],[2.3,'KeyQ',true],
      [2.72,'KeyQ',false],[3.6,'ArrowLeft',false]];
    let previous;
    for(let n=0;n<5*hz;n++) {
      for(const [time,key,held] of keys)if(n===Math.round(time*hz))steer(h,key,held);
      if([1.6,1.72,2,2.8,3.1,3.25].some(t=>n===Math.round(t*hz)))toggleVisor(s);
      heroStep(s,job,dt);
      rig.update(s,job,n*dt,dt);
      lens.follow(s,job,n*dt,dt,rig.visor);
      checkView(lens.camera,s,rig.visor);
      if(previous)assert.ok(previous.distanceTo(lens.camera.position)<16*dt,`jamb jump at ${n}/${hz}`);
      previous=lens.camera.position.clone();
    }
    assert.ok(s.lane<0&&s.lane> -60,'boots did not enter the narrow passage');
    assert.equal(s.visor,false);
  }
});

test('a wall never selects Visor, overwrites the requested metres or changes release speed with display rate',()=>{
  const samples=[];
  for(const hz of [30,60,120]){
    const s=createAisle(),lens=createLens(desktop),job=incident(s),head=new Vector3(-13.8,1.6,-.5);
    s.player=60*head.x;s.lane=60*head.z;
    Object.assign(s.hero,{boom:4.2,yaw:Math.PI/2,pitch:0});
    const draw=(n,dt=1/hz)=>lens.follow(s,job,n/hz,dt,head);
    draw(0);
    assert.ok(head.distanceTo(lens.camera.position)<.7);
    assert.ok(!s.visor);
    for(const start of [0,hz]){
      toggleVisor(s);
      for(let i=1;i<=hz;i++)draw(start+i);
    }
    assert.equal(s.hero.boom,4.2);
    s.hero.yaw=0;
    draw(2*hz,0);
    let last=lens.camera.position.z;
    for(let i=1;i<=hz;i++) {
      draw(2*hz+i);
      const z=lens.camera.position.z;
      assert.ok(z>=last&&z-last<10/hz,'jump or rebound on clearing the wall');
      if(i===hz/10)samples.push(z);
      last=z;
    }
    assert.ok(last-head.z>4);
  }
  assert.ok(Math.max(...samples)-Math.min(...samples)<.001);
});

test('a standing lens clears the low bench; a descending one stops on the top, a kneeling one at the lip',()=>{
  const s=createAisle(),lens=createLens(desktop),job=incident(s);
  const bench=boxes.find(b=>b.kind==='bench'&&b.z0<0);
  const head=new Vector3((bench.x0+bench.x1)/2,1.62,bench.z1+.65);
  s.player=60*head.x;s.lane=60*head.z;
  s.reduced=true;
  Object.assign(s.hero,{boom:4,yaw:Math.PI,pitch:0});
  function draw(){
    lens.follow(s,job,0,1/60,head);
    checkView(lens.camera,s,head);
    return lens.camera.position.z;
  }
  const high=draw();
  assert.ok(high<bench.z1);
  s.hero.pitch=.4;
  const down=draw();
  assert.ok(down>high&&down<bench.z1&&lens.camera.position.y>bench.h);
  head.y=.97;
  assert.ok(draw()>bench.z1);
});

test('a live B07 stroke stays in view from the same hands through kneeling, zoom reversal and release',()=>{
  for(const [canvas,jo] of [[desktop,true],[phone,false]]) {
    const s=createAisle('practice','coolant',jo),lens=createLens(canvas),job=incident(s);
    const rig=createRig(new Scene()),dt=1/60,hub=new Vector3();
    s.player=job.target;s.lane=64;
    Object.assign(s.hero,{yaw:-.94,pitch:-.8,bodyYaw:Math.PI+.94});
    let previous,grip;
    for(let n=0;n<180;n++){
      if(n===20) {
        assert.ok(work(s,'coolant','turn',.4));
        grip=s.ratchet;
      }
      if([40,51,57,98].includes(n))toggleVisor(s);
      if(n===139)leaveWork(s);
      rig.update(s,job,n*dt,dt);
      lens.follow(s,job,n*dt,dt,rig.visor);
      checkView(lens.camera,s,rig.visor);
      if(previous)assert.ok(previous.distanceTo(lens.camera.position)<.24,`work jump on frame ${n}`);
      if(n>=20&&n<139){
        assert.equal(s.ratchet,grip);
        assert.ok(s.handsOn);
        const [x,y,d]=lens.project(...controlPoint(hub,s,job));
        assert.ok(x>40&&x<canvas.clientWidth-40&&y>60&&y<canvas.clientHeight-80&&Math.abs(d)<1);
      }
      if(n===97) {
        assert.ok(rig.valveKey.visible&&lens.camera.layers.test(rig.valveKey.layers));
        assert.ok(rig.visor.distanceTo(lens.camera.position)<.05);
      }
      previous=lens.camera.position.clone();
    }
    assert.ok(lens.camera.layers.isEnabled(5));
  }
});

test('Command can pan to the far edge, fit every hall corner and preserve metre-space picking',()=>{
  for(const canvas of [desktop,phone]) {
    const s=createAisle(),lens=createLens(canvas),job=incident(s);
    setCommand(s,true);
    panCommand(s.hero.command,100,-100);
    s.zoom=1.6;
    lens.follow(s,job,0,1/60);
    assert.ok(lens.camera.position.x>12&&lens.camera.position.z< -5);
    s.zoom=.8;
    lens.follow(s,job,1,1/60);
    for(const x of [bounds.x0,bounds.x1])for(const z of [bounds.z0,bounds.z1]){
      for(const y of [.007,3.25]) {
        const [u,v,depth]=lens.project(x,y,z);
        assert.ok(u>0&&u<canvas.clientWidth&&v>0&&v<canvas.clientHeight&&Math.abs(depth)<1);
        if(y===.007) {
          const [a,b]=lens.onFloorTile(u,v);
          assert.ok(Math.hypot(a-x,b-z)<1e-6);
        }
      }
    }
  }
});

for(const [key,step,control] of [
  ['thermal',0,[-2,1.48,.238]],
  ['power',1,[1.387,.961,.233]],
  ['fire',0,[-5.93,1.113,.522]],
]) {
  test(`Lead cam centres the delegated ${sites[key].id} control during replay`,()=>{
    const s=createAisle('practice',key),tape=flightRecorder(),lens=createLens(desktop);
    assert.ok(radio(s,'take',key));
    while(s.aisle.time<10&&(s.partner.hero.free||s.partner.step!==step))advanceAisle(s,1/60);
    assert.ok(!s.partner.hero.free&&s.partner.step===step);
    tape.remember(s,s.aisle.time);
    tape.open(false);
    const {state,job,time}=tape.sample(),p=state.partner;
    state.replayAngle=6;
    lens.follow(state,job,time,0,null,new Vector3(p.player/60,1.6,p.lane/60));
    const [x,y,d]=lens.project(...control);
    assert.ok(Math.abs(d)<1&&Math.hypot(x-desktop.clientWidth/2,y-desktop.clientHeight/2)<1);
  });
}

test('a replay scrub restores the in-flight physical rail and never swaps the two helmets',()=>{
  const s=createAisle(),lens=createLens(desktop),job=incident(s),tape=flightRecorder();
  s.player=sites.bench.slot.x*60;
  s.lane=sites.bench.slot.z*60;
  s.hero.yaw=0;
  const head=new Vector3(s.player/60,1.55,s.lane/60),lead=new Vector3(s.partner.player/60,1.65,s.partner.lane/60);
  for(let i=0;i<=20;i++) {
    if(i===4)toggleVisor(s);
    lens.follow(s,job,i/60,1/60,head,lead);
    tape.remember(s,i/60);
  }
  const before=lens.camera.position.clone();
  tape.open(false);
  tape.seek(0);
  const shot=tape.sample();
  for(const angle of [0,1,2,4,5,3,6,3,0]) {
    shot.state.replayAngle=angle;
    lens.follow(shot.state,shot.job,shot.time,0,head,lead);
    assert.equal(lens.camera.layers.isEnabled(5),angle!==3);
    assert.equal(lens.camera.layers.isEnabled(7),angle!==6);
    if(!angle)assert.ok(lens.camera.position.distanceTo(new Vector3().fromArray(shot.state.lensPose))<1e-6);
    if(angle===1||angle===4) {
      assert.ok(!boxes.some(box=>hitBox(head,lens.camera.position,box)<1),'replay behind racks');
    }
    if(angle===2||angle===5) {
      for(const p of angle===5?[head,lead]:[head]){
        const [x,y,d]=lens.project(...p);
        assert.ok(x>0&&x<desktop.clientWidth&&y>0&&y<desktop.clientHeight&&Math.abs(d)<1);
        assert.ok(lens.project(p.x,3.2,p.z)[2]<-1,'cutaway blocked by canopy');
      }
    } else assert.ok(lens.camera.near<.1,'cutaway leaked into a ground view');
  }
  lens.follow(s,job,20/60,0,head,lead);
  assert.ok(lens.camera.position.distanceTo(before)<.001);
});
