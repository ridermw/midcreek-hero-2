// Distances in the local frame of the coolant film, including the two
// smaller lobes that follow the raised floor joints.
export const bank=(x,z)=>Math.min(Math.hypot(.75*x,z),
  Math.hypot(.66*(x+.45),z-.02)+.2,Math.hypot(.85*(x-.5),z-.08)+.21);

export function shoreline(plant) {
  const age=plant.time-(plant.isolatedAt??plant.time);
  return .293+.13*(1-Math.exp((plant.water-100)/13))+.098*Math.exp(-age/24);
}

// The skirt drains into the slots as the collar seats. A bad connection
// leaves a wider wet footprint, including on later calls.
export function poolRadius(travel,errors=0) {
  const u=Math.max(0,Math.min(1,(travel-.28)/.72));
  return .46-.205*u*u*(3-2*u)*(1-.09*Math.min(4,errors));
}

export function ticketRadius({done,step,progress,errors}) {
  return poolRadius(done?1:step?progress:0,errors);
}

function soak(bay,x,z,radius,fade,fixed) {
  const distance=bank(x-(bay*.8+.285),z-.715);
  const depth=Math.min(1,Math.max(0,.5+(radius-distance)/fade));
  return depth*depth*(3-2*depth)*(fixed?.84:1);
}

export function pickup(state,job,x,z,fixed=state.phase==='clear'||state.phase==='done') {
  if(state.plant)return soak(state.jobs[0][1],x,z,shoreline(state.plant),.16,state.plant.sites[0].done);
  if(state.aisle?.tickets) {
    const t=state.aisle.tickets.coolant;
    if(!t)return 0;
    return soak(0,x,z,ticketRadius(t)+.03,t.done?.18:.16,t.done);
  }
  const fit=fixed?1:state.step&&state.phase==='work'?state.progress:0;
  let wet=job.type==='coolant'?soak(job.bay,x,z,poolRadius(fit,state.jobErrors)+.03,fixed?.18:.16,fixed):0;
  for(const item of state.history??[])if(item.type==='coolant')wet=Math.max(wet,soak(item.bay,x,z,poolRadius(1,item.errors)+.03,.18,true));
  return wet;
}
