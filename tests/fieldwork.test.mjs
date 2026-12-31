import test from 'node:test';
import assert from 'node:assert/strict';
import { createAisle, advanceAisle, radio, guide, leaveWork, work, pick, report, face, interrupt } from '../game/long-aisle.mjs';
import { clearAisle, distance, sites } from '../game/aisle-layout.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { incident } from '../game/shift.mjs';
import { position, station, consult, transfer, partName, lessons } from '../game/fieldwork.mjs';

function until(s,test,limit=35,hz=60) {
  for(let i=0;i<hz*limit;i++){
    if(test())return;
    advanceAisle(s,1/hz);
  }
  assert.fail(JSON.stringify({here:position(s),other:position(s.partner),crew:s.aisle.crew,text:s.aisle.message}));
}
function go(s,key) {
  assert.ok(guide(s,key));
  until(s,()=>!s.hero.destination&&!s.aisle.walk);
  assert.ok(distance(position(s),station(s,key,'player'))<.17,key);
}

test('no countdown, dispatch, or auto-start when walking past B07; manual travel persists between grips',()=>{
  const s=createAisle();
  const leak=s.aisle.tickets.coolant;
  for(let i=0;i<600;i++)advanceAisle(s,1/30);
  assert.equal(s.energy,null);
  assert.equal(leak.progress,0);
  assert.equal(s.phase,'walk');
  assert.equal(work(s,'coolant'),false,'no reaching across the room');
  go(s,'coolant');
  assert.ok(work(s,'coolant','turn',.17));
  assert.ok(leak.progress>0&&leak.progress<.25);
  const held=leak.progress;
  leaveWork(s);
  for(let i=0;i<40;i++)advanceAisle(s,1/30);
  assert.equal(leak.progress,held);
  for(let i=0;i<4;i++)work(s,'coolant','turn');
  assert.equal(leak.step,1);
  assert.match(consult(s,'coolant'),/0\.2 mm/);
  assert.equal(work(s,'coolant','clamp'),false);
  assert.equal(leak.done,false);
  assert.ok(work(s,'coolant','seal'));
  assert.equal(leak.done,false,'choosing a spare must not seat it');
  assert.equal(s.phase,'work');
  assert.ok(work(s,'coolant','seatSeal',.21));
  const fitting=leak.progress;
  leaveWork(s);
  assert.equal(leak.progress,fitting);
  assert.ok(work(s,'coolant','seatSeal'));
  assert.equal(leak.done,true);
  assert.equal(s.aisle.errors,1);
  assert.equal(s.hero.free,true);
  assert.equal(work(s,'coolant','seal'),false);
});

test('wrong sockets keep the free end in hand and the fourth distinct mate restores service',()=>{
  const s=createAisle('practice','cable');
  const cable=s.aisle.tickets.cable;
  go(s,'cable');
  assert.ok(work(s,'cable','end:1'));
  assert.equal(work(s,'cable','socket:2'),false);
  assert.equal(cable.end,1);
  assert.ok(work(s,'cable','socket:1'));
  leaveWork(s);
  for(const i of [3,0,2]){
    assert.equal(cable.done,false);
    assert.ok(work(s,'cable','end:'+i));
    assert.ok(work(s,'cable','socket:'+i));
  }
  assert.equal(cable.done,true);
  assert.equal(cable.links,15);
});

test('inventory is finite and conserved across mixed returns, wrong bin, and repair-first service',()=>{
  const s=createAisle('shortest');
  const {disk,supply}=s.aisle.tickets;
  go(s,'stock');
  for(const key of ['disk','supply'])assert.ok(work(s,'stock','get:'+key));
  assert.equal(work(s,'stock','get:disk'),false);
  assert.equal(s.carrying.length,2);
  go(s,'disk');
  assert.ok(work(s,'disk','stage'));
  assert.ok(work(s,'disk','remove'));
  assert.ok(work(s,'disk','install'));
  assert.equal(disk.service,true);
  assert.equal(disk.done,false);
  go(s,'supply');
  assert.ok(work(s,'supply','stage'));
  assert.ok(work(s,'supply','remove'));
  assert.ok(work(s,'supply','install'));
  go(s,'green');
  assert.equal(work(s,'green','return:disk'),false);
  assert.ok(s.carrying.includes(partName('disk',true)));
  assert.ok(work(s,'green','return:supply'));
  assert.equal(supply.done,true);
  go(s,'dbd');
  assert.ok(work(s,'dbd','return:disk'));
  assert.equal(disk.done,true);
  assert.deepEqual(s.carrying,[]);
});

test('a failed device can be disposed first without prematurely closing its ticket',()=>{
  const s=createAisle('practice','disk');
  go(s,'disk');
  assert.ok(work(s,'disk','remove'));
  go(s,'dbd');
  assert.ok(work(s,'dbd','return:disk'));
  assert.equal(s.aisle.tickets.disk.done,false);
  go(s,'stock');
  assert.ok(work(s,'stock','get:disk'));
  go(s,'disk');
  assert.ok(work(s,'disk','install'));
  assert.equal(s.aisle.tickets.disk.done,true);
});

test('either coworker can do B07 without dragging the observer or skipping physical travel',()=>{
  for(const jo of [true,false]){
    const s=createAisle('explore','coolant',jo);
    const before=position(s),p=s.partner,leak=s.aisle.tickets.coolant;
    assert.notEqual(s.ponytail,p.ponytail);
    assert.ok(radio(s,'take','coolant'));
    let last=position(p),moving=0,working=0;
    until(s,()=>{
      const gap=distance(last,position(p));
      assert.ok(gap<.07);
      moving+=gap;
      if(p.phase==='work'&&leak.progress>0&&leak.progress<1)working++;
      last=position(p);
      return leak.done&&!s.aisle.crew.task;
    });
    assert.ok(moving>1&&working>12);
    assert.deepEqual(position(s),before);
    assert.equal(leak.owner,null);
    assert.match(s.aisle.message,/B07/);
    assert.equal(radio(s,'take','coolant'),false);
  }
});

test('an explicit handback transfers ownership once and retains the partial turn',()=>{
  const s=createAisle();
  const t=s.aisle.tickets.coolant;
  radio(s,'take','coolant');
  until(s,()=>t.progress>.2);
  const held=t.progress;
  assert.ok(radio(s,'handback'));
  until(s,()=>!s.aisle.crew.task);
  assert.equal(t.progress,held);
  assert.equal(t.done,false);
  go(s,'coolant');
  assert.ok(work(s,'coolant','turn'));
  assert.ok(t.progress>held);
  assert.equal(transfer(s,'partner','HDD'),false);
});

test('shared tray rests on guides if interrupted and both roles are playable',()=>{
  for(const role of ['guide','support']){
    const s=createAisle('practice','tray');
    const t=s.aisle.tickets.tray;
    assert.equal(work(s,'tray','slide'),false);
    assert.ok(radio(s,'help','tray',role));
    go(s,'tray');
    until(s,()=>t.ready);
    assert.ok(work(s,'tray',role==='guide'?'slide':'brace'));
    if(role==='support')until(s,()=>t.progress>0);
    const held=t.progress;
    assert.ok(held>0&&held<1);
    leaveWork(s);
    for(let i=0;i<180;i++)advanceAisle(s,1/60);
    assert.equal(t.progress,held);
    assert.equal(t.done,false);
    if(role==='support')work(s,'tray','brace');
    else for(let i=0;i<4;i++)work(s,'tray','slide');
    until(s,()=>t.done);
    assert.equal(t.ready,false);
  }
});

test('same six-call shift exposes a legal par, selection and unscored practice',()=>{
  const s=createAisle('shortest');
  assert.equal(Object.keys(s.aisle.tickets).length,6);
  assert.ok(s.aisle.par>40);
  assert.equal(report(s),null);
  assert.ok(pick(s,'disk'));
  assert.equal(s.aisle.selected,'disk');
  assert.equal(createAisle().aisle.par,null);
});

test('every one-person lesson can be completed by the coworker, including removal and the correct return',()=>{
  for(const key of lessons.filter(k=>k!=='tray')){
    const s=createAisle('practice',key,false);
    assert.ok(radio(s,'take',key));
    until(s,()=>s.aisle.tickets[key].done&&!s.aisle.crew.task,75,30);
    assert.deepEqual(s.partner.carrying,[]);
  }
});

test('a second assignment does not destroy a held part or cancel a return',()=>{
  const s=createAisle('shortest');
  radio(s,'take','disk');
  until(s,()=>s.partner.carrying.includes('HDD'));
  assert.equal(radio(s,'take','cable'),false);
  assert.equal(s.aisle.crew.task.key,'disk');
  assert.ok(radio(s,'handback'));
  assert.deepEqual(s.partner.carrying,['HDD']);
  assert.equal(s.aisle.tickets.disk.stock,false);
  assert.equal(s.aisle.tickets.disk.owner,null);
  assert.ok(radio(s,'take','disk'));
  until(s,()=>s.aisle.tickets.disk.done,60);
  assert.equal(s.aisle.tickets.cable.done,false);
});

test('the return bench repeats the player’s pattern after departure; replay keeps its own earlier state',()=>{
  const s=createAisle();
  const tape=flightRecorder();
  assert.equal(work(s,'bench','listen'),false);
  go(s,'bench');
  work(s,'bench','listen');
  work(s,'bench','note:1');
  tape.remember(s,0);
  work(s,'bench','note:3');
  work(s,'bench','loop');
  tape.remember(s,1);
  assert.equal(s.aisle.patch.playing,true);
  leaveWork(s);
  const id=s.aisle.sound.id;
  for(let i=0;i<45;i++)advanceAisle(s,1/60);
  assert.ok(s.aisle.sound.id>id);
  tape.open();
  tape.seek(0);
  assert.deepEqual(tape.sample().state.aisle.patch.notes,[1]);
  go(s,'far');
  assert.ok(work(s,'far','mirror'));
  assert.deepEqual(s.aisle.patch.notes,[3,1]);
  assert.deepEqual([s.aisle.sound.x,s.aisle.sound.z],[sites.far.x,sites.far.z]);
});

test('bring the cart reaches the caller from the doorway, including an approach from the other wing',()=>{
  for(const key of [null,'fan','disk','supply']){
    const s=createAisle('shortest');
    if(key)go(s,key);
    const observer=position(s);
    assert.ok(radio(s,'cart'));
    const c=s.aisle.cart;
    let last={...c};
    until(s,()=>{
      assert.ok(distance(last,c)<.16);
      assert.ok(clearAisle(c.x,c.z,.25));
      assert.ok(clearAisle(s.partner.player/60,s.partner.lane/60));
      last={...c};
      return !s.aisle.crew.task;
    },36,30);
    assert.equal(c.owner,null);
    assert.ok(distance(c,observer)<3.15,key);
    assert.deepEqual(position(s),observer);
  }
});

test('Shortest Shift counts the coworker clearing a service slot after the order ends',()=>{
  const s=createAisle('shortest'),p=s.partner;
  assert.ok(radio(s,'check','catch'));
  until(s,()=>!s.aisle.crew.task);
  const released=position(p);
  until(s,()=>!p.hero.destination);
  assert.ok(distance(released,position(p))>.5);
  assert.ok(Math.abs(s.aisle.trails[1].metres-p.distance/60)<1e-6);
});

test('three routes on the same deal count both people, award batching, and remain finished after a detour',()=>{
  const results=[];
  for(const plan of ['listed','batch','split']){
    const s=createAisle('shortest');
    const visit=(key,...steps)=>{
      go(s,key);
      for(const step of steps)assert.ok(work(s,key,step),`${plan} ${key} ${step}: ${s.aisle.message}`);
    };
    const tray=()=>{
      until(s,()=>!s.aisle.crew.task);
      assert.ok(radio(s,'help','tray'));
      go(s,'tray');
      until(s,()=>s.aisle.tickets.tray.braced);
      for(let i=0;i<4;i++)assert.ok(work(s,'tray','slide'));
    };
    const cable=()=>visit('cable',...[2,1,0,3].flatMap(i=>['end:'+i,'socket:'+i]));
    if(plan==='listed'){
      visit('stock','get:supply');
      visit('supply','remove','install');
      visit('green','return:supply');
      visit('catch','release','seat');
      visit('stock','get:disk');
      visit('disk','remove','install');
      visit('dbd','return:disk');
      tray();
      cable();
      visit('fan','sample','filter');
    }else{
      if(plan==='split'){
        visit('stock','get:supply','get:disk');
        assert.ok(radio(s,'take','cable'));
      }else visit('stock','get:disk','get:supply');
      visit('catch','release','seat');
      if(plan==='batch')cable();
      else until(s,()=>s.aisle.tickets.cable.done&&!s.aisle.crew.task);
      visit('disk','stage','remove','install');
      visit('supply','stage','remove','install');
      visit('fan','sample','filter');
      tray();
      visit('dbd','return:disk');
      visit('green','return:supply');
    }
    const result=report(s);
    assert.ok(result.partner>5);
    assert.ok(result.player>60);
    assert.equal(result.total,result.player+result.partner);
    assert.equal(result.resolved,6);
    results.push(result);
    go(s,'bench');
    assert.deepEqual(report(s),result);
  }
  assert.ok(results[0].total>results[1].total);
  assert.ok(results[0].bonus<results[1].bonus);
  assert.ok(results[2].partner>results[1].partner);
});

test('Show me releases the working side and lets the player repeat the demonstrated step, not the whole shift',()=>{
  for(const key of ['coolant','fire','catch','thermal','power','fan','cable']){
    const s=createAisle('practice',key);
    assert.ok(radio(s,'show',key));
    until(s,()=>!s.aisle.crew.task);
    const t=s.aisle.tickets[key];
    assert.equal(t.done,false);
    assert.equal(t.owner,null);
    if(key==='cable')assert.equal(t.links,1);
    else assert.equal(t.step,1);
    go(s,key);
    assert.ok(work(s,key,'repeat'));
    assert.equal(t.step,0);
    if(key==='cable')assert.equal(t.links,0);
    assert.equal(s.aisle.errors,0);
  }
});

test('B07 uses the same logged pressure in Trace and the needle as the physical turn',()=>{
  for(const loose of [false,true]){
    const s=createAisle('practice','coolant',true,loose);
    assert.equal(incident(s).sample.target,loose?4.6:2.8);
    go(s,'coolant');
    work(s,'coolant','turn',.5);
    assert.match(consult(s,'coolant'),loose?/1\.1 bar|1\.2 bar/:/0\.7 bar/);
    work(s,'coolant','turn',.5);
    assert.ok(work(s,'coolant',loose?'clamp':'seal'));
    assert.ok(work(s,'coolant','seatSeal'));
  }
});

test('a colleague with the return can dispose of it after a split installation',()=>{
  const s=createAisle('practice','disk');
  radio(s,'fetch','disk');
  go(s,'disk');
  work(s,'disk','remove');
  until(s,()=>!s.aisle.crew.task,60);
  assert.ok(radio(s,'swap','disk'));
  assert.deepEqual(s.carrying,['HDD']);
  assert.deepEqual(s.partner.carrying,['Failed HDD']);
  assert.ok(radio(s,'return','disk'));
  work(s,'disk','install');
  assert.ok(s.aisle.tickets.disk.service);
  until(s,()=>s.aisle.tickets.disk.done);
  assert.deepEqual(s.partner.carrying,[]);
});

test('F34 can be reached with a loaded cart, parked in the approach, then left on foot',()=>{
  const s=createAisle('shortest');
  go(s,'stock');
  work(s,'stock','get:disk');
  go(s,'cart');
  assert.ok(work(s,'cart','load:0'));
  assert.ok(work(s,'cart','push'));
  assert.ok(guide(s,'far'));
  until(s,()=>!s.aisle.walk,35);
  assert.equal(s.aisle.cart.owner,null);
  assert.ok(distance(s.aisle.cart,sites.far.slot)<2.8);
  assert.deepEqual(s.aisle.cart.items,['HDD']);
  go(s,'far');
  go(s,'east');
  go(s,'home');
  assert.equal(s.aisle.cart.items[0],'HDD');
});

test('a colleague taking measurements can no longer block their own demonstration site',()=>{
  const s=createAisle('practice','fan');
  radio(s,'check','fan');
  until(s,()=>!s.aisle.crew.task);
  assert.equal(s.aisle.tickets.fan.checked,true);
  assert.equal(s.aisle.tickets.fan.step,1);
  go(s,'fan');
  assert.ok(work(s,'fan','filter'));
  assert.equal(s.aisle.tickets.fan.done,true);
});

test('the valve stays visible after a side-on contact and a deliberate turn can still look away',()=>{
  const s=createAisle();
  go(s,'coolant');
  s.hero.yaw=1.2;
  s.hero.aim=null;
  assert.ok(work(s,'coolant','turn'));
  for(let i=0;i<70;i++)advanceAisle(s,1/60);
  assert.ok(s.hero.yaw<0&&s.hero.pitch<-.4);
  s.hero.keys.add('ArrowRight');
  for(let i=0;i<30;i++)advanceAisle(s,1/60);
  s.hero.keys.clear();
  assert.ok(s.hero.yaw>0);
  face(s,'coolant');
  for(let i=0;i<40;i++)advanceAisle(s,1/60);
  assert.ok(s.hero.yaw<0);
  assert.equal(s.aisle.tickets.coolant.progress,.25);
});

test('walking straight from the door offers the B07 grip before passing it, not a distant fan',()=>{
  const s=createAisle();
  s.hero.keys.add('KeyW');
  for(let i=0;i<76;i++)advanceAisle(s,1/60);
  s.hero.keys.clear();
  for(let i=0;i<30;i++)advanceAisle(s,1/60);
  assert.equal(s.aisle.focus,'coolant');
  assert.ok(work(s,'coolant','turn'));
  until(s,()=>s.active==='coolant');
  assert.equal(s.aisle.tickets.coolant.progress,.25);
});

test('the instrument trolley holds both cases while hands take the load and returns them on interruption',()=>{
  const s=createAisle('shortest');
  go(s,'stock');
  for(const key of ['disk','supply'])work(s,'stock','get:'+key);
  radio(s,'help','tray');
  go(s,'tray');
  until(s,()=>s.aisle.tickets.tray.braced);
  assert.ok(work(s,'tray','slide'));
  assert.deepEqual(s.carrying,[]);
  assert.deepEqual(s.stowed,['HDD','PSU']);
  leaveWork(s);
  assert.deepEqual(s.carrying,['HDD','PSU']);
  assert.equal(s.stowed,null);
});

test('a distant filter assignment uses the free cart without entering the pedestrian slot',()=>{
  const s=createAisle('shortest');
  radio(s,'take','fan');
  let pushed=0;
  until(s,()=>{
    if(s.partner.hero.pushing)pushed++;
    return s.aisle.tickets.fan.done&&!s.aisle.crew.task;
  },48);
  assert.ok(pushed>90);
  assert.equal(s.aisle.cart.owner,null);
  assert.ok(distance(s.aisle.cart,sites.fan.slot)<3.2);
});

test('the coworker takes the valve key before first pressure loss and a free hand is needed to move the tray',()=>{
  const s=createAisle();
  radio(s,'take','coolant');
  until(s,()=>s.partner.phase==='work');
  assert.equal(s.aisle.tickets.coolant.progress,0);
  for(let n=0;n<20;n++)advanceAisle(s,1/60);
  assert.equal(s.aisle.tickets.coolant.progress,0);
  until(s,()=>s.aisle.tickets.coolant.done);
  const c=createAisle('practice','tray');
  radio(c,'help','tray');
  until(c,()=>c.partner.active==='tray');
  assert.equal(c.aisle.tickets.tray.ready,false);
  until(c,()=>c.aisle.tickets.tray.ready);
  assert.doesNotMatch(consult(c,'tray'),/Both grips loaded/);
});

test('manual wheels cannot park on a coworker and prevent future movement',()=>{
  const s=createAisle('shortest');
  go(s,'cart');
  work(s,'cart','push');
  s.hero.yaw=.8345;
  s.hero.keys.add('KeyW');
  for(let i=0;i<90;i++){
    advanceAisle(s,1/60);
    assert.ok(distance(s.aisle.cart,position(s.partner))>=.72);
  }
});

test('taking over a guided turn has no discontinuity at the axle or the handle',()=>{
  const s=createAisle('shortest');
  go(s,'cart');
  work(s,'cart','push');
  guide(s,'fan');
  until(s,()=>Math.abs(s.hero.cartYaw)>1);
  const before={...s.aisle.cart},from=position(s);
  interrupt(s);
  s.hero.keys.add('KeyW');
  advanceAisle(s,1/60);
  assert.ok(distance(before,s.aisle.cart)<.1);
  assert.ok(distance(from,position(s))<.1);
});

test('the delivery driver clears the handle so the person calling can use the cart',()=>{
  const s=createAisle('shortest');
  go(s,'disk');radio(s,'cart');
  until(s,()=>!s.aisle.crew.task);
  go(s,'cart');
  assert.ok(work(s,'cart','push'));
  assert.equal(s.aisle.cart.owner,'player');
});

test('taking a failed drive back cancels its return order but not a pending ticket',()=>{
  const s=createAisle('practice','disk');
  radio(s,'fetch','disk');
  go(s,'disk');work(s,'disk','remove');
  until(s,()=>!s.aisle.crew.task,60);
  radio(s,'swap','disk');
  assert.ok(radio(s,'return','disk'));
  assert.ok(radio(s,'exchange','disk'));
  work(s,'disk','install');
  advanceAisle(s,1/60);
  assert.equal(s.aisle.crew.task,null);
  assert.deepEqual(s.carrying,['Failed HDD']);
  assert.equal(s.aisle.tickets.disk.done,false);
  go(s,'dbd');
  assert.ok(work(s,'dbd','return:disk'));
});
