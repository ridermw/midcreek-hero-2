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
  const speed=cart ? .098 : heavy ? .087 : .111;
  return { legs, pickup, cart, distance, duration: Math.max(570,distance/speed+(cart?420:320)) };
}

// Smooth ramp-up and braking, constant cruise velocity in the middle.
export function stride(path, progress) {
  const t=Math.max(0,Math.min(1,progress));
  const ramp=Math.min(.36,(path.cart?420:320)/path.duration);
  const rampDistance=u=>u*u*u*(1-.5*u/ramp)/(ramp*ramp);
  const distance=t<ramp?rampDistance(t):t>1-ramp?1-ramp-rampDistance(1-t):t-ramp*.5;
  const unit=Math.min(1,t/ramp,(1-t)/ramp);
  return { ...travel(path,distance/(1-ramp)), speed:unit*unit*(3-2*unit) };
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
  const d = path.distance*t;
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
  const walk = state.phase==='walk';
  const working = state.phase==='work';
  const t = state.progress ?? 0;
  const cycle = walk ? state.cycle : 0;
  const push = walk && state.route==='cart' && !state.collecting;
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
