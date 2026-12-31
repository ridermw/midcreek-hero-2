import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { createRig } from '../game/rig.mjs';
import { createAisle, advanceAisle, guide, radio } from '../game/long-aisle.mjs';
import { incident } from '../game/shift.mjs';

const up=new Vector3(0,1,0);
const palm=hand=>hand.localToWorld(new Vector3(0,-.076,.034));

function actor(jo=true,hz=60) {
  const scene=new Scene(),rig=createRig(scene),state=createAisle('practice','tray',jo);
  const h=state.hero;
  h.bodyYaw=.79;
  h.yaw=Math.PI-h.bodyYaw;
  const world=(x,y,z)=>new Vector3(x,y,z).applyAxisAngle(up,h.bodyYaw)
    .add(new Vector3(state.player/60,0,state.lane/60));
  let time=0;
  function tick(n=1) {
    for(let i=0;i<n;i++)rig.update(state,incident(state),time+=1/hz,1/hz);
  }
  tick();
  const find=name=>scene.getObjectsByProperty('name',name);
  return {state,tick,world,hands:find('Glove'),arms:[...find('Sleeve'),...find('Forearm')],
    shins:find('Shin'),head:find('Head')[0]};
}

test('a single glove finds a low grip after the gaze; an unreachable grip cannot stretch the arm',()=>{
  for(const jo of [true,false]){
    const {state,tick,world,hands,arms,head}=actor(jo);
    const low=world(.13,.54,.59),start=palm(hands[1]);
    const pitch=head.rotation.x;
    state.contactGrip={right:low.toArray(),weight:.25};
    tick(4);
    assert.ok(head.rotation.x>pitch+.2);
    assert.ok(palm(hands[1]).distanceTo(start)<.15);
    state.contactGrip.weight=1;
    tick(15);
    assert.ok(palm(hands[1]).distanceTo(low)<.01);
    assert.ok(palm(hands[0]).distanceTo(low)>.25);
    state.contactGrip=null;
    tick();
    assert.ok(palm(hands[1]).distanceTo(low)<.05,'snapped off the grip');
    tick(16);
    const high=world(-.17,1.51,.62);
    state.contactGrip={left:high.toArray(),weight:1};
    tick(17);
    assert.ok(palm(hands[0]).distanceTo(high)<.01);
    state.contactGrip.left=world(-.17,1.51,2).toArray();
    tick(10);
    assert.ok(arms.every(b=>Math.abs(b.scale.y-1)<1e-6));
  }
});

test('Visor keeps idle gloves down and leaves Trace on while a nearby partner works',()=>{
  const {state,tick,hands}=actor();
  state.visor=true;
  tick(195);
  assert.ok(hands.every(hand=>hand.position.y<1),'unrequested watch check');
  state.scan=true;
  tick(20);
  const lifted=hands[1].position.y;
  assert.ok(lifted>1.1,'deliberate scanner check unavailable');
  state.partner.phase='work';
  state.partner.hero.free=false;
  state.partner.player=state.player+60;
  for(const reduced of [false,true]){
    state.reduced=reduced;
    tick(20);
    assert.ok(hands[1].position.y<lifted-.15);
    assert.ok(hands[0].position.y<1,'pointing glove obscured work');
    assert.ok(state.visor&&state.scan);
  }
});

test('the coworker steers one shared trolley and both gloves hold its moving bar',()=>{
  const s=createAisle('shortest'),p=s.partner;
  const scene=new Scene(),branch=new Group();
  scene.add(branch);
  const player=createRig(scene),partner=createRig(branch,true);
  const hands=branch.getObjectsByProperty('name','Glove');
  const carts=scene.getObjectsByProperty('name','Field cart');
  assert.equal(carts.length,1);
  assert.ok(guide(s,'tray'));
  for(let i=0;i<600&&s.aisle.walk;i++)advanceAisle(s,1/60);
  assert.ok(radio(s,'cart'));
  let pushing=0;
  for(let i=0;i<1200&&s.aisle.crew.task;i++){
    advanceAisle(s,1/60);
    player.update(s,incident(s),i/60,1/60);
    partner.update(p,incident(p),i/60,1/60,s);
    if(!p.hero.pushing||++pushing<20)continue;
    for(const [k,hand] of hands.entries()){
      const bar=carts[0].localToWorld(new Vector3(k?.155:-.155,1.025,-.458));
      assert.ok(palm(hand).distanceTo(bar)<.01);
    }
  }
  assert.ok(pushing>60);
  assert.equal(s.aisle.cart.owner,null);
});

test('brisk steps keep real leg lengths and stop when forward input is blocked',()=>{
  for(const hz of [30,60,120]){
    const {state,tick,shins}=actor(true,hz),h=state.hero;
    state.speed=1;
    h.vx=3.12*Math.sin(h.bodyYaw);
    h.vz=3.12*Math.cos(h.bodyYaw);
    let beat;
    for(let i=0;i<2*hz;i++) {
      state.player+=60*h.vx/hz;
      state.lane+=60*h.vz/hz;
      tick();
      assert.ok(shins.every(b=>Math.abs(b.scale.y-1)<1e-6));
      if(i===hz-1)beat=state.footing[0];
    }
    const cadence=state.footing[0]-beat;
    assert.ok(cadence>3&&cadence<4.5,'recovering feet could not keep up with the hips');
    tick(hz);
    const stopped=state.footing[0];
    tick(hz);
    assert.equal(state.footing[0],stopped);
  }
});

test('taking B07 mid-stroke lowers the body continuously and loads the actual rear kneepad',()=>{
  const s=createAisle(),p=s.partner,scene=new Scene(),rig=createRig(scene,true);
  const shin=scene.getObjectByName('Shin'),vertex=new Vector3();
  assert.ok(radio(s,'take','coolant'));
  let eye,contact=false;
  for(let i=0;i<480&&s.aisle.crew.task;i++){
    advanceAisle(s,1/60);
    rig.update(p,incident(p),i/60,1/60,s);
    if(eye)assert.ok(eye.distanceTo(rig.visor)<.11,'skipped the kneel or release');
    eye=rig.visor.clone();
    if(contact||p.phase!=='work'||s.aisle.tickets.coolant.progress<.5)continue;
    shin.updateWorldMatrix(true,false);
    const points=shin.geometry.attributes.position;
    let gap=Infinity;
    for(let j=0;j<points.count;j++)
      gap=Math.min(gap,vertex.fromBufferAttribute(points,j).applyMatrix4(shin.matrixWorld).y);
    assert.ok(gap>-.003&&gap<.008,`knee ${gap} m above floor`);
    contact=true;
  }
  assert.ok(contact);
});

test('two occupied hands put the thumb and fingertip pads against the taped parcel lids',()=>{
  for(const jo of [true,false]){
    const {state,tick,world,hands}=actor(jo);
    state.carrying=['Failed HDD','PSU'];
    tick(30);
    for(const [i,hand] of hands.entries()){
      const center=world(i?.324:-.324,.752,.131),point=new Vector3();
      hand.updateWorldMatrix(true,true);
      for(const pad of [hand.getObjectByName('Thumb'),...hand.getObjectsByProperty('name','Fingertips')]){
        const vertices=pad.geometry.attributes.position;
        let gap=Infinity;
        for(let j=0;j<vertices.count;j++){
          point.fromBufferAttribute(vertices,j).applyMatrix4(pad.matrixWorld).sub(center)
            .applyAxisAngle(up,-state.hero.bodyYaw);
          gap=Math.min(gap,Math.max(Math.abs(point.x)-.104,point.y-.075,Math.abs(point.z)-.118));
        }
        assert.ok(Math.abs(gap)<.01,`missed parcel by ${gap} m`);
      }
    }
  }
});
