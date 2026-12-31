import { incident } from './shift.mjs';
import { nextEdge } from './squall.mjs';
import { editTake, returnRun, spray, westWindow } from './director.mjs';

// Capture simulation state, not pixels. The director can revisit the same
// physical repair with another lens; playback never calls the shift reducer.
const seconds=18, fps=30;
const slots=fps*seconds+1;
const period=1/fps;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const fields=['player','lane','cycle','progress','speed','distance','pressure','shock','wet','heading','elapsed','clock',
  'rotorTurns','pulse','traceGain','busLight','tagAngle','soundPan','soundDistance','routeCheck'];
const patrolFields=['x','z','vx','vz','pitch','yaw','speed','cycle','distance','draw','dial','sway','bob'];
const heroFields=['vx','vz','pitch','yaw','bodyYaw','cartX','cartZ','cartYaw','front','kick','boom'];
const gridFields=['spin','power','frequency','voltage','temp','charge','surge','demand'];
const stormFields=['time','remaining','flash','rain','charge','power','temp','flywheel','loss','service'];
const plantFields=['time','charge','low','water','temp','peak','deficit'];
const gaitFields=['time','beat','d','acceleration'];
const cuts=['phase','index','step','route','collecting','station','inspect','scan','traced','surveyed',
  'ponytail','reduced','zoom','errors','attempted','precision','prepared','restoredAt','visor','handsOn','infrared'];

// A switch, survey or repair can change between two ordinary motion samples.
// Capture that instant even at high frame rates, and never blend across it.
function sameScene(a,b) {
  for(const key of cuts)if(a[key]!==b[key])return false;
  if(a.echo!==b.echo||a.hero?.hit!==b.hero?.hit)return false;
  if(a.wash?.strike?.id!==b.wash?.strike?.id)return false;
  if(a.plant?.teeth!==b.plant?.teeth)return false;
  if(a.plant&&b.plant&&nextEdge(a.plant)!==nextEdge(b.plant))return false;
  if(a.partner?.event!==b.partner?.event||a.partner?.phase!==b.partner?.phase||
     a.partner?.step!==b.partner?.step||a.partner?.attempted!==b.partner?.attempted)return false;
  if(a.plant?.shed!==b.plant?.shed||a.plant?.alert!==b.plant?.alert||a.plant?.untimed!==b.plant?.untimed)return false;
  if(a.sweep&&(a.pulse>b.pulse||a.pulse<0&&b.pulse>=0))return false;
  const p=a.patrol,q=b.patrol,g=a.grid,h=b.grid;
  if(a.history.length!==b.history.length || !!p!==!!q || !!g!==!!h)return false;
  if(a.hero?.free!==b.hero?.free||a.hero?.pushing!==b.hero?.pushing||a.hero?.lamp!==b.hero?.lamp)return false;
  if(p && (p.lamp!==q.lamp || p.selected!==q.selected || p.sample!==q.sample || p.distance>q.distance))return false;
  if(g && (g.event!==h.event || g.phase!==h.phase || g.actionAt!==h.actionAt ||
    g.focus!==h.focus || g.drill?.seconds!==h.drill?.seconds))return false;
  if(a.storm?.phase!==b.storm?.phase||a.storm?.stage!==b.storm?.stage||a.storm?.event!==b.storm?.event)return false;
  return true;
}

// The shift tables and the rig's walk plan are constant for a shift and a
// journey respectively. Detach them once, keeping their identity for the rig.
function fixedCopy(value) {
  if(!value || typeof value!=='object')return value;
  const copy=Array.isArray(value)?[]:{};
  for(const key of Object.keys(value))copy[key]=fixedCopy(value[key]);
  return Object.freeze(copy);
}

function copyInto(source,target) {
  if(!target)return {...source};
  for(const key in target)if(!Object.hasOwn(source,key))delete target[key];
  return Object.assign(target,source);
}

// Copy mutable branches both on capture and on read: the renderer writes
// wetness and may drop the observer when viewing another camera.
function snapshot(source,target) {
  const g=source.grid,p=source.patrol,grid=target?.grid;
  const frame=copyInto(source,target);
  delete frame.leadTape;
  if(source.partner)frame.partner={...source.partner,hero:{...source.partner.hero}};
  if(source.aisle?.tickets){
    // Keep physical changes, not path searches or the accumulating trail.
    const {tickets,cart,patch,time,mode,selected,focus,sound,serial,message}=source.aisle;
    frame.aisle={time,mode,selected,focus,sound,serial,message,
      tickets:Object.fromEntries(Object.entries(tickets).map(([key,value])=>[key,{...value}])),
      cart:{...cart,items:cart.items.slice()},patch:patch&&{...patch,notes:patch.notes.slice()}};
    frame.carrying=source.carrying.slice();
    frame.partner.carrying=source.partner.carrying.slice();
    frame.stowed=source.stowed?.slice();
    frame.partner.stowed=source.partner.stowed?.slice();
    frame.partner.aisle={tickets:frame.aisle.tickets};
    frame.partner.replaying=true;
  }
  if(source.rackFans)frame.rackFans={...source.rackFans};
  if(source.jetFlows) {
    frame.jetFlows={};
    for(const bay in source.jetFlows) {
      const {head,hz,tick}=source.jetFlows[bay];
      frame.jetFlows[bay]={head:head.slice(),hz,tick};
    }
  }
  frame.history=source.history.map(item=>item.marks?{...item,marks:{...item.marks}}:{...item});
  if(source.offset)frame.offset=source.offset.slice();
  if(source.gait)frame.gait={...source.gait};
  if(source.hero) {
    const view=source.hero.command;
    frame.hero={...source.hero,keys:undefined,axis:undefined,destination:undefined,
      command:view&&{x:view.x,z:view.z}};
  }
  if(source.plant)frame.plant={...source.plant,sites:source.plant.sites.map(site=>({...site}))};
  frame.grid=g?copyInto(g,grid):null;
  if(g) {
    if(g.echoes)frame.grid.echoes=g.echoes.slice();
    frame.grid.isolated=g.isolated.slice();
    frame.grid.ties=g.ties.slice();
    frame.grid.drill=g.drill?{...g.drill}:null;
  }
  frame.patrol=p?{...p}:null;
  if(p?.keys)frame.patrol.keys=new Set(p.keys);
  if(p?.axis)frame.patrol.axis=p.axis.slice();
  if(source.storm) {
    const s=source.storm;
    frame.storm={...s,live:s.live.slice(),forecast:s.forecast.map(front=>({...front})),
      plan:s.plan?{...s.plan}:null,origin:s.origin?{...s.origin}:null};
  }
  return frame;
}

function interpolate(a,b,keys,k) {
  for(const key of keys) {
    const from=a[key],to=b[key];
    if(!Number.isFinite(from)||!Number.isFinite(to))continue;
    let delta=to-from;
    if((key==='heading'||key==='yaw'||key==='bodyYaw'||key==='cartYaw')&&Math.abs(delta)>Math.PI)
      delta=Math.atan2(Math.sin(delta),Math.cos(delta));
    a[key]=from+delta*k;
  }
}

export function interpolatePose(frame,b,k) {
  interpolate(frame,b,fields,k);
  if(frame.ratchet&&b.ratchet&&frame.ratchet!==b.ratchet) {
    const key={...frame.ratchet};
    interpolate(key,b.ratchet,['angle','closed','travel','effort'],k);
    frame.ratchet=Object.freeze(key);
  }
  if(frame.hero&&b.hero)interpolate(frame.hero,b.hero,heroFields,k);
  if(frame.footing&&b.footing)frame.footing=frame.footing.map((n,i)=>n+(b.footing[i]-n)*k);
  if(frame.servicePose&&b.servicePose)frame.servicePose=frame.servicePose.map((n,i)=>{
    const delta=b.servicePose[i]-n;
    return n+k*(i===2||i===9||i===14?Math.atan2(Math.sin(delta),Math.cos(delta)):delta);
  });
}

export function flightRecorder() {
  const frames=new Array(slots);
  let count=0,write=0,previous=null,last=-Infinity;
  let cursor=0,playing=false,speed=1,angle=0;
  let frame,setup,sourcePath,path,edit;
  const read=i=>frames[(write-count+slots+i)%slots];
  function clear() {
    frames.fill(undefined);
    count=write=0;
    last=-Infinity;
    previous=null;
    frame=setup=sourcePath=path=edit=undefined;
    cursor=angle=0;
    speed=1;
    playing=false;
  }
  function remember(state,time) {
    if(!Number.isFinite(time))return;
    if(state!==previous||time<last){
      clear();
      previous=state;
      setup=fixedCopy({jobs:state.jobs,order:state.order,alternate:state.alternate,signals:state.signals});
    }
    // A slot count bounds memory, not elapsed time on a slow display.
    while(count && time-read(0).t>seconds) {
      frames[(write-count+slots)%slots]=undefined;
      count--;
    }
    const nextPath=state.gait?.path;
    if(count && time===last) {
      write=(write+slots-1)%slots;
      count--;
    } else if(count && time-last<period-.001 && nextPath===sourcePath && sameScene(read(count-1),state))return;
    if(nextPath!==sourcePath) {
      sourcePath=nextPath;
      path=fixedCopy(nextPath);
    }
    const stored=snapshot(state);
    if(stored.gait)stored.gait.path=path;
    frames[write]=Object.assign(stored,setup,{t:time,replaying:true,replayAngle:0});
    write=(write+1)%slots;
    count=Math.min(count+1,slots);
    last=time;
  }
  function duration() {
    return count<2?0:last-read(0).t;
  }
  function open(reduced) {
    if(!count)return false;
    frame=edit=undefined;
    playing=false;
    speed=reduced?1:.5;
    angle=0;
    cursor=duration();
    return true;
  }
  function sample() {
    if(!count)return null;
    const t=cursor>=duration()?last:read(0).t+cursor;
    let lo=0,hi=count-1;
    while(lo<hi){
      const mid=Math.ceil((lo+hi)/2);
      if(read(mid).t<=t)lo=mid;
      else hi=mid-1;
    }
    const a=read(lo),b=read(Math.min(count-1,lo+1));
    // Tracks and grid effects use object identity to detect a reset.
    if(frame && t<frame.t)frame=undefined;
    frame=snapshot(a,frame);
    frame.t=t;
    frame.replayAngle=edit?edit(t):angle;
    if(t>a.t && b.t>a.t){
      const k=clamp((t-a.t)/(b.t-a.t),0,1);
      // Fans keep turning through cuts, even when an active bay becomes history.
      if(a.reduced===b.reduced) {
        interpolate(frame,b,['serviceFan'],k);
        if(a.rackFans&&b.rackFans)interpolate(frame.rackFans,b.rackFans,Object.keys(a.rackFans),k);
        // Align by launch tick, not array index: averaging two moving tails
        // would mix parcels launched at different pressures.
        for(const bay in frame.jetFlows) {
          const flow=frame.jetFlows[bay],next=b.jetFlows?.[bay];
          if(!next||a.reduced)continue;
          const span=next.tick-flow.tick,steps=Math.floor(t*flow.hz)-flow.tick;
          if(steps<=0||steps>span||span>=flow.head.length)continue;
          flow.head.copyWithin(steps,0);
          flow.head.set(next.head.subarray(span-steps,span));
          flow.tick+=steps;
        }
      }
      if(a.gait?.path===b.gait?.path && sameScene(a,b)){
        interpolatePose(frame,b,k);
        if(frame.partner&&b.partner){
          interpolatePose(frame.partner,b.partner,k);
          frame.partner.t+=k*(b.partner.t-frame.partner.t);
        }
        if(a.lensPose&&b.lensPose&&a.lensPose[8]===b.lensPose[8]) {
          // q and -q describe the same rotation. Take the short arc across
          // the sign seam; the lens normalizes the interpolated quaternion.
          const q=a.lensPose,r=b.lensPose;
          const sign=q[3]*r[3]+q[4]*r[4]+q[5]*r[5]+q[6]*r[6]<0?-1:1;
          frame.lensPose=q.map((n,i)=>i>=8?n:n+((i>=3&&i<=6?sign:1)*r[i]-n)*k);
        }
        if(a.patrol)interpolate(frame.patrol,b.patrol,patrolFields,k);
        if(a.grid)interpolate(frame.grid,b.grid,gridFields,k);
        if(a.storm)interpolate(frame.storm,b.storm,stormFields,k);
        if(a.plant)interpolate(frame.plant,b.plant,plantFields,k);
        if(a.offset&&b.offset)interpolate(frame.offset,b.offset,[0,1],k);
        if(a.gait&&b.gait)interpolate(frame.gait,b.gait,gaitFields,k);
      }
    }
    const job=incident(frame);
    job.readings=job.readings.slice();
    job.steps=job.steps.map(step=>step.slice());
    return {state:frame,time:t,job};
  }
  return {
    remember,clear,open,duration,sample,
    get playing(){return playing},
    get speed(){return speed},
    get cursor(){return cursor},
    get angle(){return angle},
    get directing(){return !!edit},
    get canDirect(){return !!(count&&read(count-1).hero&&duration()>=1.2)},
    get shot(){return edit?edit(read(0).t+cursor):angle},
    direct(){
      if(!this.canDirect)return;
      edit=edit?null:editTake(count,read);
    },
    camera(){
      const latest=count&&read(count-1);
      const views=latest?.partner?cameras.length:latest?.hero?5:4;
      const current=this.shot;
      edit=null;
      angle=current>=views?0:(current+1)%views;
    },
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

const cameras=['Follow','Trackside','Cutaway','Visor','Detail','Crew','Lead cam'];
export function attachReview(el, recorder, request, back) {
  const scrub=el('scrub');
  const play=el('play');
  const lens=el('angle');
  const director=el('director');
  const rate=el('speed');
  const marker=el('timecode');
  const panel=el('review');
  let visibleUntil=0;
  function reveal() {
    if(panel.hidden)return;
    visibleUntil=performance.now()+1500;
    panel.classList.remove('watching');
  }
  for(const event of ['pointerdown','pointermove','keydown','focusin'])
    document.addEventListener(event,reveal,{passive:true});
  function update(job) {
    const duration=recorder.duration();
    const watching=recorder.directing&&recorder.playing&&performance.now()>visibleUntil;
    panel.classList.toggle('watching',watching);
    const action=recorder.playing?'Pause':'Play';
    if(play.textContent!==action)play.textContent=action;
    play.disabled=duration<.015;
    rate.textContent=recorder.speed+'×';
    const shot=recorder.shot;
    director.hidden=lens.hidden||!recorder.canDirect;
    const pressed=String(recorder.directing);
    if(director.getAttribute('aria-pressed')!==pressed)director.setAttribute('aria-pressed',pressed);
    const view=shot===westWindow?'West':shot===returnRun?'Banks':shot===spray?'Spray':cameras[shot];
    if(lens.textContent!==view)lens.textContent=view;
    const label=shot===westWindow?'WEST 01':shot===returnRun?'ROW B':shot===6?'B07':
      job?(job.storm?'WATCH':job.grid?'ISLAND':job.rack):'REPLAY';
    marker.textContent=label+'  −'+Math.max(0,duration-recorder.cursor).toFixed(1)+' s';
    // The real last frame rarely falls on an exact slider step. Round
    // the track outwards so dragging to the end reaches that same frame.
    const step=Number(scrub.step);
    const end=Math.ceil(duration/step)*step;
    scrub.max=end;
    scrub.value=recorder.cursor===duration?end:recorder.cursor;
    scrub.setAttribute('aria-valuetext',marker.textContent);
  }
  scrub.oninput=()=>{recorder.seek(Number(scrub.value));request()};
  play.onclick=()=>{recorder.play();request()};
  lens.onclick=()=>{recorder.camera();request()};
  director.onclick=()=>{recorder.direct();request()};
  rate.onclick=()=>{recorder.cycle();request()};
  el('back').onclick=back;
  return update;
}
