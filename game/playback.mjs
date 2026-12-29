import { incident } from './shift.mjs';

// Capture simulation state, not pixels. The director can revisit the same
// physical repair with another lens; playback never calls the shift reducer.
const slots=30*18;
const period=1/30;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fields=['player','lane','cycle','progress','speed','distance','pressure','shock','wet','heading'];

function snapshot(state,t) {
  const frame={...state,t,history:state.history.slice(),offset:state.offset?.slice()};
  if(state.grid) {
    const g=state.grid;
    frame.grid={...g,isolated:g.isolated.slice(),ties:g.ties.slice(),drill:g.drill?{...g.drill}:null};
  }
  if(state.patrol) {
    const {x,z,vx,vz,yaw,pitch,speed,lamp,selected,sample,cycle}=state.patrol;
    frame.patrol={x,z,vx,vz,yaw,pitch,speed,lamp,selected,sample,cycle};
  }
  return frame;
}

export function flightRecorder() {
  const frames=new Array(slots);
  let count=0,write=0,previous=null,last=-Infinity;
  let cursor=0,playing=false,speed=1,angle=0;
  let frame,grid;
  const read=i=>frames[(write-count+slots+i)%slots];
  function clear() {
    count=write=0;
    last=-Infinity;
    previous=null;
    frame=grid=null;
  }
  function remember(state,time) {
    if(state!==previous){
      clear();
      previous=state;
    }
    if(time-last<period-.001 && count && state.phase===read(count-1).phase)return;
    frames[write]=snapshot(state,time);
    write=(write+1)%slots;
    count=Math.min(count+1,slots);
    last=time;
  }
  function duration() {
    return count<2?0:last-read(0).t;
  }
  function open(reduced) {
    if(!count)return false;
    frame={};
    grid={};
    playing=false;
    speed=reduced?1:.5;
    angle=0;
    cursor=duration();
    return true;
  }
  function sample() {
    const t=read(0).t+cursor;
    let lo=0,hi=count-1;
    while(lo<hi){
      const mid=Math.ceil((lo+hi)/2);
      if(read(mid).t<=t)lo=mid;
      else hi=mid-1;
    }
    const a=read(lo),b=read(Math.min(count-1,lo+1));
    const state=Object.assign(frame,a,{replaying:true,replayAngle:angle,patrol:null,grid:null,
      station:a.station,inspect:a.inspect,parked:a.parked,offset:a.offset,gait:a.gait,heading:a.heading,
      collecting:a.collecting,distance:a.distance,speed:a.speed,wet:a.wet});
    if(a.grid)state.grid=Object.assign(grid,a.grid,{actionAt:a.grid.actionAt,focus:a.grid.focus});
    if(a.patrol)state.patrol={...a.patrol};
    if(b.t>a.t&&a.phase===b.phase&&a.index===b.index){
      const k=clamp((t-a.t)/(b.t-a.t),0,1);
      for(const key of fields)if(Number.isFinite(a[key])&&Number.isFinite(b[key])) {
        state[key]=a[key]+(b[key]-a[key])*k;
      }
      if(a.patrol&&b.patrol) {
        for(const key of ['x','z','pitch','yaw','speed','cycle']){
          if(Number.isFinite(a.patrol[key])&&Number.isFinite(b.patrol[key]))
            state.patrol[key]=a.patrol[key]+(b.patrol[key]-a.patrol[key])*k;
        }
      }
      if(a.offset&&b.offset)state.offset=a.offset.map((x,i)=>x+(b.offset[i]-x)*k);
      if(a.gait&&b.gait&&a.gait.path===b.gait.path) {
        state.gait={path:a.gait.path};
        for(const field of ['time','beat','d','acceleration'])
          state.gait[field]=a.gait[field]+(b.gait[field]-a.gait[field])*k;
      }
    }
    return {state,time:t,job:incident(state)};
  }
  return {
    remember,clear,open,duration,sample,
    get playing(){return playing},
    get speed(){return speed},
    get cursor(){return cursor},
    get angle(){return angle},
    camera(){angle=(angle+1)%3},
    cycle(){speed=speed===.25?.5:speed===.5?1:.25},
    seek(t){cursor=clamp(t,0,duration());playing=false},
    play(){
      if(cursor>=duration())cursor=0;
      playing=!playing;
    },
    tick(dt){
      if(playing)cursor=Math.min(duration(),cursor+dt*speed);
      if(cursor>=duration())playing=false;
    },
  };
}

const cameras=['Follow','Trackside','Cutaway'];
export function attachReview(el, recorder, request, back) {
  const scrub=el('scrub');
  const play=el('play');
  const lens=el('angle');
  const rate=el('speed');
  const marker=el('timecode');
  function update(job) {
    const duration=recorder.duration();
    play.textContent=recorder.playing?'Pause':'Play';
    play.disabled=duration<.015;
    rate.textContent=recorder.speed+'×';
    lens.textContent=cameras[recorder.angle];
    const label=job?(job.grid?'ISLAND':job.rack):'REPLAY';
    marker.textContent=label+'  −'+Math.max(0,duration-recorder.cursor).toFixed(1)+' s';
    scrub.max=duration;
    scrub.value=recorder.cursor;
    scrub.setAttribute('aria-valuetext',marker.textContent);
  }
  scrub.oninput=()=>{recorder.seek(Number(scrub.value));request()};
  play.onclick=()=>{recorder.play();request()};
  lens.onclick=()=>{recorder.camera();request()};
  rate.onclick=()=>{recorder.cycle();request()};
  el('back').onclick=back;
  return update;
}
