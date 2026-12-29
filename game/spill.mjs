// Distances in the local frame of the coolant film, including the two
// smaller lobes that follow the raised floor joints.
export const bank=(x,z)=>Math.min(Math.hypot(.75*x,z),
  Math.hypot(.66*(x+.45),z-.02)+.2,Math.hypot(.85*(x-.5),z-.08)+.21);

export function shoreline(plant) {
  const age=plant.time-(plant.isolatedAt??plant.time);
  return .293+.13*(1-Math.exp((plant.water-100)/13))+.098*Math.exp(-age/24);
}

function soak(bay,x,z,radius,fade,fixed) {
  const distance=bank(x-(bay*.8+.285),z-.715);
  const depth=Math.min(1,Math.max(0,.5+(radius-distance)/fade));
  return depth*depth*(3-2*depth)*(fixed?.84:1);
}

export function pickup(state,job,x,z,fixed=state.phase==='clear'||state.phase==='done') {
  if(state.plant)return soak(state.jobs[0][1],x,z,shoreline(state.plant),.16,state.plant.sites[0].done);
  let wet=job.type==='coolant'?soak(job.bay,x,z,fixed?.38:.49,fixed?.18:.16,fixed):0;
  for(const item of state.history??[])if(item.type==='coolant')wet=Math.max(wet,soak(item.bay,x,z,.38,.18,true));
  return wet;
}
