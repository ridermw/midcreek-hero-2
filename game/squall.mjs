// A forecast on the Cascade clock, shared by a lead, a retry and a replay.
export const cutAt=9, returnAt=23;

export function gridDown(plant) {
  return Boolean(plant?.squall&&plant.time>=cutAt&&plant.time<returnAt);
}

export function nextEdge(plant) {
  return !plant.squall?Infinity:plant.time<cutAt?cutAt:plant.time<returnAt?returnAt:Infinity;
}

export function frontWeather(p,reduced=false) {
  if(!p?.squall)return null;
  const age=p.time-cutAt;
  const rain=.28+.62*Math.min(1,p.time/cutAt)-.66*Math.min(1,Math.max(0,p.time-returnAt)/7);
  // One broad lightning front, never a train of strobes. It cannot be
  // left flashing by a paused command clock.
  const held=p.role==='lead'&&p.sites[0].done;
  const flash=reduced||p.untimed||age<0||age>.58||p.trip||held?0:Math.exp(-age*11.5);
  return {rain,flash,power:gridDown(p)||p.trip?0:1};
}

export function returnAge(state,time) {
  if(!state.plant?.squall||state.reduced||state.plant.untimed||state.phase==='handoff')return Infinity;
  return state.plant.time-returnAt+Math.max(0,time-(state.restoredAt??time));
}

export function supplyLevel(p) {
  if(p.trip)return .012;
  if(!gridDown(p))return p.load;
  return p.load*(p.sites[2].step?.79:.49);
}
