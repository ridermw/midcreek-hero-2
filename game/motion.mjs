// Distances are in aisle coordinates. Each segment is parallel to a floor seam.
export function journey(from, to, cart) {
  const points = cart ? [[from,64],[from,130],[to,130],[to,64]] : [[from,64],[to,64]];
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
  return { legs, distance, duration: Math.max(520,distance * (cart ? 9 : 7.5)) };
}

export function travel(path, t) {
  const d = path.distance*t;
  const leg = path.legs.find(l=>d<l.start+l.length) ?? path.legs.at(-1);
  if (!leg) return null;
  const f = (d-leg.start)/leg.length;
  const facing = Math.sign(leg.du-leg.dv);
  const away = leg.du+leg.dv<0;
  const cycle = d/61 * Math.PI*2;
  return { player:leg.u+leg.du*f, lane:leg.v+leg.dv*f, facing, away, cycle, distance:d };
}

export function pose(state, job) {
  const walk = state.phase==='walk';
  const working = state.phase==='work';
  const t = state.progress ?? 0;
  const cycle = walk ? state.cycle : 0;
  const push = walk && state.route==='cart';
  const reach = working ? Math.min(1,t*5,(1-t)*5) : 0;
  const angle = Math.sin(t*Math.PI*6);
  const low = job.type==='coolant';
  const high = job.type==='thermal';
  const back = walk ? state.away : state.phase!=='ready' && state.phase!=='route';
  const facing = walk ? state.facing : 1;
  const kneel = low ? reach : 0;
  const hip = -61 + kneel*34 + (walk ? 2.4*Math.cos(2*cycle) : 0);
  const lean = (push ? 9 : 0) + reach*(low ? 16 : high ? 3 : 7);
  const shoulders = [lean, hip+ (low ? reach*10 : 0)-34];
  const tool = working ? job.solution : null;
  const hands = [[17+Math.sin(cycle)*17,hip+5],[-13-Math.sin(cycle)*17,hip+7]];
  if (push) {
    // Both the bar and the two grips use the same endpoints, even on a lane change.
    const depth=back?-1:1;
    hands[0]=[34,-75-depth*6];
    hands[1]=[17,-75+depth*6];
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
  return { facing, back, push, walk, cycle, kneel, hip, lean, shoulders, hands, tool, reach, angle,
    ponytail:state.ponytail, distance:state.distance??0 };
}
