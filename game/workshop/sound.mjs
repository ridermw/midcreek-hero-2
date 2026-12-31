import { boxes, racks, sight, sites, storage } from '../aisle-layout.mjs';

const addresses=Object.values(sites);
// Suppression is operated at EXIT, but it is B05 that is burning.
const fire={...racks.find(r=>r.id==='B05'),side:1};
const banks={};
for (const box of boxes) if (box.kind==='bank') (banks[box.style]??=[]).push(box);

export function workshopMix({x,z},tickets) {
  const dx=Math.max(storage.x0-x,0,x-storage.x1), dz=Math.max(storage.z0-z,0,z-storage.z1);
  const room=1-Math.min(1,Math.hypot(dx,dz)/3);
  let open=0;
  for (const key in tickets) if (!tickets[key].done) open++;
  const urgency=Math.min(1,open/12);
  return {room,urgency,bed:.10+.08*room,pulse:(.025+.075*urgency)*(.7+.3*room)};
}

export function acousticPath(ear,point) {
  const x=point.x-ear.x, z=point.z-ear.z, d=Math.max(.37,Math.hypot(x,z));
  const c=Math.cos(ear.yaw), s=Math.sin(ear.yaw);
  const behind=Math.max(0,(z*c-x*s)/d), clear=sight(ear,point);
  const side=(clear?.91:.49)*(x*c+z*s)/d;
  const hz=(clear?15200-8500*behind:1270)/(1+.12*d);
  const level=(clear?1:.34)*(1-.23*behind)/Math.hypot(1,d/2.45);
  return {side,hz,level};
}

function nearestFace(ear,rows) {
  let distance=Infinity, x,z;
  for (const b of rows) {
    const u=Math.max(b.x0,Math.min(b.x1,ear.x)), v=Math.max(b.z0,Math.min(b.z1,ear.z));
    const d=(ear.x-u)**2+(ear.z-v)**2;
    if (d<distance) { distance=d; x=u; z=v; }
  }
  return {x,z};
}

export function createWorkshop(ctx,{music,hall,ui,wheels,gain,pan,filter,set,voice,clack,bead,fabric,random,space,flutter},recordings) {
  const world=gain(hall,0), score=gain(music,0), ducked=gain(score);
  const bed=gain(ducked,0), pulse=gain(ducked,0);
  const shell=filter(world,'lowpass',14800,0), air=gain(shell);
  const loops=[];
  let clips, handling, alive=true;
  set(world.gain,1,.015);
  recordings.then(decoded=>{
    if (!alive) return;
    clips=decoded;
    if (clips.stems?.numberOfChannels!==2 || !ctx.createChannelSplitter) return;
    // One transport: left = harmony, right = ticks. Recombine centrally,
    // never expose the container's two independent signals as L/R stereo.
    const source=ctx.createBufferSource(), split=ctx.createChannelSplitter(2);
    source.buffer=clips.stems;
    source.loop=true;
    source.connect(split);
    split.connect(bed,0);
    split.connect(pulse,1);
    source.start(ctx.currentTime+.05);
    loops.push(source);
  });

  function layer(out,hz,level,q) {
    return voice(out,hz,level,0,{q,loops});
  }
  function emitter(bus) {
    const stereo=pan(bus), cover=filter(stereo,'lowpass',8000,0);
    return {stereo,cover,out:gain(cover,0)};
  }
  const ear={x:0,z:0,yaw:0};
  function place(source,point,level=1) {
    const path=acousticPath(ear,point);
    set(source.stereo.pan,path.side,.034);
    set(source.cover.frequency,path.hz,.071);
    set(source.out.gain,path.level*level,.058);
    return path.level;
  }

  const mate=emitter(world), pump=emitter(air);
  const shaft=gain(pump.out);
  const rotation=layer(shaft.gain,11.7,-16), motor=layer(shaft,120,-36,5.2);
  layer(shaft,655,-43,1.7);
  layer(pan(air,-.67),1150,-51,.64);
  layer(pan(air,.7),1650,-52,.61);
  // One moving acoustic image per vintage, not a panner and motor per rack.
  const rows=Object.entries({old:244,original:320,dense:421,quiet:187}).map(([style,hz])=>{
    const fan=emitter(air);
    const blade=layer(fan.out,hz,-41,3.4), harmonic=layer(fan.out,hz*2,-54);
    layer(fan.out,hz*4.3,-44,.72);
    return {fan,hz,blade,harmonic,style};
  });

  const faults={};
  for (const key of ['coolant','thermal','power','fire','fan','catch','cable','disk','supply','tray']) {
    faults[key]={...emitter(world),at:key==='fire'?fire:sites[key],next:0};
  }
  layer(faults.coolant.out,3470,-35,.78);
  layer(faults.coolant.out,391,-36,1.1);
  const bearing=layer(faults.thermal.out,760,-32,6);
  const blades=layer(faults.fan.out,487,-32,9);
  const wind=layer(faults.fan.out,1760,-34,.72);
  layer(faults.power.out,470,-36,17);
  layer(faults.supply.out,117,-34,8);
  layer(faults.fire.out,158,-31,.72);
  layer(faults.fire.out,1850,-36,.64);

  function detail(key,out,ticket) {
    switch (key) {
      case 'coolant':
        bead(out,random(595,1040),-25,0);
        return random(.33,.83);
      case 'thermal':
        voice(out,445,-26,.3,{q:12,to:210,attack:.054});
        return random(.81,1.5);
      case 'fire':
        voice(out,772,-27,.28,{attack:.015,hold:.051});
        voice(out,1040,-30,.21,{attack:.012,hold:.04,delay:.14});
        return 3.8;
      case 'catch':
        voice(out,367,-27,.123,{q:8});
        voice(out,937,-30,.065,{q:9,delay:.047});
        return random(.34,.71);
      case 'disk':
        clack(out,690,-28);
        clack(out,618,-32,.117);
        return random(1.48,2.63);
      case 'cable': {
        const link=[1,2,4,8].find(bit=>!(ticket.links&bit));
        if (link) voice(out,928+56*link,-30,.138,{attack:.007,hold:.021});
        return 3.4;
      }
      case 'power': case 'supply':
        clack(out,key==='power'?256:151,-28);
        voice(out,224,-31,.55,{q:8,to:79,delay:.038});
        return random(2.1,3.6);
      case 'tray':
        voice(out,274,-31,.47,{q:12,to:143});
        return random(2.6,4.8);
    }
    return Infinity;
  }

  function machine(key,t,time,live) {
    const f=faults[key];
    let load=t&&!t.done&&!t.removed?1:0;
    if (load) {
      if (key==='coolant') load=t.step?0:1-(t.progress??0);
      if ((key==='thermal'||key==='catch'||key==='power')&&t.step || (key==='tray'&&t.braced)) load=0;
      if (key==='fan') load=.87+.24*Math.sin(time*3);
      if (key==='fire') load=(t.step?.7:1)*(1+.19*Math.sin(time*7.7));
    }
    if (!load) {
      if (live&&f.sounding&&key==='coolant'&&t?.step) bead(pump.out,721,-31,.30);
      if (f.sounding) set(f.out.gain,0,.064);
      f.sounding=false;
      return;
    }
    const level=place(f,f.at,load);
    if (!f.sounding) f.next=time+random(.09,.34);
    f.sounding=true;
    if (live && time>=f.next && level>.095) f.next=time+detail(key,f.out,t);
  }

  let until=0, lastId, lastStroke, shade, nextMix=0;
  function duck() {
    until=ctx.currentTime+.65;
    set(ducked.gain,.3,.016);
  }
  function stopContact(immediate=false) {
    if (!handling) return;
    set(handling.amp.gain,0,.002);
    handling.source.stop(ctx.currentTime+(immediate?0:.012));
    handling=undefined;
  }
  function event(sound,tickets) {
    if (sound.kind==='radio') {
      duck();
      voice(ui,2210,-32,.129,{q:.8,to:965});
      voice(ui,827,-25,.095,{attack:.005,hold:.018,delay:.026});
      voice(ui,1240,-28,.111,{attack:.005,hold:.019,delay:.108});
      return;
    }
    const at=addresses.find(p=>p.x===sound.x&&p.z===sound.z)??sound;
    // A held wheel or sliding tray publishes every solver tick. Only sound
    // the loaded quarter-strokes, never a machine-gun stream of recordings.
    if ((at.key==='coolant'||at.key==='tray') && tickets[at.key]) {
      const t=tickets[at.key];
      const stroke=`${at.key}:${t.step}:${Math.floor(t.progress*4)}:${t.done}`;
      if (stroke===lastStroke) return;
      lastStroke=stroke;
    }
    const clip=clips?.[sound.kind];
    if (!clip) return;
    const path=acousticPath(ear,at);
    if (path.level<.06) return;
    if (path.level>.36) duck();
    stopContact();
    const source=ctx.createBufferSource();
    const amp=gain(filter(pan(world,path.side),'lowpass',path.hz,0),.25*path.level);
    source.buffer=clip;
    source.connect(amp);
    fabric(.028,-29,amp);
    handling={source,amp};
    source.onended=()=>{
      if (source===handling?.source) handling=undefined;
      source.disconnect();
    };
    source.start();
  }

  function update(state,time,live) {
    const {tickets,sound,cart,focus}=state.aisle;
    ear.x=state.player/60;
    ear.z=state.lane/60;
    ear.yaw=state.hero?.yaw??0;
    // Bind to the current version after enabling or resuming. A part already
    // in hand is not a fresh pickup, even if a radio caption has changed.
    if (live && lastId!=null && sound && sound.id>lastId) event(sound,tickets);
    lastId=sound?.id??0;
    if (time<nextMix) return;
    nextMix=time+1/30;
    const mix=workshopMix(ear,tickets);
    set(bed.gain,mix.bed,.17);
    set(pulse.gain,mix.pulse,.17);
    const alarm=tickets.fire&&!tickets.fire.done;
    const cable=state.active==='cable'&&!tickets.cable?.done;
    const priority=alarm?.49:cable?.74:1;
    if (priority!==shade) {
      shade=priority;
      const now=ctx.currentTime, level=score.gain.value;
      score.gain.cancelScheduledValues(now);
      score.gain.setValueAtTime(level,now);
      score.gain.linearRampToValueAtTime(.25*priority,now+1);
    }
    const speaking=ctx.currentTime<until;
    if (!speaking) set(ducked.gain,state.scan?.57:1,.18);
    const close=state.active||focus||state.scan;
    set(shell.frequency,state.visor?3920:14800,.11);
    set(air.gain,(speaking?.31:close?.47:.73)*(state.visor?.72:1)*(1-.52*mix.room),.12);
    let gap=Infinity;
    for (const b of rows) {
      const face=nearestFace(ear,banks[b.style]);
      gap=Math.min(gap,Math.hypot(face.x-ear.x,face.z-ear.z));
      place(b.fan,face,b.style==='quiet'?.38:1);
      const hz=b.hz*(.96+.12*mix.urgency+.021*Math.sin(.7*time+b.hz));
      set(b.blade,hz,.22);
      set(b.harmonic,hz*2,.27);
    }
    const width=.27+.56*Math.min(1,gap/2.4);
    space(width+(.12-width)*mix.room,5150-2850*mix.room);
    const leak=tickets.coolant;
    const flow=!leak||leak.done?1:leak.step?.62:.41;
    place(pump,sites.coolant,.47+.44*flow);
    set(motor,64+58*flow,.28);
    set(rotation,6+6*flow,.3);
    set(bearing,765+154*Math.sin(6*time),.055);
    set(blades,505+219*Math.sin(time*3),.084);
    set(wind,1470+658*Math.sin(time*3),.17);
    for (const key in faults) machine(key,tickets[key],time,live);
    const p=state.partner;
    if (p) place(mate,{x:p.player/60,z:p.lane/60});
    if (cart) place(wheels,cart);
  }

  function reset(restart=false) {
    stopContact(true);
    nextMix=until=0;
    lastId=lastStroke=undefined;
    if (restart) for (const f of Object.values(faults)) {
      if (f.sounding) set(f.out.gain,0,.01);
      f.sounding=false;
    }
  }
  function leave() {
    alive=false;
    reset();
    set(world.gain,0,.006);
    set(score.gain,0,.006);
    for (const source of loops) {
      if (source.playbackRate && source.buffer!==clips?.stems) flutter.disconnect(source.playbackRate);
      source.stop(ctx.currentTime+.032);
    }
  }
  return {update,duck,reset,leave,mate:mate.out};
}
