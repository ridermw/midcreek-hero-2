// Distances are in aisle coordinates. Each segment is parallel to a floor seam.
export function journey(from, to, cart, parked=from, heavy=false, bypass=false) {
  const aisle=bypass?159:130;
  const pickupRoute=cart && from!==parked && bypass
    ? [[from,64],[from,aisle],[parked,aisle],[parked,64]]
    : [[from,64],[parked,64]];
  const points=cart ? [...pickupRoute,[parked,aisle],[to,aisle],[to,64]]
    : bypass ? [[from,64],[from,aisle],[to,aisle],[to,64]] : [[from,64],[to,64]];
  const legs = [];
  let distance = 0;
  for (let i=1; i<points.length; i++) {
    const [u,v] = points[i-1];
    const du = points[i][0]-u, dv = points[i][1]-v;
    const length = Math.hypot(du,dv);
    if (!length) continue;
    legs.push({ u,v,du,dv,start:distance,length });
    distance += length;
  }
  const pickup=cart?Math.abs(parked-from)+(bypass&&from!==parked?2*(aisle-64):0):0;
  const path = { legs, pickup, cart, distance };
  return { ...path, ...timing(path,heavy,parked) };
}

// Seconds and aisle units/second. A turn sheds some speed; taking the bar
// or reversing requires a full stop. The integral of each speed ramp is
// its duration times the mean of its two endpoint speeds.
function timing({legs,pickup,cart},heavy,parked) {
  const runs=[], steps=[];
  let time=0, start=0, corner=0;
  // The parked handle can be behind the technician's initial stance.
  if (pickup && legs[0].du*(legs.at(-1).u-legs[0].u)<0) {
    time=start=.29;
    steps.push({lift:0,heel:time});
  }
  for (const [i,leg] of legs.entries()) {
    const next=legs[i+1];
    const loaded=cart && leg.start>=pickup;
    const carrying=heavy && !cart;
    const cruise=loaded ? 81 : carrying ? 79 : 85;
    // Allow for the extra ground covered around the parked trolley.
    const gap=(leg.u-parked)/60;
    const dodge=!loaded && leg.dv && gap>-.93 && gap<.62 ? (gap<-.18 ? -.93 : .62)-gap : 0;
    let pace=cruise/(1+Math.min(.34,Math.abs(dodge)*.47));
    const entry=corner*cruise/pace;
    // Backing the trolley in needs a slower transfer than the outward bend.
    corner=!next || next.start===pickup || next.dv*leg.dv<0 ? 0 : loaded && leg.du ? .54 : .73;
    const exit=corner*cruise/pace;
    let rise=entry ? (loaded && leg.dv<0 ? .35 : .18) : loaded ? .70 : carrying ? .64 : .56;
    let brake=exit ? (loaded && leg.du ? .4 : .26) : loaded ? .69 : carrying ? .61 : .53;
    const ramps=(rise*(1+entry)+brake*(1+exit))*.5;
    const fit=leg.length/(pace*ramps);
    if (fit<1) {
      // On a short hop between stops, reduce peak speed rather than jerk.
      const scale=entry || exit ? fit : Math.max(.57/(rise+brake),Math.sqrt(fit));
      rise*=scale;
      brake*=scale;
      pace*=fit/scale;
    }
    const end=time+leg.length/pace+(rise*(1-entry)+brake*(1-exit))*.5;
    runs.push({time,end,entry,exit,rise,brake,pace,dodge});
    time=end;
    if (!exit) {
      // Keep a 41-unit step at cruise. Shorten the steps under braking,
      // finishing on two feet before the grip changes or the work begins.
      const period=41/cruise, moving=end-start-.07;
      const count=Math.max(1,Math.round(moving/period));
      const edge=period+(moving-count*period)/Math.min(4,count);
      let lift=start;
      for (let j=1;j<=count;j++) {
        const heel=lift+(j<=2 || j>count-2 ? edge : period);
        steps.push({lift,heel});
        lift=heel;
      }
      if (next) time+=.16;
      start=time;
    }
  }
  return {runs,steps,duration:Math.max(570,time*1000)};
}

// Integrate smoothstep exactly so speed, weight transfer and footprints
// can all be sampled at the same instant, independent of display rate.
export function stride(path, progress) {
  const {runs,steps,distance}=path;
  if (!distance) return {speed:0,cycle:0,gait:null};
  const time=progress>=1 ? runs.at(-1).end : Math.max(0,progress)*path.duration/1000;
  const i=runs.findIndex(run=>time<run.end);
  const index=i<0 ? runs.length-1 : i;
  const {time:begin,end,entry,exit,rise,brake,pace}=runs[index];
  const leg=path.legs[index];
  const starting=time<begin+rise;
  let d=leg.start+pace*(time-begin-rise*(1-entry)*.5);
  let speed=1, acceleration=0;
  if (starting || time>end-brake) {
    const span=starting ? rise : brake;
    const u=Math.max(0,Math.min(1,(starting ? time-begin : end-time)/span));
    const low=starting ? entry : exit;
    const advance=pace*span*u*(low+(1-low)*u*u*(1-u*.5));
    d=leg.start+(starting ? advance : leg.length-advance);
    speed=low+(1-low)*u*u*(3-2*u);
    acceleration=(starting ? 1 : -1)*pace/60*(1-low)*6*u*(1-u)/span;
  }
  const step=steps.findIndex(step=>time<step.heel);
  const beat=step<0 ? steps.length :
    step+Math.max(0,(time-steps[step].lift)/(steps[step].heel-steps[step].lift));
  const sample=atDistance(path,d);
  return { ...sample, speed, cycle:(beat-.52)*Math.PI, gait:{path,time,d,beat,acceleration} };
}

// The cart starts and finishes on the aisle side of the technician. Sweep the
// handle around the outside of each corner instead of flipping the cart sprite.
export const dock=[-56,23];
function cartOffset(path,d) {
  const aisle=path.legs.find(l=>l.start>=path.pickup && l.du);
  if (!aisle) return dock;
  const enter=aisle.start, exit=enter+aisle.length;
  const span=Math.min(48,aisle.length/2+16);
  const t=Math.max(0,Math.min(1,(d-enter+span)/(2*span),(exit+span-d)/(2*span)));
  if (aisle.du<0) return [-56,23-49*t];
  const a=Math.PI*t;
  return [-56*Math.cos(a),23+32*Math.sin(a)];
}

export function travel(path, t) {
  return atDistance(path,path.distance*t);
}

function atDistance(path,d) {
  const leg = path.legs.find(l=>d<l.start+l.length) ?? path.legs.at(-1);
  if (!leg) return null;
  const f = (d-leg.start)/leg.length;
  const facing = Math.sign(leg.du-leg.dv);
  const away = leg.du+leg.dv<0;
  const cycle = d/82 * Math.PI*2;
  let heading=Math.atan2(leg.du,leg.dv);
  if (path.legs.length>1) {
    const index=path.legs.indexOf(leg);
    for(const neighbor of [path.legs[index-1],path.legs[index+1]]) {
      if (!neighbor) continue;
      const edge=Math.max(leg.start,neighbor.start);
      const shoulder=Math.min(22,leg.length/2,neighbor.length/2);
      const u=Math.max(0,1-Math.abs(d-edge)/shoulder);
      const turn=Math.atan2(neighbor.du,neighbor.dv)-heading;
      heading+=Math.atan2(Math.sin(turn),Math.cos(turn))*u*u*(3-2*u)*.5;
    }
  }
  const collecting=path.cart && d<path.pickup;
  const offset=path.cart && !collecting?cartOffset(path,d):null;
  return { player:leg.u+leg.du*f, lane:leg.v+leg.dv*f, facing, away, cycle,
    collecting, offset, heading, distance:Math.max(0,d-path.pickup) };
}

export function pose(state, job) {
  const free = state.hero?.free;
  const walk = free ? state.speed>.01 : state.phase==='walk';
  const working = state.phase==='work';
  const t = state.progress ?? 0;
  const cycle = walk ? state.cycle : 0;
  const push = free ? state.hero.pushing : walk && state.route==='cart' && !state.collecting;
  const reach = working ? Math.min(1,t*5,(1-t)*5) : 0;
  const angle = Math.sin(t*Math.PI*6);
  const low = job.type==='coolant';
  const high = job.type==='thermal';
  const back = walk ? state.away : state.phase!=='ready' && state.phase!=='route';
  const offset=state.offset??[56,back?-26:23];
  const facing = push ? (offset[0]<0?-1:1) : walk ? state.facing : 1;
  const kneel = low ? reach : 0;
  const hip = -61 + kneel*34 + (walk ? 2.4*Math.cos(2*cycle) : 0);
  const lean = (push ? 9 : 0) + reach*(low ? 16 : high ? 3 : 7);
  const shoulders = [lean, hip+ (low ? reach*10 : 0)-34];
  const tool = working ? job.action??job.solution : null;
  const hands = [[17+Math.sin(cycle)*17,hip+5],[-13-Math.sin(cycle)*17,hip+7]];
  if (push) {
    // Both the bar and the two grips use the same endpoints, even on a lane change.
    const grip=Math.abs(offset[0])*.46;
    const y=-75+(offset[1]-23)*.24;
    hands[0]=[grip+8.5,y-6];
    hands[1]=[grip-8.5,y+6];
  } else if (working) {
    const targets = {
      'Close valve': [[38,-48],[33+angle*6,-35+Math.cos(t*6*Math.PI)*5]],
      'Fit seal': [[34,-41],[34+angle*4,-50+angle*6]],
      'Clear vent': [[36,-116],[30+angle*6,-124+angle*12]],
      'Spin up fan': [[29,-118],[36,-131+angle*3]],
      'Use backup': [[38,-99],[32,-103+16*t]],
      'Boot switch': [[35,-88],[33+angle*4,-89+angle*2]],
      'Isolate rack': [[38,-91],[29+angle*6,-84]],
      'Suppress': [[33,-75],[22+angle*5,-84+angle*6]],
    };
    for (let i=0;i<2;i++) for(let k=0;k<2;k++) hands[i][k]+=reach*(targets[tool][i][k]-hands[i][k]);
  }
  return { facing, back, push, walk, cycle, kneel, hip, lean, shoulders, hands, tool, reach, angle, offset,
    ponytail:state.ponytail, distance:state.distance??0 };
}
