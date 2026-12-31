import { cartHome, distance, entry, route, sites } from './aisle-layout.mjs';
import { actor, operate, position, station, ticketsFor } from './fieldwork.mjs';

export const crewStart={x:-.64,z:2.24};
export const recordKey='midcreek.aisle.1.spine.1';
export function trail(p){
  return {points:[position(p)],metres:0};
}

export function recordLeg(track,p,delta) {
  if(delta<=0)return;
  track.metres+=delta;
  const pt=position(p),last=track.points.at(-1);
  if(distance(pt,last)<.28)return;
  const a=track.points.at(-2);
  if(a&&Math.abs((pt.x-a.x)*(last.z-a.z)-(pt.z-a.z)*(last.x-a.x))<.012*distance(pt,a))
    track.points.pop();
  track.points.push(pt);
}

function closestPath(waypoints,start) {
  let p=start,length=0;
  for(const point of waypoints) {
    length+=distance(p,point);
    p=point;
  }
  return length;
}

// A feasible benchmark, not an assertion of optimality. Both people use
// the ordinary service edges. Nobody gets a part or a free second grip by
// summing straight lines. The parked trolley is an obstacle, not a traveller.
export function referenceDeal() {
  const walker=({x,z})=>({player:60*x,lane:60*z,distance:0,carrying:[]});
  const s={...walker(entry),partner:walker(crewStart),
    aisle:{tickets:ticketsFor('shortest'),cart:{...cartHome,items:[]},pickups:[],serial:0,time:0}};
  const legs=[];
  const visit=(who,key,...actions)=>{
    const p=actor(s,who),to=station(s,key,who),from=position(p);
    const path=route(from,to,0,[{...cartHome,r:.75},{...position(actor(s,who==='player'?'partner':'player')),r:.69}]);
    if(!path)throw Error(`No legal path to ${key}`);
    const metres=closestPath(path,from);
    p.distance+=metres*60;
    p.player=to.x*60;
    p.lane=to.z*60;
    legs.push({who,key,from,path,metres,actions});
    for(const action of actions)if(!operate(s,who,key,action))throw Error(`Invalid reference leg ${key}/${action}`);
  };
  visit('player','stock','get:disk','get:supply');
  visit('player','catch','release','seat');
  visit('player','cable',...[0,1,2,3].flatMap(i=>['end:'+i,'socket:'+i]));
  visit('player','disk','stage','remove','install');
  visit('player','supply','stage','remove','install');
  visit('player','fan','sample','filter');
  visit('partner','tray');
  visit('player','tray');
  const tray=s.aisle.tickets.tray;
  tray.ready=true;
  if(!operate(s,'partner','tray','brace'))throw Error('Partner cannot support');
  for(let i=0;i<4;i++)if(!operate(s,'player','tray','slide'))throw Error('Tray cannot move');
  visit('player','dbd','return:disk');
  visit('player','green','return:supply');
  if(Object.values(s.aisle.tickets).some(t=>!t.done))throw Error('Incomplete reference deal');
  return {metres:(s.distance+s.partner.distance)/60,legs};
}

export function report(s) {
  const a=s.aisle;
  if(a.mode!=='shortest'||a.finished==null)return null;
  const [player,partner]=a.trails.map(t=>t.metres);
  const total=player+partner;
  const bonus=total<=a.par*1.12?3:total<=a.par*1.3?2:total<=a.par*1.5?1:0;
  const [first,second]=a.pickups;
  const extra=second&&first.item!==second.item&&first.free>0&&first.who===second.who&&second.metres-first.metres>5;
  const tip=extra?'Compare the two stock trips. Both spares fit together; use a staging shelf before pulling each failed part.':
    `The ${sites.supply.id} rear and ${sites.fan.id} front share the east turn. Check both sides on one visit.`;
  return {player,partner,total,bonus,par:a.par,seconds:a.finished,
    resolved:6,recovered:a.errors,teamwork:Object.values(a.tickets).filter(t=>t.by==='partner'||t.key==='tray').length,
    tip,highlights:extra?['stock',first.item,second.item]:['fan','supply']};
}
