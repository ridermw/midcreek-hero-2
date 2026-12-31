import { createShift, incident } from './shift.mjs';
import { measure } from './instruments.mjs';
import { enableHero, heroStep, stopHero } from './hero.mjs';
import { cartHome, clearAisle, distance, entry, placeAt, route, sight, sites } from './aisle-layout.mjs';
import { actor, answer, choices, consult, hands, inReach, legacyBays, name, operate, partName,
  position, say, soundAt, station, ticketsFor, transfer } from './fieldwork.mjs';
import { crewStart, recordLeg, referenceDeal, trail } from './field-route.mjs';
import { deliverCart } from './cart-route.mjs';
export { report } from './field-route.mjs';

const wrap=r=>Math.atan2(Math.sin(r),Math.cos(r));
const other=who=>who==='player'?'partner':'player';
export const pointAt=(from,to)=>Math.atan2(to.x-from.x,from.z-to.z);
const near=(p,q,r)=>distance(position(p),q)<=r;
const floorTask=key=>Object.hasOwn(legacyBays,key);

export function createAisle(mode='explore',lesson='coolant',jo=true,loose=false) {
  const type=mode==='practice'&&floorTask(lesson)?lesson:'coolant';
  function make(ponytail,start) {
    const p=createShift(ponytail,false,()=>.12,false,[[type,legacyBays[type]]]);
    p.player=start.x*60;
    p.lane=start.z*60;
    p.phase='walk';
    p.alternate[0]=type==='coolant'&&loose;
    p.signals[0]=measure(type,p.alternate[0]);
    p.carrying=[];
    p.aisle=true;
    p.t=p.clock=0;
    enableHero(p,incident(p));
    Object.assign(p.hero,{boom:2.45,cargo:0,cartX:cartHome.x,cartZ:cartHome.z,cartYaw:0});
    return p;
  }
  const first=sites[mode==='practice'?lesson:'coolant'];
  const start=mode==='practice'?{x:first.x-1.54,z:first.slot.z+1.05*first.side}:entry;
  let second=mode==='practice'?{x:first.x+1.62,z:first.slot.z+.56*first.side}:crewStart;
  if(!clearAisle(second.x,second.z)||type==='fire')second={x:-4.2,z:2.35};
  const s=make(jo,start);
  s.partner=make(!jo,second);
  const tickets=ticketsFor(mode,lesson);
  s.partner.aisle={tickets};
  s.aisle={mode,lesson,loose,tickets,time:0,serial:0,errors:0,message:'',speaker:'',until:0,
    cart:{...cartHome,yaw:0,owner:null,items:[]},crew:{task:null,idle:0,next:4},
    selected:mode==='practice'?lesson:mode==='shortest'?Object.keys(tickets)[0]:null,
    focus:null,walk:null,help:0,pickups:[],
    trails:[trail(s),trail(s.partner)],par:mode==='shortest'?referenceDeal().metres:null};
  s.hero.yaw=pointAt(start,first);
  s.hero.pitch=-.13;
  s.hero.bodyYaw=Math.PI-s.hero.yaw;
  if(mode==='practice')say(s,`Practice · ${first.id} · ${first.label}. Ask for a demonstration or try it.`);
  return s;
}

export function pick(s,key) {
  if(!sites[key]&&key!=='cart')return false;
  s.aisle.selected=key;
  s.aisle.help=0;
  return true;
}

export function focus(s,remote=false) {
  const a=s.aisle,h=s.hero;
  if(!remote&&h.pushing)return 'cart';
  if(s.active&&inReach(s,s.active))return s.active;
  const here=position(s);
  let best=Infinity,result=null;
  for(const key of [...Object.keys(a.tickets),'cart','stock','dbd','green','bench','far']){
    const target=key==='cart'?a.cart:sites[key];
    if(remote&&(!a.tickets[key]||a.tickets[key].done))continue;
    const d=distance(here,target);
    if(d>(remote?28:1.7))continue;
    const angle=Math.abs(wrap(pointAt(here,target)-h.yaw));
    const local=key===a.focus||key===a.selected||key==='coolant'&&d<1.18;
    if(angle>(remote?.43:local?2.13:1.48)&&!(key===a.selected&&d<1.2))continue;
    if(remote?!sight(here,target):!inReach(s,key))continue;
    const score=angle+.24*d-(a.focus===key?.13:0)-(a.selected===key?.23:0);
    if(score<best){best=score;result=key}
  }
  return result;
}

export function face(s,key) {
  const target=key==='cart'?s.aisle.cart:sites[key];
  if(!target)return;
  const p=position(s);
  s.hero.aim=pointAt(p,target);
  s.hero.aimPitch=-Math.atan2(key==='coolant'?.76:.37,Math.max(1,distance(p,target)));
}

export function leaveWork(s,who='player') {
  const a=s.aisle,p=actor(s,who),t=a.tickets[p.active];
  if(t?.key==='tray'){
    t.braced=false;
    if(who==='partner')t.ready=false;
  }
  if(t?.key==='cable')t.end=-1;
  if(t?.owner===who)t.owner=null;
  if(p.stowed){
    p.carrying=p.stowed;
    p.stowed=null;
  }
  p.active=null;
  p.contactGrip=p.releaseAt=null;
  p.hero.free=true;
  p.phase='walk';
  p.handsOn=false;
  p.ratchet=null;
}

function driveCart(s,who,action) {
  const c=s.aisle.cart,p=actor(s,who),h=p.hero;
  if(action==='park'&&c.owner===who){
    c.owner=null;
    h.pushing=false;
    stopHero(p);
    say(s,`Cart parked · ${placeAt(c.x,c.z)} · ${c.items.length}/4`);
    return true;
  }
  if(c.owner||action!=='push'||!inReach(s,'cart',who))return false;
  if(!near(p,station(s,'cart'),.09)){
    if(who==='player'&&guide(s,'cart'))s.aisle.walk.take=true;
    return false;
  }
  stopHero(p);
  c.owner=who;
  h.pushing=true;
  h.bodyYaw=c.yaw;
  h.steerYaw=c.yaw;
  if(who==='player')say(s,'Cart in hand · Space brakes anywhere.');
  return true;
}

function updateGrip(p,t,who,weight=1) {
  const site=sites[t.key];
  if(t.key==='tray'){
    const guide=(t.role==='guide')===(who==='player');
    const x=site.x+(guide?-.43:.43),z=site.z-.31-.38*t.progress;
    p.contactGrip={left:[x-.12,1.08,z],right:[x+.12,1.08,z],weight};
  }else if(site.side){
    const wire=t.key==='cable',held=wire&&t.end>=0;
    const z=site.z+(held?.417:.226)*site.side,y=wire?1.39-(Math.max(0,t.end)*.137):1.15;
    p.contactGrip={right:[site.x+(wire?(held?-.035:.19):.05),y,z],
      left:[site.x-.22,1.16,z],weight};
  }
}

function reachFor(s,p,key) {
  const site=sites[key];
  if(!site)return;
  const y=key==='coolant'?.51:key==='thermal'||key==='fan'?1.42:1.16;
  const x=site.x+(site.side?0:key==='stock'?-.18:.18);
  p.contactGrip={right:[x,y,site.z+site.side*.234],weight:1};
  p.releaseAt=s.aisle.time+.34;
}

function pose(p,t){
  p.phase='work';
  p.hero.free=false;
  p.handsOn=true;
  p.step=t.step;
  const turning=t.key==='coolant'&&!t.step;
  const throwAngle=t.progress*4%1;
  p.progress=turning?.16+t.progress*.64:.18+t.progress*.64;
  p.ratchet=turning?{travel:p.progress,closed:t.progress,
    angle:-.58+1.16*throwAngle,effort:Math.sin(Math.PI*throwAngle)}:null;
}

function touch(s,who,key,action,amount) {
  const p=actor(s,who),a=s.aisle,t=a.tickets[key];
  if(key==='cart'&&['park','push'].includes(action))return driveCart(s,who,action);
  if(!inReach(s,key,who))return false;
  if(t&&t.owner&&t.owner!==who&&key!=='tray')return operate(s,who,key,action,amount);
  const ok=operate(s,who,key,action,amount);
  if(!ok)return false;
  if(!t||t.part) {
    if(p.active)leaveWork(s,who);
    reachFor(s,p,key);
    return true;
  }
  if(t.done) {
    leaveWork(s,who);
    if(key==='tray')leaveWork(s,other(who));
    else reachFor(s,p,key);
    return true;
  }
  if(key==='tray'&&p.carrying.length){
    p.stowed=p.carrying;
    p.carrying=[];
  }
  if(!p.active&&who==='player'&&floorTask(key))face(s,key);
  p.active=key;
  if(key!=='tray')t.owner=who;
  if(floorTask(key)){
    pose(p,t);
    if(t.step&&!t.fitting)p.phase='repair';
  }else updateGrip(p,t,who);
  return true;
}

export function work(s,key,action,amount) {
  const a=s.aisle;
  if(!key||!inReach(s,key))return false;
  if(s.active&&s.active!==key)leaveWork(s);
  if(!action)action=choices(s,key)[0]?.[0];
  if(action==='help')return radio(s,'help','tray');
  if(s.hero.pushing&&key!=='cart')return false;
  if(key==='bench'||key==='far')return playBench(s,key,action);
  if(action==='repeat'&&a.mode==='practice'){
    const t=a.tickets[key];
    if(!t?.demo||t.done||t.owner==='partner')return false;
    leaveWork(s);
    Object.assign(t,t.demo,{demo:null});
    say(s,`Your turn · ${consult(s,key)}`);
    return true;
  }
  if(a.tickets[key]?.owner==='partner'&&key!=='tray')return touch(s,'player',key,action,amount);
  if(a.tickets[key]&&!a.tickets[key].done&&!near(s,station(s,key),key==='tray'?.15:.26)){
    if(!guide(s,key))return false;
    a.walk.then={key,action,amount};
    return true;
  }
  const done=touch(s,'player',key,action,amount);
  if(done){
    a.walk=null;
    s.hero.destination=null;
    a.help=0;
  }
  return done;
}

function pathFor(s,who,to) {
  const p=actor(s,who),c=s.aisle.cart,extra=p.hero.pushing?.25:0;
  const colleague=actor(s,other(who));
  // During a handback the operator has already started clearing the slot.
  // Plan for the vacated approach; physical collision still applies in transit.
  const movingOff=colleague.hero.destination&&near(colleague,to,.71);
  const avoid=[{...(movingOff?colleague.hero.destination:position(colleague)),r:.71}];
  if(c.owner!==who)avoid.push({...c,r:.74});
  if(s.aisle.tickets.fire&&!s.aisle.tickets.fire.done)avoid.push({x:-1.2,z:.11,r:2.16+extra});
  return route(position(p),to,extra,avoid);
}

function send(s,who,to,turn=true) {
  const h=actor(s,who).hero;
  const path=pathFor(s,who,to);
  if(!path)return false;
  h.aim=null;
  h.destination={...to,bends:path.slice(0,-1).reverse(),best:Infinity,stalled:0,turn};
  return true;
}

export function guide(s,key) {
  const a=s.aisle,h=s.hero;
  if(typeof key==='string'&&!pick(s,key))return false;
  const to=typeof key==='string'?station(s,key):key;
  if(!to)return false;
  leaveWork(s);
  if(h.pushing) {
    if(key==='cart')return false;
    a.walk={key,to,cart:true};
    return true;
  }
  if(!send(s,'player',to)){
    say(s,'Approach blocked · Check the parked cart or ask your partner to move.');
    return false;
  }
  a.walk={key:typeof key==='string'?key:null,to,attempts:0};
  h.keys.clear();
  return true;
}

export function interrupt(s) {
  s.aisle.walk=null;
  s.hero.destination=null;
  if(s.active)leaveWork(s);
}

function followOrder(s) {
  const a=s.aisle,w=a.walk;
  if(!w||s.hero.destination)return;
  if(!near(s,w.to,.1)){
    if(w.attempts++<2&&send(s,'player',w.to))return;
    say(s,'Route blocked · Move the cart or approach on foot.');
    a.walk=null;
    return;
  }
  a.walk=null;
  if(w.key)face(s,w.key);
  if(w.take)driveCart(s,'player','push');
  if(w.then)work(s,w.then.key,w.then.action,w.then.amount);
}

function tell(s,message) {
  const p=s.partner,here=position(p);
  say(s,message,`${name(p)}${near(s,here,3)&&sight(position(s),here)?'':' · Radio'}`);
  soundAt(s,'radio',here);
}

function release(s) {
  const a=s.aisle,p=s.partner;
  leaveWork(s,'partner');
  stopHero(p);
  if(p.hero.pushing){
    driveCart(s,'partner','park');
    const handle=station(s,'cart');
    for(const offset of [Math.PI/2,-Math.PI/2,Math.PI]){
      const angle=a.cart.yaw+offset;
      if(send(s,'partner',{x:handle.x+1.15*Math.sin(angle),z:handle.z+1.15*Math.cos(angle)}))break;
    }
  }
  for(const t of Object.values(a.tickets))if(t.owner==='partner')t.owner=null;
  a.crew.task=null;
  a.crew.next=a.time+10;
}

function clearSlot(s,key) {
  const site=sites[key],p=s.partner;
  if(!site||!near(p,site.slot,1.15))return;
  const loc=position(p);
  for(const dx of [1.3,-1.3,0]){
    const z=loc.z+(site.side||1)*(dx?.7:1.29);
    if(send(s,'partner',{x:loc.x+dx,z}))return;
  }
}

export function radio(s,order,key=s.aisle.selected??focus(s,true),role='guide') {
  const a=s.aisle,p=s.partner,c=a.crew,task=c.task;
  const target=sites[key],ticket=a.tickets[key];
  if(order==='status'){
    const loc=placeAt(p.player/60,p.lane/60);
    const load=p.carrying.length?` · carrying ${p.carrying.join(' + ')}`:'';
    tell(s,`${loc} · ${task?`${task.phase} ${sites[task.key]?.id??'cart'}`:'checking the return bench at R1'}${load}.`);
    return true;
  }
  if(order==='exchange'||order==='swap'||order==='give'){
    if(s.active==='tray'||p.active==='tray'){tell(s,'Set the tray down first.');return false}
    const give=order==='give';
    const sender=give?s:p,recipient=give?p:s;
    const part=sender.carrying[0];
    if(!part)return false;
    const swap=order==='swap'||recipient.carrying.length>=hands;
    if(!transfer(s,give?'player':'partner',part,swap?recipient.carrying[0]:null)){
      tell(s,'Come within reach to swap parts.');
      return false;
    }
    if(task?.order==='return'&&!p.carrying.includes(partName(task.key,true))||
        task?.order==='fetch'&&!p.carrying.includes(partName(task.key))){
      release(s);
      tell(s,'You have the part. Standing down.');
    }
    const from=position(sender),to=position(recipient);
    const grip=[(from.x+to.x)/2,1.16,(from.z+to.z)/2];
    for(const body of [p,s]){
      body.contactGrip={right:grip,weight:1};
      body.releaseAt=a.time+.46;
    }
    return true;
  }
  if(order==='handback'||order==='cancel'){
    const last=task?.key;
    release(s);
    if(last==='tray')leaveWork(s);
    if(p.carrying.length)tell(s,`I have ${p.carrying.join(' + ')}. Come close to exchange, or leave it with me.`);
    else tell(s,order==='handback'?'All yours. I left it where it was.':'Standing down.');
    clearSlot(s,last);
    return true;
  }
  if(task){
    tell(s,`Still on ${sites[task.key]?.id??'the cart'}. Cancel or take it back first.`);
    return false;
  }
  if(order==='return'){
    const failed=Object.keys(a.tickets).find(k=>a.tickets[k].part&&p.carrying.includes(partName(k,true)));
    if(!failed){tell(s,'Pass me a failed part first.');return false}
    stopHero(p);
    c.task={order,key:failed,phase:'returning',timer:0,blocked:0};
    tell(s,`Taking the ${partName(failed)} to ${failed==='disk'?'DBD':'green recycling'}.`);
    return true;
  }
  if(!['with','cart'].includes(order)&&(!ticket||ticket.done))return false;
  if(order==='fetch'&&!ticket?.part)return false;
  if(key==='tray'&&order!=='check'&&order!=='with'&&order!=='cart'){
    order='help';
    ticket.role=role;
  }
  if(order==='help'&&key!=='tray')order='take';
  if(order==='cart'&&a.cart.owner)return false;
  if(s.active===key)leaveWork(s);
  if(order==='show'&&a.mode==='practice'&&!ticket.part)
    ticket.demo={step:ticket.step,progress:ticket.progress,links:ticket.links,end:-1,fitting:ticket.fitting};
  if(ticket&&!['with','cart','check','fetch'].includes(order))ticket.owner='partner';
  stopHero(p);
  c.task={order,key:order==='cart'?'cart':key,phase:'planning',timer:0,blocked:0};
  if(order==='take'&&key==='fan'&&!a.cart.owner&&near(p,a.cart,6)&&!near(p,target,10)){
    c.task.delivery=true;
    c.task.to=station(s,key,'partner');
  }
  tell(s,order==='with'?'On your shoulder.':order==='cart'?'Collecting the cart.':
    `${target.id} · ${order==='check'?'Checking the reading.':order==='help'?'Meet you at the tray.':
      order==='show'?'Watch this step.':order==='fetch'?'Bringing the spare.':
      c.task.delivery?'Taking the filter cart.':'I have it.'}`);
  return true;
}

function approachCrew(s,task,to,phase,dt,tolerance=.095) {
  const p=s.partner,h=p.hero;
  if(task.destination!==task.key||!task.inspected)task.phase=phase;
  if(near(p,to,tolerance)){
    if(h.destination)stopHero(p);
    task.blocked=0;
    return true;
  }
  if(h.destination&&distance(h.destination,to)>.38)h.destination=null;
  if(!h.destination) {
    if(task.retryAt>s.aisle.time)return false;
    if(!send(s,'partner',to)){
      task.retryAt=s.aisle.time+.55;
      if(!task.blocked++)tell(s,`${placeAt(p.player/60,p.lane/60)} · I need a clear approach.`);
      return false;
    }
    task.blocked=0;
  }
  return false;
}

function nearby(s,r) {
  const h=s.hero,here=position(s);
  for(const angle of [Math.PI,Math.PI/2,-Math.PI/2,0]) {
    const pos={x:here.x+r*Math.sin(h.yaw+angle),z:here.z-r*Math.cos(h.yaw+angle)};
    if(pathFor(s,'partner',pos))return pos;
  }
  return here;
}

function orient(p,to,dt) {
  const h=p.hero;
  h.yaw+=wrap(pointAt(position(p),to)-h.yaw)*(1-Math.exp(-dt*10));
}

function company(s,task,dt) {
  const a=s.aisle,p=s.partner;
  if(task.order==='cart'&&!p.hero.pushing){
    if(!approachCrew(s,task,station(s,'cart'),'collecting',dt,.03))return;
    if(!driveCart(s,'partner','push'))return;
  }
  if(p.hero.pushing){
    task.phase='bringing the cart';
    const result=deliverCart(s,task,dt);
    syncCart(p,a.cart);
    if(result==='park'){release(s);tell(s,`Parked at ${placeAt(a.cart.x,a.cart.z)}.`)}
    if(result==='blocked'&&!task.blocked++)tell(s,'I need turning room. Meet me on the spine or take the handle.');
    return;
  }
  if(near(p,position(s),1.68)&&sight(position(p),position(s))){
    if(task.order==='fetch'){release(s);tell(s,'Here with the spare. Ready to exchange.')}
    else {stopHero(p);orient(p,position(s),dt)}
    return;
  }
  if(!task.to||!near(s,task.from,.8)){
    task.from=position(s);
    task.to=nearby(s,1.13);
  }
  approachCrew(s,task,task.to,'following',dt);
}

function partPlan(s,t,task) {
  const p=s.partner,bag=p.carrying,c=s.aisle.cart,key=t.key;
  const failed=partName(key,true);
  if(bag.includes(failed)&&(t.service||!t.staged&&!bag.includes(t.part)))
    return [key==='disk'?'dbd':'green','return:'+key];
  if(t.service) {
    if(c.items.includes(failed))return ['cart','unload:'+c.items.indexOf(failed)];
    return [null,'Waiting for the failed part.'];
  }
  if(!bag.includes(t.part)&&!t.staged) {
    if(bag.length>=hands)return [null,'Both hands full. Meet me to swap.'];
    if(c.items.includes(t.part))return ['cart','unload:'+c.items.indexOf(t.part)];
    if(t.stock)return ['stock','get:'+key];
    return [null,`Bring me the ${t.part} or hand it back.`];
  }
  if(task.order==='fetch')return ['meet'];
  return [key,!t.removed?(bag.length===hands?'stage':'remove'):'install'];
}

function readyTray(s,t,task,dt) {
  const p=s.partner;
  if(!approachCrew(s,task,station(s,'tray','partner'),'supporting',dt))return;
  orient(p,sites.tray,dt);
  if(p.active!=='tray'){
    p.active='tray';
    if(p.carrying.length){p.stowed=p.carrying;p.carrying=[]}
  }
  task.timer+=dt;
  updateGrip(p,t,'partner',Math.min(1,task.timer/.32));
  if(!t.ready){
    if(task.timer<.42)return;
    t.ready=true;
    tell(s,t.role==='guide'?'I have this side. Guide the tray.':'Brace your side and I can pull.');
  }
  if(!inReach(s,'tray')){t.braced=false;return}
  if(t.role==='guide'){
    if(!t.braced)operate(s,'partner','tray','brace');
  }else if(t.braced){
    touch(s,'partner','tray','slide',dt*.52);
  }
  if(s.active==='tray')updateGrip(s,t,'player');
}

function idle(s,dt) {
  const a=s.aisle,p=s.partner,h=p.hero;
  if(h.destination)return;
  if(s.active&&near(p,position(s),2.25)&&a.mode!=='shortest'&&a.crew.madeRoom!==s.active){
    const site=sites[s.active];
    if(site?.side){
      for(const dx of [2.32,-2.32])if(send(s,'partner',{x:site.x+dx,z:site.slot.z+.62*site.side})){
        a.crew.madeRoom=s.active;
        return;
      }
    }
  }
  if(near(p,position(s),2.4))orient(p,position(s),dt);
  if(a.mode!=='explore'||a.time<a.crew.next||p.carrying.length)return;
  const to=[sites.stock.slot,sites.bench.slot,{x:-12,z:1.8},crewStart][a.crew.idle++%4];
  a.crew.next=a.time+14;
  send(s,'partner',to);
}

function partnerStep(s,dt) {
  const a=s.aisle,p=s.partner,task=a.crew.task;
  if(!task)return idle(s,dt);
  const {key,order}=task,t=a.tickets[key],site=sites[key];
  if(order==='with'||order==='cart')return company(s,task,dt);
  if(t.done){
    if(task.phase!=='verifying'){task.phase='verifying';task.timer=0}
    if((task.timer+=dt)<.48)return;
    release(s);
    tell(s,`${site.id} verified · ${consult(s,key)}${key==='coolant'&&a.tickets.tray&&!a.tickets.tray.done?' Give me a hand with G08?':''}`);
    return;
  }
  if(order==='help')return readyTray(s,t,task,dt);
  if(task.delivery){
    if(!p.hero.pushing){
      if(a.cart.owner){task.delivery=false;return}
      if(!approachCrew(s,task,station(s,'cart'),'collecting the cart',dt,.03))return;
      if(!driveCart(s,'partner','push'))return;
    }
    task.phase='delivering the filter to';
    const result=deliverCart(s,task,dt);
    syncCart(p,a.cart);
    if(!result)return;
    driveCart(s,'partner','park');
    task.delivery=false;
    task.retryAt=0;
    tell(s,result==='park'?'Parked by C08. Checking the filter.':'Route too tight. I’ll carry the filter.');
    return;
  }
  if(order==='return'){
    const bin=key==='disk'?'dbd':'green';
    if(!approachCrew(s,task,sites[bin].slot,'returning',dt))return;
    if(touch(s,'partner',bin,'return:'+key)){
      release(s);
      clearSlot(s,bin);
      tell(s,`${site.id} · ${consult(s,key)}`);
    }
    return;
  }
  let dest=key,action=answer(s,key);
  if(t.part&&order!=='check') {
    [dest,action]=partPlan(s,t,task);
    if(!dest){
      if(task.phase!=='waiting')tell(s,action);
      task.phase='waiting';
      return;
    }
    if(dest==='meet')return company(s,task,dt);
    if(order==='show'&&dest===key&&!t.removed&&!t.staged)action='stage';
  }
  const remote=key==='fan'&&order==='check';
  const to=remote?{x:site.x,z:site.z-2.05}:station(s,dest,'partner');
  if(!approachCrew(s,task,to,dest==='stock'?'collecting':dest!==key?'returning':'approaching',dt))return;
  orient(p,remote?{x:site.x,z:site.z-1.17}:sites[dest]??a.cart,dt);
  if(task.destination!==dest){task.destination=dest;task.timer=0;task.inspected=false}
  task.timer+=dt;
  if(!task.inspected){
    task.phase='reading';
    if(task.timer<.55)return;
    task.inspected=true;
    task.timer=0;
    if(dest===key)t.checked=true;
    if(order==='check'){
      if(remote)t.step=1;
      release(s);
      clearSlot(s,key);
      tell(s,`${site.id} · ${consult(s,key)}`);
      return;
    }
  }
  task.phase='working';
  if(dest===key){
    p.active=key;
    if(floorTask(key)){
      if(key!=='coolant')t.progress=Math.min(1,task.timer/1.47);
      pose(p,t);
    }else updateGrip(p,t,'partner',Math.min(1,task.timer*4));
  }
  // Take the knee and close the glove before applying any torque. Once
  // loaded, the same shaft position advances regardless of render rate.
  const turn=action==='turn',fitting=action==='seatSeal';
  const delay=turn?.89:fitting?.17:key==='coolant'?.41:floorTask(key)?1.47:key==='cable'?.48:.63;
  if(task.timer<delay)return;
  const step=t.step;
  if(!touch(s,'partner',dest,action,turn?dt*.48:fitting?dt*.74:undefined)){
    task.timer=0;
    return;
  }
  if(turn&&step===t.step||fitting&&!t.done)return;
  task.timer=0;
  if(!t.done&&t.step!==step)t.progress=0;
  if(order==='show'&&dest===key&&!t.done&&(key!=='cable'||t.end<0)){
    release(s);
    clearSlot(s,key);
    tell(s,`${site.id} · ${consult(s,key)} Your turn.`);
  }
}

function syncCart(p,c) {
  const h=p.hero;
  if(h.pushing){
    c.x=h.cartX;c.z=h.cartZ;c.yaw=h.cartYaw;
  }else {
    h.cartX=c.x;h.cartZ=c.z;h.cartYaw=c.yaw;
  }
  h.cargo=c.items.length;
}

export function advanceAisle(s,dt) {
  const a=s.aisle,p=s.partner;
  a.time+=dt;
  for(const body of [s,p])if(body.releaseAt&&(a.time>=body.releaseAt||body.speed>.12)){
    body.contactGrip=body.releaseAt=null;
  }
  const patch=a.patch;
  if(patch?.playing&&a.time>=patch.next){
    strike(s,patch.notes[patch.beat++%patch.notes.length]);
    patch.next+=60/96/2;
  }
  p.clock=p.t=a.time;
  p.reduced=s.reduced;
  const job=incident(s);
  if(a.tickets.fire?.done)job.type='clear';
  const start=s.distance,second=p.distance;
  if(a.walk?.cart) {
    const result=deliverCart(s,a.walk,dt,true);
    syncCart(s,a.cart);
    if(result==='park'){
      a.walk=null;
      driveCart(s,'player','park');
    }else if(result==='blocked'){
      a.walk=null;
      stopHero(s);
      say(s,'No room for both axles. Steer onto a wide aisle, or park with Space.');
    }
  }else {
    heroStep(s,job,dt);
    syncCart(s,a.cart);
    followOrder(s);
  }
  syncCart(p,a.cart);
  partnerStep(s,dt);
  if(!p.hero.pushing)heroStep(p,job,dt,s);
  syncCart(p,a.cart);
  syncCart(s,a.cart);
  if(a.finished==null) {
    recordLeg(a.trails[0],s,(s.distance-start)/60);
    if(a.crew.task)recordLeg(a.trails[1],p,(p.distance-second)/60);
  }
  a.focus=focus(s);
  if(s.active&&!inReach(s,s.active))leaveWork(s);
  const t=a.tickets[s.jobs[0][0]];
  if(t){
    s.step=t.step;
    s.pressure=t.done||t.step?0:1-t.progress;
    if(t.done&&s.restoredAt==null)s.restoredAt=a.time;
  }
}

// The bench's four physical contacts also sequence the overhead test lamps.
function strike(s,note) {
  const a=s.aisle;
  a.patch.note=note;
  a.patch.struck=a.time;
  soundAt(s,['return','pickup','remove','install'][note],sites[a.patch.source]);
}

function playBench(s,key,action) {
  const a=s.aisle;
  a.patch??={notes:[],playing:false,beat:0,source:key};
  const p=a.patch;
  p.source=key;
  if(action==='loop'&&p.notes.length){
    p.playing=!p.playing;
    p.next=a.time;p.beat=0;
    say(s,p.playing?'The bank is answering. Look up.':'Loop parked.');
  }else if(action==='mirror'&&p.notes.length){
    p.notes.reverse();
    p.beat=1;
    p.next=a.time+60/96/2;
    p.playing=true;
    strike(s,p.notes[0]);
    say(s,`${sites[key].id} · Returning the pattern in reverse.`);
  }else if(action==='erase'){
    p.playing=false;p.notes=[];p.beat=0;
  }else if(/^note:[0-3]$/.test(action)){
    const n=Number(action.at(-1));
    if(p.notes.length>=16)p.notes.shift();
    p.notes.push(n);
    strike(s,n);
  }else say(s,`${sites[key].id} · Tap 1–4 to build a loop, then look up.`);
  return true;
}
