import { distance, sight, sites } from './aisle-layout.mjs';
import { measuredFlow } from './instruments.mjs';

export const dispatch=['supply','catch','disk','tray','cable','fan'];
export const lessons=['coolant','thermal','power','fire','catch','cable','disk','supply','fan','tray'];
export const legacyBays={coolant:0,thermal:-3,power:1,fire:-2};
export const symbols=['1  +','2  /','3  =','4  X'];
export const sockets=[2,0,3,1];
export const hands=2,cartCapacity=4;
export const position=p=>({x:p.player/60,z:p.lane/60});
export const partName=(key,failed=false)=>(failed?'Failed ':'')+(key==='disk'?'HDD':'PSU');
export const name=p=>p.ponytail?'Jo':'Max';
export const actor=(s,who)=>who==='partner'?s.partner:s;
const bin=key=>key==='disk'?'dbd':'green';
const faults={
  coolant:['2.8 bar · 14 L/min','Flow stopped · Play 0.2 mm / limit 0.5 mm.','0 L/min · New seal seated.'],
  thermal:['32 Pa / 100 Pa · Inlet obstructed','Inlet clear · Rotor 0 RPM','Air restored · Rotor 1,800 RPM.'],
  power:['A 0 V · B 480 V · Bus 0 V','Bus 480 V · Link down','Link 1 Gb/s · Feed B online.'],
  fire:['B05 alarm · Use the remote EXIT panel','Zone clear · Bus 0 V','B05 clear · Remote interlock confirmed.'],
  catch:['Listen for the loose housing.','Catch quiet · Module still proud.','Module flush · No rattle.'],
  fan:['Rotor surging · Check the return side.','Filter drop 169 Pa / limit 100 Pa','Drop 34 Pa · Fan steady.'],
  tray:['Two grips · Recruit a second pair of hands.','Both ends supported.','Tray seated on the trolley.'],
};
const operations={
  coolant:[[['turn','Turn valve']],[['seal','Fit seal'],['clamp','Tighten clamp']]],
  thermal:[[['clear','Clear inlet'],['filter','Replace filter']],[['spin','Spin up fan']]],
  power:[[['backup','Use feed B'],['reset','Reset feed A']],[['boot','Boot switch']]],
  fire:[[['isolate','Isolate remotely']],[['suppress','Suppress remotely']]],
  catch:[[['release','Catch module']],[['seat','Seat module']]],
  fan:[[['sample','Check filter']],[['filter','Slide filter'],['vent','Clear inlet']]],
};

export function ticketsFor(mode,lesson) {
  const order=mode==='shortest'?dispatch:mode==='practice'?[lesson]:['coolant',...dispatch];
  return Object.fromEntries(order.map(key=>[key,{
    key,step:0,progress:0,checked:false,done:false,owner:null,errors:0,
    ...(key==='cable'?{links:0,end:-1}:{}),
    ...(key==='tray'?{role:'guide',ready:false,braced:false}:{}),
    ...(['disk','supply'].includes(key)?{
      part:partName(key),stock:true,removed:false,disposed:false,staged:false,installed:false,service:false,
    }:{}),
  }]));
}

export function station(s,key,who='player') {
  const a=s.aisle;
  if(key==='cart'){
    const {x,z,yaw}=a.cart;
    return {x:x-.87*Math.sin(yaw),z:z-.87*Math.cos(yaw)};
  }
  const p=sites[key].slot;
  if(key==='tray'){
    const guide=(a.tickets.tray.role==='guide')===(who==='player');
    return {x:guide?p.x:2*sites.tray.x-p.x,z:p.z};
  }
  return p;
}

export function inReach(s,key,who='player') {
  const p=position(actor(s,who)),target=key==='cart'?s.aisle.cart:sites[key];
  if(!target||!sight(p,target))return false;
  const at=station(s,key,who);
  if(key==='cart')return distance(p,target)<1.62;
  const approach=key==='tray'?.48:key==='coolant'?1.49:.88;
  return distance(p,at)<approach&&distance(p,target)<1.68;
}

export function consult(s,key) {
  const t=s.aisle.tickets[key];
  if(!t)return sites[key]?.label??'';
  if(t.part) {
    if(t.done)return `${t.part} online · Return accepted.`;
    if(t.service){
      const holder=s.partner.carrying.includes(partName(key,true))?name(s.partner)+' has':s.aisle.cart.items.includes(partName(key,true))?'Cart holds':'Return';
      return `Service restored · ${holder} failed ${t.part} → ${sites[bin(key)].id}.`;
    }
    if(!t.removed)return `Red · Remove failed ${t.part}.`;
    return t.staged?`${t.part} staged · Seat the spare.`:`Slot empty · Needs ${t.part} from Storage.`;
  }
  if(key==='cable'){
    const count=symbols.filter((_,i)=>t.links&(1<<i)).length;
    return `${count}/4 links live · ${t.done?'Service restored.':t.end<0?'Pick a lead.':'Match '+symbols[t.end]+'.'}`;
  }
  if(key==='coolant'&&!t.step){
    const bar=s.signals[0][0].target*(1-t.progress)**2;
    return `${bar.toFixed(1)} bar · ${measuredFlow(bar)} L/min`;
  }
  if(key==='coolant'&&t.fitting&&!t.done)return `${t.fitting==='seal'?'Seal':'Clamp'} on the key · Press down to seat.`;
  if(key==='coolant'&&s.alternate[0]&&t.step)
    return t.done?'0 L/min · Clamp secure.':'Flow stopped · Play 2.4 mm / limit 0.5 mm.';
  if(key==='tray'&&!t.done)return t.ready?(t.braced&&s.active==='tray'?'Both grips loaded.':'Partner ready · Take your end.'):'Two grips · Call for a hand.';
  return faults[key]?.[t.done?2:t.step]??'';
}

export function choices(s,key,who='player') {
  const a=s.aisle,t=a.tickets[key],p=actor(s,who),carried=p.carrying;
  if(key==='stock') {
    const out=[];
    for(const k of ['disk','supply']){
      const item=a.tickets[k];
      if(item?.stock)out.push(['get:'+k,'Take '+item.part]);
      if(item&&carried.includes(item.part))out.push(['put:'+k,'Restock '+item.part]);
    }
    return out;
  }
  if(key==='dbd'||key==='green')return ['disk','supply'].filter(k=>carried.includes(partName(k,true)))
    .map(k=>['return:'+k,'Return '+partName(k)]);
  if(key==='cart'){
    const out=[a.cart.owner===who?['park','Park cart']:['push','Take cart']];
    carried.forEach((part,i)=>out.push(['load:'+i,'Load '+part]));
    a.cart.items.forEach((part,i)=>out.push(['unload:'+i,'Take '+part]));
    return out;
  }
  if(!t||t.done)return [];
  if(key==='coolant'&&t.fitting)return [['seatSeal',t.fitting==='seal'?'Seat sleeve':'Seat clamp']];
  if(t.part){
    if(t.service)return [];
    const out=[];
    if(!t.removed)out.push(['remove','Pull '+t.part]);
    else if(t.staged||carried.includes(t.part))out.push(['install','Seat '+t.part]);
    if(!t.staged&&carried.includes(t.part)&&!t.removed)out.unshift(['stage','Stage spare']);
    return out;
  }
  if(key==='cable'){
    const ends=t.end<0?symbols.map((_,i)=>i):sockets;
    const out=ends.filter(i=>!(t.links&1<<i)).map(i=>[(t.end<0?'end:':'socket:')+i,symbols[i]]);
    if(t.end>=0)out.push(['drop','Put down']);
    return out;
  }
  if(key==='tray'){
    if(!t.ready&&who==='player')return [['help','Need a hand']];
    const guide=(t.role==='guide')===(who==='player');
    return guide?[['slide','Guide tray']]:[['brace',t.braced?'Supporting':'Support end']];
  }
  return operations[key][t.step];
}

export function answer(s,key) {
  const t=s.aisle.tickets[key];
  if(t.fitting)return 'seatSeal';
  if(key==='coolant'&&t.step&&s.alternate[0])return 'clamp';
  if(key==='cable'&&t.end>=0)return 'socket:'+t.end;
  return choices(s,key,'partner')[0]?.[0];
}

export function say(s,message,source='') {
  const a=s.aisle;
  a.message=message;
  a.speaker=source;
  a.serial++;
  a.until=a.time+5.5;
}

export function soundAt(s,kind,target) {
  const a=s.aisle;
  a.sound={id:(a.sound?.id??0)+1,kind,x:target.x,z:target.z};
}

function reject(s,t,text,mistake=false) {
  if(mistake){
    s.aisle.errors++;
    if(t)t.errors++;
  }
  say(s,text);
  return false;
}

export function transfer(s,from,part,swap) {
  if(distance(position(s),position(s.partner))>1.95||!sight(position(s),position(s.partner)))return false;
  const give=actor(s,from).carrying,take=actor(s,from==='player'?'partner':'player').carrying;
  if(!give.includes(part)||swap&&!take.includes(swap)||!swap&&take.length>=hands)return false;
  give.splice(give.indexOf(part),1);
  if(swap){
    take.splice(take.indexOf(swap),1);
    give.push(swap);
  }
  take.push(part);
  soundAt(s,'pickup',position(s));
  say(s,`${part} passed to ${name(actor(s,from==='player'?'partner':'player'))}.`);
  return true;
}

function logistics(s,who,key,action) {
  const a=s.aisle,p=actor(s,who),bag=p.carrying;
  const [verb,item]=action.split(':');
  const t=a.tickets[item];
  if(key==='cart'){
    if(a.cart.owner&&a.cart.owner!==who)return reject(s,null,'The cart is moving.');
    const load=verb==='load',to=load?a.cart.items:bag,from=load?bag:a.cart.items;
    if(!['load','unload'].includes(verb)||!from[item])return false;
    if(to.length>=(load?cartCapacity:hands))return reject(s,null,load?'Cart full.':'Both hands full.');
    const part=from.splice(+item,1)[0];
    to.push(part);
    say(s,`${part} ${load?'on cart':'in hand'} · Cart ${a.cart.items.length}/${cartCapacity}`);
    soundAt(s,load?'return':'pickup',a.cart);
    return true;
  }
  if(!t?.part||t.done)return false;
  const failed=partName(item,true);
  if(key==='stock'&&verb==='get'&&t.stock){
    if(bag.length>=hands)return reject(s,t,'Both hands full. Load the cart or free a slot.');
    t.stock=false;
    bag.push(t.part);
    a.pickups.push({item,who,metres:p.distance/60,free:hands-bag.length});
    soundAt(s,'pickup',sites.stock);
    say(s,`${t.part} in hand · ${bag.length}/${hands} slots.`);
  } else if(key==='stock'&&verb==='put'&&bag.includes(t.part)){
    t.stock=true;
    bag.splice(bag.indexOf(t.part),1);
    soundAt(s,'return',sites.stock);
    say(s,`${t.part} back on the shelf.`);
  } else if(verb==='return'&&bag.includes(failed)&&['dbd','green'].includes(key)){
    if(key!==bin(item))return reject(s,t,`${failed} kept. Use ${sites[bin(item)].id} in Storage.`,true);
    bag.splice(bag.indexOf(failed),1);
    t.disposed=true;
    soundAt(s,'recycle',sites[key]);
    if(t.service)resolve(s,t,who);
    else say(s,`Return accepted · ${sites[item].id} still needs ${t.part}.`);
  } else return false;
  return true;
}

function resolve(s,t,who) {
  const a=s.aisle;
  t.done=true;
  t.progress=1;
  t.finished=a.time;
  t.by=who;
  t.owner=null;
  if(t.key==='tray')t.ready=t.braced=false;
  say(s,`${sites[t.key].id} · Resolved. ${consult(s,t.key)}`);
  if(Object.values(a.tickets).every(job=>job.done))a.finished=a.time;
}

function replace(s,t,who,action) {
  const bag=actor(s,who).carrying;
  if(action==='stage'&&bag.includes(t.part)&&!t.staged&&!t.removed){
    bag.splice(bag.indexOf(t.part),1);
    t.staged=true;
  } else if(action==='remove'&&!t.removed){
    if(bag.length>=hands)return reject(s,t,'Stage a spare or free a hand first.');
    t.removed=true;
    bag.push(partName(t.key,true));
  } else if(action==='install'&&t.removed&&!t.installed&&(t.staged||bag.includes(t.part))){
    if(!t.staged)bag.splice(bag.indexOf(t.part),1);
    t.staged=false;
    t.installed=t.service=true;
    if(t.disposed)resolve(s,t,who);
  } else return reject(s,t,consult(s,t.key));
  if(!t.done)say(s,consult(s,t.key));
  soundAt(s,action==='remove'?'remove':'install',sites[t.key]);
  return true;
}

// The same contact transaction serves fingers, keyboard steps and autonomous
// hands. No timer resolves a job; every edge rechecks range and ownership.
export function operate(s,who,key,action,amount=action==='seatSeal'?1:.25) {
  const a=s.aisle,t=a.tickets[key];
  if(!inReach(s,key,who)||!action||t?.done)return false;
  if(!t)return logistics(s,who,key,action);
  if(t.owner&&t.owner!==who&&key!=='tray')return reject(s,t,`${name(actor(s,t.owner))} has the grip. Request handback.`);
  if(t.part)return replace(s,t,who,action);
  if(key==='cable'){
    const [kind,id]=action.split(':'),i=Number(id);
    if(action==='drop'){t.end=-1;return true}
    if(!Number.isInteger(i)||!symbols[i]||t.links&1<<i)return false;
    if(kind==='end'&&t.end<0)t.end=i;
    else if(kind==='socket'&&t.end>=0){
      if(t.end!==i)return reject(s,t,`${symbols[i]} does not match ${symbols[t.end]}. Lead still in hand.`,true);
      t.links|=1<<i;
      t.end=-1;
      if(t.links===15)resolve(s,t,who);
    } else return false;
  } else if(key==='tray') {
    if(!t.ready||!inReach(s,key,'partner')||!inReach(s,key,'player'))return false;
    const guide=(t.role==='guide')===(who==='player');
    if(!guide&&action==='brace')t.braced=true;
    else if(guide&&action==='slide'&&t.braced) {
      t.progress=Math.min(1,t.progress+Math.max(0,amount));
      if(t.progress>=1-1e-6)resolve(s,t,who);
    } else return false;
  } else {
    if(action!==answer(s,key)){
      if(key==='coolant'&&t.step&&!t.fitting){
        t.rejectedAt=a.time;
        soundAt(s,'remove',sites.coolant);
        return reject(s,t,s.alternate[0]?'No change. The collar still rocks above its limit.':'No change. The collar holds; a drop forms inside the joint.',true);
      }
      return reject(s,t,`No change. ${consult(s,key)}`,true);
    }
    if(key==='coolant'&&!t.step){
      t.progress=Math.min(1,t.progress+Math.max(0,amount));
      if(t.progress>=1-1e-6){t.step=1;t.progress=0}
    } else if(key==='coolant'&&!t.fitting){
      t.fitting=action;
      t.progress=.23;
    } else if(key==='coolant'){
      t.progress=Math.min(1,t.progress+Math.max(0,amount));
      if(t.progress>=1-1e-6)resolve(s,t,who);
    } else if(t.step)resolve(s,t,who);
    else t.step=1;
  }
  if(!t.done)say(s,consult(s,key));
  soundAt(s,action==='turn'?'remove':action.startsWith('end:')?'pickup':'install',sites[key]);
  return true;
}
