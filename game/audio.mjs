const db = level => 10 ** (level/20);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
let scene, enabled=false, paused=false;

// Match the alternating 600 mm vents in surfaces.tileMap. The slotted
// panel also flexes under a boot on the lip of the neighbouring tile.
function grille(x,z) {
  if (Math.floor(x/.6)%2) return 0;
  const row=z-4.8*Math.floor(z/4.8);
  return clamp((1.2-row)/.6,0,1);
}

// Floor is the other technician: state.wet belongs to the visible rig.
// Sample the same three lobes and residual film as tracks.spill.
function coolant(item,x,z,fixed) {
  if (item.type!=='coolant') return 0;
  x-=item.bay*.8+.285;
  z-=.715;
  const bank=Math.min(Math.hypot(.75*x,z),Math.hypot(.66*(x+.45),z-.02)+.2,
    Math.hypot(.85*(x-.5),z-.08)+.21);
  const depth=clamp(fixed ? (.47-bank)/.18 : (.57-bank)/.16,0,1);
  return depth*depth*(3-2*depth)*(fixed ? .84 : 1);
}

function openScene(Audio, deferred) {
  let context;
  try {
    context=deferred ? new Audio({sinkId:{type:'none'}}) : new Audio();
    const next=createScene(context);
    if (deferred && context.sinkId?.type==='none') {
      // Opening the default device in the constructor can block the main thread.
      // Hold the clock so the opening notes wait for the real output.
      context.suspend().then(()=>context.setSinkId('')).then(()=>{
        if (enabled && !paused) next.gate(true,false);
      },()=>{
        // A browser may support the silent sink but reject output switching.
        context.close().catch(()=>{});
        scene=enabled ? openScene(Audio,false) : undefined;
        if (!scene) enabled=false;
        else {
          scene.gate(!paused,false);
          cue('on');
        }
      });
    }
    return next;
  } catch {
    context?.close?.()?.catch(()=>{});
    if (deferred && !context) return openScene(Audio,false);
  }
}

export function toggleSound() {
  if (!scene) {
    const Audio=globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return false;
    scene=openScene(Audio,typeof Audio.prototype?.setSinkId==='function');
    if (!scene) return false;
  }
  enabled=!enabled;
  scene.gate(enabled && !paused,!enabled);
  if (enabled) cue('on');
  return enabled;
}

export function pauseSound(value) {
  if (paused===value) return;
  paused=value;
  if (enabled) scene.gate(!paused,false);
}

export function updateSound(state,job,time,dt) {
  if (enabled && !paused) scene.update(state,job,time,dt);
}

export function cue(event,state,job) {
  if (enabled && !paused) scene.play(event,state,job);
}

function createScene(ctx) {
  const rate=ctx.sampleRate;
  // Sound variation must not consume the challenge shuffle's random stream.
  let seed=391;
  function random(lo,hi) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return lo+(hi-lo)*seed/4294967296;
  }
  function gain(out,value=1) {
    const node=ctx.createGain();
    node.gain.value=value;
    node.connect(out);
    return node;
  }
  function pan(out,value=0) {
    const node=ctx.createStereoPanner();
    node.pan.value=value;
    node.connect(out);
    return node;
  }
  function filter(out,type,hz,q) {
    const node=ctx.createBiquadFilter();
    node.type=type;
    node.frequency.value=hz;
    node.Q.value=q;
    node.connect(out);
    return node;
  }

  const master=gain(ctx.destination,0);
  // Linear below -3 dBFS; leave headroom even for overlapping transients.
  const guard=ctx.createWaveShaper();
  guard.curve=Float32Array.from({length:1025},(_,i)=>{
    const x=i/512-1;
    return Math.abs(x)<=.7 ? x : Math.sign(x)*(.7+.18*Math.tanh((Math.abs(x)-.7)/.18));
  });
  guard.connect(master);
  const mix=filter(guard,'highpass',28,0);
  const ui=gain(mix,db(-2));
  const roomBus=gain(mix,db(4)), hall=gain(roomBus);
  const set=(param,value,tau=.055)=>param.setTargetAtTime(value,ctx.currentTime,tau);
  function fade(param,open) {
    const now=ctx.currentTime, level=param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(level,now);
    param.linearRampToValueAtTime(open?1:0,now+.026);
  }

  // Separate the rack-face reflections from the diffuse service hall.
  // Crossfade their returns without replacing a live IR or pitching a delay.
  const faces=gain(filter(mix,'lowpass',6100,0),.18);
  for (const [seconds,side] of [[.006,-.82],[.013,.89]]) {
    const bounce=ctx.createDelay(.02);
    bounce.delayTime.value=seconds;
    bounce.channelCountMode='explicit';
    bounce.channelCount=1;
    roomBus.connect(bounce).connect(pan(faces,side));
  }
  const damping=filter(mix,'lowpass',4600,0), diffuse=gain(damping,.38);
  const room=ctx.createConvolver();
  const impulse=ctx.createBuffer(2,Math.round(rate*.9),rate);
  const decay=Math.exp(-7.5/rate);
  for (let side=0;side<2;side++) {
    const samples=impulse.getChannelData(side);
    for (const [delay,level] of [[.022,.28],[.039,-.22],[.061,.16],[.083,-.08]]) {
      samples[Math.round((delay+side*random(-.002,.003))*rate)]=level;
    }
    let wall=0, level=.043*Math.sqrt(48000/rate);
    for (let i=Math.round(.023*rate);i<samples.length;i++) {
      wall+=(random(-1,1)-wall)*.55/(1+10*i/rate);
      samples[i]+=wall*level;
      level*=decay;
    }
  }
  room.channelCountMode='explicit';
  room.channelCount=1;
  room.normalize=false;
  room.buffer=impulse;
  roomBus.connect(room).connect(diffuse);
  function space(width,hz) {
    set(faces.gain,.25-.19*width,.14);
    set(diffuse.gain,.21+.43*width,.22);
    set(damping.frequency,hz,.18);
  }

  const noise=ctx.createBuffer(1,rate*4,rate);
  const samples=noise.getChannelData(0);
  for (let i=0;i<samples.length;i++) samples[i]=random(-1,1);
  // Keep each loop from returning to its exact waveform every four seconds.
  const drift=ctx.createOscillator(), flutter=ctx.createGain();
  drift.frequency.value=.073;
  flutter.gain.value=.012;
  drift.connect(flutter);
  drift.start();
  const playing=new Set();
  // A damped mode, or a band of turbulence when Q is specified. Sustained
  // layers share the noise buffer but have independent offsets and speeds.
  function voice(out,hz,level,length=0,{q=0,delay=0,to=hz,attack=.003,hold=0,shape,buffer=noise,loops}={}) {
    if (length && playing.size>=56) return;
    const start=ctx.currentTime+delay;
    const peak=db(level)*(q ? Math.sqrt(rate*q/(Math.PI*hz)) : 1);
    const amp=gain(out,length?0:peak);
    let source, frequency;
    if (q) {
      source=ctx.createBufferSource();
      source.buffer=buffer;
      source.loop=true;
      source.playbackRate.value=random(.85,1.15);
      if (!length) flutter.connect(source.playbackRate);
      const band=filter(amp,'bandpass',hz,q);
      source.connect(band);
      frequency=band.frequency;
    } else {
      source=ctx.createOscillator();
      frequency=source.frequency;
      frequency.value=hz;
      source.connect(amp);
    }
    if (length) {
      if (to!==hz) {
        frequency.setValueAtTime(hz,start);
        frequency.exponentialRampToValueAtTime(to,start+length*.8);
      }
      if (shape) amp.gain.setValueCurveAtTime(shape.map(v=>v*peak),start,length);
      else {
        amp.gain.setValueAtTime(0,start);
        amp.gain.linearRampToValueAtTime(peak,start+attack);
        if (hold) amp.gain.setValueAtTime(peak,start+attack+hold);
        amp.gain.exponentialRampToValueAtTime(peak*.002,start+length-.002);
        amp.gain.linearRampToValueAtTime(0,start+length);
      }
      playing.add(source);
      source.onended=()=>{ playing.delete(source); source.disconnect(); };
    } else loops?.push(source);
    source.start(start,q?random(0,buffer.duration):0);
    if (length) source.stop(start+length);
    return frequency;
  }

  const air=gain(hall), banks=gain(air);
  const left=pan(banks,-.78), right=pan(banks,.74);
  voice(pan(air,-.64),1210,-43,0,{q:.52});
  voice(pan(air,.64),1860,-44,0,{q:.56});
  voice(left,242,-39,0,{q:.82});
  voice(right,331,-40,0,{q:.84});
  const bladeL=voice(left,433,-45,0,{q:4.5});
  const bladeR=voice(right,510,-46,0,{q:4});
  const ductL=voice(left,1140,-40,0,{q:.57});
  const ductR=voice(right,1560,-41,0,{q:.53});

  // Service wall coordinates in metres (service.mjs). The tank and P-02
  // sit on opposite sides of the cooling bay, not at the listener's head.
  const units=[];
  function unit(station,x,z) {
    const stereo=pan(air), cover=filter(stereo,'lowpass',1500,0);
    const out=gain(cover,0);
    units.push({station,x,z,stereo,cover,out});
    return out;
  }
  const door=unit(0,-6.27,-4.98), tank=unit(1,-1.28,-4.41);
  const pump=unit(1,1.75,-3.93), board=unit(2,3.67,-4.45);
  voice(door,151,-32,0,{q:.83});
  voice(door,1250,-38,0,{q:.68});
  voice(tank,292,-33,0,{q:1.3});
  voice(tank,2140,-38,0,{q:.85});
  const impeller=gain(pump);
  const motor=voice(impeller,118,-30,0,{q:5.2});
  const fins=voice(impeller,680,-36,0,{q:2.3});
  const vibration=voice(impeller.gain,11,-17);
  voice(board,120,-34,0,{q:13});
  voice(board,529,-36,0,{q:3.2});
  voice(board,2050,-42,0,{q:.88});
  let lastStation, nextRattle=0;
  function serviceWall(state,flow,standby,time) {
    const {patrol,station}=state;
    const tour=station!=null, back=patrol?.occluded;
    const x=tour ? (station-1)*5 : patrol?.x ?? state.player/60;
    const z=tour ? -2.2 : patrol?.z ?? state.lane/60;
    const yaw=patrol?.yaw ?? (tour ? -.24 : 0);
    const sin=Math.sin(yaw), cos=Math.cos(yaw);
    for (const u of units) {
      const dx=u.x-x, dz=u.z-z, distance=Math.max(.5,Math.hypot(dx,dz));
      const behind=dx*sin-dz*cos<0;
      const level=tour ? u.station===station ? 1.05 : .115 :
        1.18/Math.hypot(1,distance/(back ? 2.45 : 1.78));
      const load=u.out===door ? .81+.17*Math.sin(time*.63) :
        (1-.65*standby)*(u.station===1 ? .24+.86*flow : 1);
      set(u.stereo.pan,.9*(dx*cos+dz*sin)/distance,.095);
      set(u.cover.frequency,(tour || back ? 7900 : 1240)*(behind ? .52 : 1),.12);
      set(u.out.gain,level*load,.18);
    }
    set(vibration,12.4*flow,.26);
    set(motor,65+62*flow,.28);
    set(fins,330+412*flow,.34);
    if (station!==lastStation) nextRattle=time+.43;
    lastStation=station;
    if ((tour || back) && time>=nextRattle) {
      const nearest=station ?? (x<-2.5 ? 0 : x<2.5 ? 1 : 2);
      if (nearest===0) {
        voice(door,224,-27,.44,{q:4,to:126});
        voice(door,876,-32,.22,{q:3.7,delay:.072});
      } else if (nearest===1) {
        voice(tank,350,-26,.82,{q:2.2,to:714,shape:release});
        bead(tank,602,-30,.18);
        bead(tank,952,-33,.35);
      } else {
        clack(board,451,-27);
        clack(board,293,-31,.089);
      }
      nextRattle=time+random(3.9,7.1);
    }
  }

  const planar=gain(hall), rackPan=pan(planar), occlusion=filter(rackPan,'lowpass',12000,0);
  const direct=gain(hall,0);
  let binaural;
  try {
    const panner=ctx.createPanner?.();
    if (panner?.positionX) {
      panner.panningModel='HRTF';
      panner.rolloffFactor=0;
      panner.connect(direct);
      occlusion.connect(panner);
      binaural=panner;
    }
  } catch { /* Leave the stereo path live on partial Web Audio implementations. */ }
  const rack=gain(occlusion);
  const fan=gain(rack), spill=gain(rack,0), flame=gain(rack,0), stall=gain(rack,0);
  voice(fan,685,-42,0,{q:2.5});
  voice(fan,1690,-42,0,{q:.55});
  voice(fan,3680,-48,0,{q:.81});
  voice(spill,370,-37,0,{q:1});
  voice(spill,3940,-41,0,{q:.8});
  voice(flame,146,-27,0,{q:.75});
  voice(flame,2130,-35,0,{q:.65});
  voice(stall,815,-37,0,{q:5});
  voice(stall,1670,-39,0,{q:.6});

  const crew=pan(hall), boots=[pan(crew,-.13),pan(crew,.13)];
  const cart=pan(crew,-.2), tyres=gain(cart,0);
  const spray=gain(tyres,0);
  voice(tyres,175,-31,0,{q:1.5});
  voice(tyres,740,-39,0,{q:1.7});
  voice(spray,3420,-34,0,{q:.64});

  const folds=new Float32Array([0,.15,.48,.29,.79,.54,.92,1,.52,.73,.41,.19,.32,.06,0]);
  const intake=new Float32Array([0,.06,.21,.38,.67,.8,.72,.93,1,.91,.89,.72,.41,.26,.08,0]);
  const release=new Float32Array([0,.3,.83,1,.87,.93,.78,.65,.71,.58,.53,.37,.33,.21,.13,.04,0]);
  function fabric(delay=0,level=-31,out=crew) {
    const length=random(.145,.272);
    voice(out,random(620,940),level,length,{q:1.2,shape:folds,to:random(1170,1730),delay});
    voice(out,random(2840,3950),level-3,length*.74,
      {q:1,shape:folds,to:1790,delay:delay+length*random(.26,.5)});
    if (random(0,1)<.42) voice(out,random(1100,1800),level-2,.058,{q:3,delay:delay+length*.87});
  }
  // Two moving breath formants and the softer rush at the lips. Keep
  // the out-breath longer and lower; recover gradually after a stop.
  const breath=gain(crew,.13);
  let effort=0, nextBreath=.6, breathEnd=0;
  function breathe(time,weight) {
    if (effort>.4) nextBreath=Math.min(nextBreath,breathEnd+.52);
    if (time<nextBreath) return;
    const scale=weight*random(.92,1.09);
    const level=-32+random(-1.6,.65);
    const draw=random(.73,1.01)-.21*effort;
    const give=draw*random(1.34,1.71);
    const delay=draw+random(.12,.27);
    voice(breath,660*scale,level-1,draw,{q:3.7,to:1030*scale,shape:intake});
    voice(breath,1910*scale,level-5,draw,{q:4.3,to:1520*scale,shape:intake});
    voice(breath,3540,level-10,draw*.82,{q:1.2,delay:.044,shape:intake});
    voice(breath,668*scale,level,give,{q:3.5,to:441*scale,delay,shape:release});
    voice(breath,1320*scale,level-3,give*.93,{q:4,to:962*scale,delay,shape:release});
    voice(breath,2770,level-8,give*.88,{q:1.4,to:1920,delay:delay+.026,shape:release});
    breathEnd=time+delay+give;
    nextBreath=breathEnd+random(1.32,2.33)-effort;
  }
  function bead(out,hz,level,delay) {
    voice(out,hz,level,.068,{q:6,attack:.002,to:hz*1.42,delay});
    voice(out,hz*1.22,level-1,.083,{attack:.002,to:hz*1.91,delay:delay+.004});
  }
  function tread(out,wet,boot) {
    if (wet<.05) return;
    const level=12*Math.log10(wet)-(boot ? 23 : 31);
    voice(out,random(1250,1940),level,boot ? .17 : .086,
      {q:.75,attack:.009,to:3370,hold:.014});
    bead(out,random(590,1020),level-4,random(.038,.071));
    if (!boot) return;
    voice(out,550,level-1,.14,{q:2.7,to:224,delay:.018});
    voice(out,3770,level-6,.16,{q:.93,to:1810,shape:folds,delay:.037});
    if (wet>.44) bead(out,random(1110,1830),level-6,random(.091,.174));
    voice(out,random(397,519),level-4,.124,{q:4.7,to:1160,delay:random(.16,.23)});
  }
  const sole=[0,0];
  function stride(state,job,fixed,side,weight,pace,late) {
    const p=state.patrol, foot=boots[side], offset=side ? .11 : -.11;
    const yaw=p?.yaw ?? state.heading ?? 0;
    const sin=Math.sin(yaw), cos=Math.cos(yaw);
    const x=(p?.x ?? state.player/60)+offset*cos+(p ? .15*(p.vx??0) : .24*pace*sin);
    const z=(p?.z ?? state.lane/60)+offset*(p ? sin : -sin)+(p ? .15*(p.vz??0) : .24*pace*cos);
    let wet=coolant(job,x,z,fixed);
    for (const past of state.history??[]) wet=Math.max(wet,coolant(past,x,z,true));
    wet=Math.max(wet,p ? sole[side] : clamp(state.wet??0,0,1));
    if (p) sole[side]=Math.max(0,wet-.34);
    const metal=grille(x,z)*(1-.58*wet);
    const pitch=random(.89,1.12)*weight*(side ? 1.04 : .97);
    const load=random(-1.7,.65)-5*(1-pace);
    const toe=Math.max(.01,random(.043,.071)-late);
    voice(foot,154*pitch,load-19-2*wet,.185,{q:1.35,to:89});
    voice(foot,103*pitch,load-24,.17,{q:3.1,to:72,delay:.011});
    voice(foot,random(470,740),load-26,.071,{q:1.7,attack:.002});
    voice(foot,random(890,1330),load-25-5*wet,.13,{q:.82,to:630,delay:toe});
    if (metal>.04) {
      const ring=load+14*Math.log10(metal);
      voice(foot,317*pitch,ring-21,.29,{q:11});
      voice(foot,729*pitch,ring-27,.29,{delay:.006});
      voice(foot,1830*pitch,ring-23,.143,{q:8,delay:toe});
      voice(foot,3550*pitch,ring-27,.089,{q:4,delay:toe+random(.017,.031)});
    } else if (wet<.2 && random(0,1)<.6) {
      voice(foot,random(1280,2040),load-29,.123,{q:1.1,to:910,shape:folds,delay:toe});
    }
    tread(foot,wet*(.64+.36*pace),true);
    fabric(toe+random(.036,.106),load-random(30,34),boots[1-side]);
  }
  function clack(out,hz,level,delay=0) {
    const pitch=hz*random(.93,1.07);
    voice(out,pitch,level,random(.105,.147),{q:2.1,delay});
    voice(out,pitch*3.71,level-12,.17,{delay:delay+.002});
    voice(out,random(2460,3940),level-5,.053,{q:1.1,attack:.001,delay});
    voice(out,pitch*2.28,level-7,.098,{q:4,delay:delay+random(.014,.032)});
  }
  function breaker(on,delay=0,out=rack) {
    clack(out,408,-21,delay);
    clack(out,132,-15,delay+.064);
    voice(out,82,-22,.45,{q:2.2,delay:delay+.07,to:on?120:49});
    voice(out,2100,-25,.095,{q:1.1,delay:delay+.085,to:5600});
  }

  // Let the local equipment answer before the more distant rack banks.
  function restore(type,final) {
    clack(rack,326,-24);
    voice(hall,127,-23,.62,{q:1.65,to:58,attack:.033,delay:.056});
    if (type==='coolant') {
      voice(tank,214,-27,1.28,{q:1.6,attack:.25,to:494,delay:.1});
      voice(rack,663,-29,.72,{q:1.25,to:1940,attack:.14,delay:.11});
      bead(rack,640,-31,.24);
      bead(rack,924,-34,.37);
    } else if (type==='thermal') {
      voice(rack,371,-28,1.25,{q:6,attack:.27,to:682,delay:.04});
      voice(right,1440,-28,1.74,{q:.83,attack:.44,to:596,delay:.079});
    } else {
      voice(hall,187,-27,1.46,{q:2.4,attack:.18,to:86,delay:.068});
      voice(hall,890,-34,1.73,{q:.82,attack:.42,hold:.21,to:1620,delay:.09});
    }
    // A short, struck response to the dry handset's rising fifth.
    voice(row[1],277,-31,1.04,{delay:.043,attack:.012});
    voice(row[2],415.5,-33,.91,{delay:.157,attack:.011});
    if (final) {
      voice(row[0],692,-36,.94,{delay:.245,attack:.027});
      voice(row[3],1108,-37,.79,{delay:.278,attack:.018});
    }
  }

  // Contactor banks close in sequence from the affected end of the aisle.
  // The rotor pitch approaches operating speed as its airflow overtakes it.
  function energize(out,i,power,delay,last) {
    clack(out,(power?165:226)+13*i,last?-20:-22,delay);
    voice(out,490,-28,.134,{q:2.6,delay:delay+.046,to:216});
    const rotor=voice(out,123+7*i,-37,1.58,{q:7,attack:.43,hold:.17,delay:delay+.06});
    rotor?.setTargetAtTime((power?368:465)+i*18,ctx.currentTime+delay+.06,.39);
    voice(out,234,-37,1.75,{q:.78,attack:.65,hold:.26,to:875,delay:delay+.075});
    if (last) voice(out,106,-24,.68,{q:1.8,to:62,delay:delay+.11});
  }
  const row=[-.79,-.28,.28,.79].map(x=>pan(hall,x));
  const transfers=[.14,.42,.66,.86];
  let restoredAt, fromRight, nextTransfer;
  function recovery(state,job,time) {
    const start=state.restoredAt ?? restoredAt ?? time;
    if (restoredAt!==start) {
      restoredAt=start;
      fromRight=Math.abs(state.soundPan)>.12 ? state.soundPan>0 : job.type==='fire';
      nextTransfer=0;
    }
    const age=time-start;
    if (age>=2.7) return 0;
    const power=job.type==='power';
    // Schedule one capped frame ahead, skipping contacts missed while muted.
    while (nextTransfer<row.length && transfers[nextTransfer]<=age+.105) {
      const i=nextTransfer++;
      const delay=transfers[i]-age;
      if (delay<0) continue;
      const out=row[fromRight ? row.length-1-i : i];
      energize(out,i,power,delay,i===row.length-1);
    }
    return clamp((2.65-age)/2.4,0,1);
  }

  function createIsland() {
    const bus=gain(roomBus,0);
    const machines=gain(bus);
    const sectors=[-.6,0,.6].map(x=>pan(machines,x));
    const [water,panel,air]=sectors;
    const cell=gain(panel), engine=gain(pan(machines,-.09),0), exhaust=gain(engine);
    voice(water,440,-42,0,{q:.58});
    voice(air,1290,-43,0,{q:.52});
    voice(cell,217,-42,0,{q:2});
    voice(cell,1460,-47,0,{q:7});
    const shaft=voice(engine,60,-39), winding=voice(engine,120,-42,0,{q:10});
    const cam=voice(exhaust.gain,5,-9);
    const caseBand=voice(exhaust,125,-33,0,{q:1.5});
    const stator=voice(engine,360,-40,0,{q:11});
    const pump=gain(water,0), blower=gain(air,0);
    voice(pump,172,-35,0,{q:2.2});
    voice(pump,570,-40,0,{q:.7});
    const blades=voice(blower,472,-35,0,{q:6});
    voice(blower,1690,-38,0,{q:.62});
    const racks=sectors.map((sector,i)=>{
      const rack=gain(sector,0);
      voice(rack,680+144*i,-37,0,{q:.76});
      return rack;
    });

    // Read the governor, not just the switch positions. Inrush depresses
    // voltage first, then RPM. A rejected tie leaves the other motors live.
    function drive(g={}) {
      const hz=g.frequency??0, volts=(g.voltage??0)/480;
      const surge=clamp((g.surge??0)/56,0,1.2);
      const idle=g.spin==null;
      set(cell.gain,g.bypass ? .85+surge : idle ? .96 : .14);
      set(engine.gain,idle ? 0 : .28+.38*hz/60+.25*g.power+.35*surge,idle ? .008 : .085);
      set(shaft,hz);
      set(winding,hz*2);
      set(cam,Math.max(4,hz/2));
      set(caseBand,52+hz*1.3);
      set(stator,Math.max(60,hz*6));
      set(pump.gain,g.ties?.[0] ? volts : 0,idle ? .008 : .16);
      set(blower.gain,g.ties?.[1] ? volts : 0,idle ? .008 : .36);
      set(blades,Math.max(105,hz*7.9),.16);
      racks.forEach((rack,i)=>set(rack.gain,i<g.banks ? volts : 0,idle ? .008 : .22));
    }

    const contactors=gain(bus,db(2));
    const sweep=[-.93,-.58,0,.58,.93].map(x=>pan(contactors,x));
    const pressure=pan(bus);
    function reset() {
      machines.gain.cancelScheduledValues(ctx.currentTime);
      set(machines.gain,1,.012);
    }
    function sync(staged) {
      // Follow the 2.12-second bridge light. Give the crossing pressure
      // wave room, then let the hall take over at the final contact.
      const now=ctx.currentTime;
      machines.gain.setValueAtTime(1,now);
      machines.gain.linearRampToValueAtTime(.56,now+.061);
      machines.gain.setValueAtTime(.56,now+2.08);
      machines.gain.linearRampToValueAtTime(1,now+2.38);
      pressure.pan.cancelScheduledValues(now);
      pressure.pan.setValueAtTime(-.94,now);
      pressure.pan.linearRampToValueAtTime(.94,now+2.12);
      voice(pressure,314,-33,2.25,{q:.94,attack:.26,hold:1.7,to:790});
      clack(panel,148,-19);
      const delays=[.07,.46,.98,1.51,1.97];
      sweep.forEach((out,i)=>energize(out,i,staged,delays[i],i===sweep.length-1));
      voice(water,114,-34,1.16,{to:120,attack:.31,hold:.42});
      voice(air,126,-34,1.16,{to:120,attack:.31,hold:.42});
      clack(sweep[2],207,-21,2.12);
      voice(sweep[2],133,-26,.61,{q:1.15,to:63,delay:2.13});
    }

    function action(g,id) {
      if (g.phase==='tripped'||g.phase==='locked') {
        breaker(false,0,panel);
        voice(panel,694,-27,.18,{q:4,to:196,delay:.107});
        clack(panel,266,-25,.17);
      } else if (g.phase==='stable') {
        if (id==='sync') sync(g.route==='staged');
      } else if (id==='A'||id==='B'||id==='C') {
        const i='ABC'.indexOf(id);
        clack(sectors[i],g.isolated[i]?454:281,-25);
        voice(panel,1430,-30,.093,{to:1180,delay:.035,hold:.014});
        for (let n=0;n<(g.echoes?.[i]??i);n++) {
          voice(sectors[i],1340,-31-3*n,.134,{to:1100,delay:.19+n*.155,hold:.021});
        }
      } else if (id==='start') {
        clack(panel,183,-20);
        for (const delay of [.074,.235,.36]) voice(panel,129,-23,.16,{q:1.4,to:66,delay});
        voice(panel,305,-29,.72,{q:4,to:725,attack:.19,delay:.043});
      } else if (id==='pump') {
        clack(water,181,-20);
        voice(water,211,-23,.58,{q:1.3,to:83,delay:.045});
        voice(water,425,-29,1.04,{q:.68,attack:.21,to:814});
      } else if (id==='fan') {
        clack(air,284,-21);
        voice(air,139,-31,1.2,{q:8,to:488,attack:.53});
        voice(air,352,-32,1.38,{q:.73,to:1640,attack:.65});
      } else if (id==='all') {
        breaker(true,0,panel);
      } else if (g.banks && id==='bank'+g.banks) {
        const sector=sectors[g.banks-1];
        clack(sector,281+36*g.banks,-22);
        voice(sector,730,-29,.68,{q:2,to:1930,attack:.14,delay:.052});
      } else if (id==='bypass'||id==='release') {
        clack(panel,397,-22);
        voice(panel,925,-31,.42,{q:9,to:g.bypass?1770:410,attack:.09});
      } else if (id==='reset') {
        clack(panel,382,-22);
        clack(panel,187,-25,.074);
      } else if (id==='wait') clack(panel,515,-30);
    }
    return {bus,drive,action,reset};
  }

  function createWatch() {
    const bus=gain(roomBus,0);
    const loops=[];
    const layer=(out,hz,level,q,buffer)=>voice(out,hz,level,0,{q,buffer,loops});
    function leave() {
      for (const source of loops) {
        if (source.playbackRate) flutter.disconnect(source.playbackRate);
        source.stop(ctx.currentTime+.027);
      }
    }
    const west=pan(bus,-.9), east=pan(bus,.86), panel=pan(bus,.42);
    const glass=gain(west,0), roof=gain(bus,0);
    const sheets=[pan(roof,-.42),pan(roof,.78)];
    // Hundreds of short impacts per second without a node per raindrop.
    // Offset, filter and vary the speed separately on glass and sheet metal.
    const buffer=ctx.createBuffer(1,samples.length,rate), rain=buffer.getChannelData(0);
    for (let i=0;i<rain.length;i+=Math.ceil(random(.001,.019)*rate)) {
      const decay=Math.exp(-1/(random(.0008,.005)*rate));
      for (let j=i,v=random(.14,1)**2;j<rain.length && v>.01;j++,v*=decay) rain[j]+=samples[j]*v;
    }
    layer(glass,2940,-25,1.4,buffer);
    layer(glass,1530,-39,.58);
    sheets.forEach((out,i)=>{
      layer(out,740+192*i,-25,3.3,buffer);
      layer(out,3720+610*i,-28,.81,buffer);
      layer(out,360+65*i,-40,.74);
    });
    let nextDrop=0;
    function weather(intensity) {
      const t=ctx.currentTime;
      const gust=1+.23*Math.sin(.81*t)+.14*Math.sin(2.14*t+.86);
      set(glass.gain,intensity*gust,.12);
      set(roof.gain,intensity*(1.55-.6*gust),.36);
      if (t<nextDrop) return;
      const pane=random(0,1)<.42, out=pane ? glass : sheets[random(0,1)<.5?0:1];
      const hz=pane ? random(1650,3070) : random(590,1190);
      voice(out,hz,random(-31,-22),random(.055,.13),{q:pane?4:12,attack:.001});
      voice(out,hz*1.57,-30,.069,{q:2.4,attack:.001,delay:random(.004,.017)});
      nextDrop=t+random(.035,.25)/(.21+intensity);
    }

    // One pressure front per outage, never the smaller warning flash.
    // The panes answer first; the long low roll crosses to the far wall.
    const roll=new Float32Array([0,.82,1,.63,.85,.71,.49,.62,.42,.33,.42,.23,.19,.1,.12,.05,0]);
    function thunder() {
      const delay=random(.46,.76), pitch=random(.88,1.09);
      voice(west,253*pitch,-19,.46,{q:.95,attack:.009,to:86,delay});
      voice(west,1380,-24,.21,{q:.71,attack:.004,to:440,delay:delay+.008});
      voice(bus,95*pitch,-19,.98,{q:1.14,attack:.038,hold:.064,to:50,delay:delay+.061});
      voice(west,126*pitch,-22,2.37,{q:.82,shape:roll,to:53,delay:delay+.043});
      voice(east,168*pitch,-23,2.81,{q:.68,shape:roll,to:62,delay:delay+.19});
      for (const [offset,level] of [[.062,-21],[.113,-23],[.18,-26],[.29,-31]]) {
        const hit=delay+offset*random(.91,1.08);
        voice(west,random(291,330),level,.148,{q:9,delay:hit});
        voice(west,random(1300,1780),level-1,.081,{q:3,delay:hit,attack:.001});
      }
    }

    const utility=gain(panel,0), cell=gain(panel,0);
    layer(utility,132,-35,4.6);
    layer(utility,815,-42,.91);
    const inverter=layer(cell,588,-36,5.4);
    layer(cell,1740,-42,.92);
    const wheel=gain(pan(bus,-.19),0), casing=gain(wheel);
    const shaft=layer(casing.gain,32,-14);
    const bearing=layer(casing,158,-33,2.3);
    const rim=layer(wheel,612,-32,19);
    const mesh=layer(wheel,1331,-39,15);
    const cooling=gain(pan(bus,-.57),0);
    layer(cooling,226,-35,1.27);
    const intake=layer(cooling,1170,-38,.69);
    const sectors=[-.72,0,.72].map(x=>pan(bus,x));
    const fans=sectors.map((out,i)=>{
      const fan=gain(out,0);
      layer(fan,267+55*i,-41,1.1);
      const air=layer(fan,1260+225*i,-41,.59);
      return {fan,air};
    });

    function transition(s) {
      switch (s.phase) {
        case 'warning':
          clack(panel,364,-25);
          voice(panel,414,-31,.28,{delay:.07,hold:.018});
          break;
        case 'decision':
          clack(panel,613,-27);
          voice(panel,621,-31,.32,{delay:.036,hold:.022});
          break;
        case 'outage':
          breaker(false,0,panel);
          voice(panel,220,-23,.83,{q:3.7,to:52,delay:.082,hold:.08});
          for (const [i,live] of s.live.entries()) {
            if (!live) clack(sectors[i],181,-19,.21);
          }
          if (s.plan.id==='cool') voice(cooling,253,-28,1.13,{q:1.8,to:818,attack:.29});
          thunder();
          break;
        case 'recovery':
          breaker(true,0,panel);
          sectors.forEach((out,i)=>energize(out,i,true,.22+i*.29,i===2));
          break;
        case 'won':
          clack(panel,287,-24);
          sectors.forEach((out,i)=>voice(out,[277,415,554][i],-29,1.27,{attack:.014,delay:.08+.123*i}));
          voice(east,831,-34,1.42,{attack:.025,delay:.42});
          break;
        case 'lost':
          if (!s.power) {
            sectors.forEach((out,i)=>clack(out,181+26*i,-21,.077*i));
            voice(bus,s.charge?1740:446,-25,1.21,{q:1.6,to:107,hold:.12,delay:.16});
          }
          voice(panel,311,-28,.34,{delay:.28});
          voice(panel,185,-27,.76,{delay:.45});
          break;
      }
    }

    let phase, onCell;
    function drive(s,action) {
      const cut=s.phase==='outage', battery=cut && !s.flywheel;
      const ended=s.phase==='won' || s.phase==='lost';
      // Commands and the next frame see the same mutable simulation. Compare
      // edges, not the status text; don't replay missed edges after a mute.
      if (phase!==s.phase && (phase || action)) transition(s);
      if (battery && phase && !onCell) {
        clack(panel,238,-20);
        clack(panel,513,-26,.097);
        voice(panel,339,-27,.38,{q:6,to:702,delay:.077,attack:.035});
      }
      const tau=phase ? .21 : .009;
      phase=s.phase;
      onCell=battery;
      weather(s.rain*(ended?.5:1));
      const live=ended ? s.power*.61 : 1;
      const speed=Math.sqrt(s.flywheel/100);
      set(utility.gain,live*s.power**3,.042);
      set(wheel.gain,live*Math.sqrt(speed)*(cut ? 1.24 : s.phase==='recovery' ? .82 : .23),.079);
      set(shaft,5+27*speed,.086);
      set(bearing,51+107*speed,.086);
      set(rim,85+527*speed,.056);
      set(mesh,147+1184*speed,.063);
      set(cell.gain,battery ? 1 : 0,.065);
      set(inverter,433+155*s.charge/100,tau);
      const cool=s.plan?.id==='cool', heat=clamp((s.temp-22)/18,0,1);
      const flow=cut ? cool ? 1.27 : .14 : s.phase==='recovery' ? 1 : .58;
      const rpm=(cut ? cool ? 1.16 : .69 : .82)+heat*.54;
      set(cooling.gain,live*flow,tau);
      set(intake,630+790*flow,tau);
      fans.forEach(({fan,air},i)=>{
        set(fan.gain,s.live[i]*live*rpm,tau);
        set(air,(1260+225*i)*rpm,tau);
      });
    }
    return {bus,drive,leave,reset(){phase=undefined}};
  }

  let island, watch, onGrid=false, lastGridEvent=0, currentStorm=null, stormTime=0;
  function selectMode(state,skip=false) {
    const active=state.phase==='grid';
    const storm=state.phase==='storm' ? state.storm : null;
    // A skipped front takes its scheduled thunder and contacts with it.
    const restart=active && (state.grid?.event??0)<lastGridEvent ||
      storm && currentStorm && (storm!==currentStorm || storm.time<stormTime || skip && storm.time>stormTime);
    if (storm) stormTime=storm.time;
    if (active===onGrid && storm===currentStorm && !restart) return;
    if (active) {
      island??=createIsland();
      space(.9,3900);
    }
    if (storm) {
      watch??=createWatch();
      watch.reset();
      space(.76,4660);
    }
    fade(hall.gain,!active && !storm);
    if (island) fade(island.bus.gain,active && !restart);
    if (watch) fade(watch.bus.gain,storm && !restart);
    if (currentStorm && !storm) {
      watch.leave();
      watch=undefined;
    }
    if (onGrid) island.reset();
    if (onGrid || currentStorm) {
      for (const source of playing) source.stop(ctx.currentTime+.027);
    }
    if (restart) (active?island:watch).bus.gain.linearRampToValueAtTime(1,ctx.currentTime+.061);
    currentStorm=storm;
    onGrid=active;
    for (const channel of [spill,flame,stall,tyres]) set(channel.gain,0,.01);
    lastGridEvent=nextMix=0;
    previousFault=previousBeat=restoredAt=undefined;
    pushing=false;
    effort=nextBreath=breathEnd=0;
    sole.fill(0);
  }

  // Contact, load, release. Drive the material sounds from the same work
  // progress as the hands, not an assumed animation duration.
  function tool(job,beat,delay=0) {
    const reverse=beat===1;
    if (beat===2) fabric(delay+.057,-33);
    switch (job.solution) {
      case 'Close valve':
        voice(rack,random(307,424),-25,.32,{q:7,attack:.043,to:reverse?540:177,delay});
        for (const t of [0,.034,.066]) voice(rack,random(960,1370),-27,.065,{q:4,delay:delay+t});
        clack(rack,460,reverse?-25:-22,delay+.085);
        if (beat===2) clack(rack,143,-18,delay+.14);
        break;
      case 'Fit seal':
        if (job.alternate && beat<2) {
          clack(rack,384,-23,delay);
          voice(rack,960,-29,.23,{q:4.6,to:543,shape:folds,delay:delay+.023});
        } else if (!beat) {
          voice(rack,1150,-24,.43,{q:6,to:408,attack:.085,delay});
          voice(rack,247,-26,.126,{q:1.6,delay:delay+.139});
        } else if (beat===1) voice(rack,760,-27,.31,{q:2.4,to:1420,shape:folds,delay});
        else {
          clack(rack,215,-17,delay);
          voice(rack,3690,-29,.25,{q:.75,to:1750,delay});
        }
        break;
      case 'Clear vent':
        voice(rack,reverse?3220:1180,-24,.265,{q:.82,shape:folds,to:reverse?1080:3050,delay});
        if (job.alternate && !reverse) clack(rack,374,-23,delay+.18);
        for (let j=0;j<4;j++) voice(rack,random(528,802),-25,.066,{q:2.6,delay:delay+j*.038});
        break;
      case 'Spin up fan':
        if (beat) break;
        clack(rack,292,-19,delay);
        voice(rack,113,-32,1.16,{q:10,to:536,attack:.55,delay});
        voice(rack,245,-30,1.3,{q:.7,to:1230,attack:.56,delay});
        break;
      case 'Use backup':
        if (!beat) clack(rack,256,-25,delay);
        if (beat===1) {
          voice(rack,296,-25,.16,{q:3.2,to:675,shape:folds,delay});
          breaker(true,delay+.063);
        }
        break;
      case 'Boot switch':
        if (!beat) {
          clack(rack,624,-23,delay);
          clack(rack,405,-26,delay+.095);
        } else if (beat===1) voice(rack,3100,-31,.25,{q:4,delay});
        else clack(rack,574,-29,delay);
        break;
      case 'Isolate rack':
        if (!beat) clack(crew,582,-25,delay);
        if (beat===1) breaker(false,delay);
        break;
      case 'Suppress':
        if (!beat) clack(crew,460,-22,delay);
        if (beat!==1) break;
        clack(rack,162,-17,delay);
        voice(rack,3160,-19,1.26,{q:.6,to:760,attack:.05,hold:.39,delay:delay+.02});
        voice(rack,425,-21,1.1,{q:.85,to:167,attack:.095,delay:delay+.02});
        voice(crew,1860,-31,.72,{q:1.7,to:773,delay:delay+.29,shape:release});
        break;
    }
  }

  let stroke=0;
  function play(event,state={},job={}) {
    if (state.phase) selectMode(state,event==='storm:skip');
    if (event.startsWith('storm:')) {
      if (currentStorm) watch.drive(currentStorm,event.slice(6));
      nextMix=0;
      return;
    }
    if (event.startsWith('grid:')) {
      const g=state.grid;
      if (!onGrid || !g || !g.event || g.event===lastGridEvent) return;
      lastGridEvent=g.event;
      island.action(g,event.slice(5));
      nextMix=0;
      return;
    }
    const pip=(hz,delay=0,length=.14)=>voice(ui,hz,-26,length,{delay,attack:.006,hold:.013});
    switch (event) {
      case 'on': pip(554); pip(831,.086); break;
      case 'dispatch':
        voice(ui,1620,-25,.19,{q:1.8});
        pip(659,.025); pip(988,.112); break;
      case 'menu': clack(ui,485,-26); break;
      case 'detent':
        clack(crew,random(298,347),-31);
        voice(crew,random(1400,1980),-35,.048,{q:3,to:2310,delay:.018});
        break;
      case 'splash':
        voice(rack,random(1400,2400),-24,.16,{q:.64,to:3600,attack:.007});
        bead(rack,random(650,970),-25,.013);
        bead(rack,random(1330,1610),-31,.088);
        break;
      case 'walk': fabric(); break;
      case 'repair':
        pip(state.step?988:659);
        if (!state.step && !state.reduced) {
          fabric(.076);
          voice(crew,random(160,222),-24,.18,{q:1.8,to:89,delay:.31});
          if (job.type==='coolant') tread(crew,.61,true);
        }
        break;
      case 'work':
        fabric();
        stroke=0;
        if (state.reduced) for (let i=0;i<3;i++) tool(job,i,.02+.1*i);
        break;
      case 'scan':
        voice(ui,state.scan?510:1320,-27,.34,{to:state.scan?1320:510,attack:.05,hold:.05});
        voice(ui,2740,-30,.2,{q:2.8,to:740});
        break;
      case 'sample':
        voice(ui,1670,-27,.09,{to:906,hold:.018});
        voice(rack,3120,-30,.11,{q:3.7,to:1470,delay:.054});
        voice(ui,698,-25,.17,{attack:.009,hold:.024,delay:.1+.01*Math.min(5,state.soundDistance??1)});
        break;
      case 'precision': pip(831); pip(1108,.072); break;
      case 'wrong': case 'miss': pip(311); pip(event==='miss'?207:247,.092); break;
      case 'clear': case 'done':
        restore(job.type,event==='done');
        pip(554,0,.23); pip(831,.118,.28);
        if (event==='done') pip(1108,.234,.39);
        break;
      case 'lost': pip(370); pip(277,.11); pip(185,.22,.4); break;
    }
  }

  function detail(type,step) {
    if (type==='coolant' && !step) {
      const hz=random(510,1050), level=random(-33,-26);
      voice(spill,random(1460,3130),level,.096,{q:.84,to:4280});
      bead(spill,hz,level,.008);
      if (random(0,1)<.57) bead(spill,hz*1.45,level-3,random(.045,.114));
      return random(.23,.83);
    }
    if (type==='fire') {
      voice(flame,random(960,4250),random(-30,-19),random(.028,.098),{q:1.3});
      if (random(0,1)<.3) voice(flame,260,-22,.083,{q:2,delay:.018});
      return random(.038,.26);
    }
    if (type==='thermal') {
      voice(stall,427,-27,.33,{q:12,to:227,attack:.06});
      return random(.72,1.5);
    }
    if (type==='power' && !step) {
      voice(rack,3470,-31,.14,{q:1.6,to:1230});
      voice(rack,120,-32,.24,{delay:.035});
    }
    return random(1.3,2.9);
  }

  const serviceRooms=[[.09,1750],[.92,5900],[.56,3750]];
  let nextDetail=0, nextMix=0, previousTime=0;
  let previousFault, previousBeat, previousTurn=0, previousProgress=0, pushing=false;
  function update(state,job,time,dt) {
    const {phase,step,cycle=0,progress=0}=state;
    selectMode(state);
    if (currentStorm) {
      if (time>=nextMix || time<previousTime) {
        watch.drive(currentStorm);
        nextMix=time+1/30;
      }
      previousTime=time;
      return;
    }
    if (onGrid) {
      if (time>=nextMix || time<previousTime) {
        island.drive(state.grid);
        nextMix=time+1/30;
      }
      previousTime=time;
      lastGridEvent=state.grid?.event??0;
      return;
    }
    const fixed=phase==='clear' || phase==='done' || state.survey && state.history?.at(-1)?.bay===job.bay;
    const type=fixed ? null : job.type;
    const walking=phase==='walk' && (!state.reduced || !!state.patrol);
    const rolling=walking && state.route==='cart' && !state.collecting;
    const wet=state.patrol ? 0 : clamp(state.wet??0,0,1);
    const weight=(state.patrol ? !state.ponytail : state.ponytail) ? 1.04 : .93;
    if (time<previousTime) {
      nextDetail=effort=breathEnd=nextBreath=nextMix=0;
      previousBeat=undefined;
      sole.fill(0);
    }
    if (!state.patrol && (sole[0]||sole[1])) sole.fill(0);
    const restoring=fixed && (job.type==='power' || job.type==='fire');
    if (!restoring) restoredAt=null;
    const coast=restoring ? recovery(state,job,time) : 0;
    previousTime=time;
    if (type!==previousFault) {
      if (type==='power' && !step) {
        breaker(false);
        voice(hall,253,-25,1.35,{q:4.8,to:49,attack:.03,hold:.16});
      }
      nextDetail=time+.13;
      nextMix=0;
      previousFault=type;
    }
    if (type && time>=nextDetail) nextDetail=time+detail(type,step);
    if (phase==='work' && !state.reduced) {
      const reached=progress>=.7 ? 3 : progress>=.45 ? 2 : progress>=.2 ? 1 : 0;
      if (reached>stroke) tool(job,reached-1);
      stroke=reached;
    } else stroke=0;

    // Match rig.walkFoot's .26 cycle offset. Compensate for the fraction
    // of the frame since heel contact when placing toe and fabric sounds.
    const beat=cycle/Math.PI+2*.26;
    const advance=beat-(previousBeat??beat);
    const pace=clamp(state.speed ?? advance*Math.PI/(7.5*dt || 1),0,1);
    const exertion=walking ? .51+.49*pace : phase==='work' && progress>previousProgress ? .91 : 0;
    effort+=(exertion-effort)*(1-Math.exp(-dt*(exertion>effort ? 3.2 : .53)));
    previousProgress=progress;
    if (state.station==null) breathe(time,weight);
    const foot=Math.floor(beat);
    if (walking && dt>0 && advance>0 && advance<1 && foot>Math.floor(previousBeat)) {
      stride(state,job,fixed,foot%2,weight,pace,dt*(beat-foot)/advance);
    }
    previousBeat=walking ? beat : undefined;
    // The 57 mm castors only turn after pickup.
    const axle=(state.distance ?? cycle*82/(2*Math.PI))/(60*.057);
    const turn=Math.floor(axle/(2*Math.PI));
    if (rolling!==pushing) {
      clack(cart,216,-23);
      nextMix=0;
    } else if (rolling && turn>previousTurn) {
      tread(cart,wet*pace,false);
      voice(cart,random(187,241),-29,.083,{q:1.7});
      if (turn%2===0) clack(cart,random(285,341),-28,random(.014,.04));
      if (random(0,1)<.35) voice(cart,random(780,1020),-31,.087,{q:5,to:633,delay:.053});
    }
    previousTurn=turn;
    pushing=rolling;

    if (time<nextMix) return;
    nextMix=time+1/30;
    const dx=job.bay*.8+.4-(state.patrol?.x ?? state.player/60), dz=state.patrol?.z ?? state.lane/60;
    const distance=state.soundDistance ?? Math.hypot(dx,dz);
    const direction=clamp(state.soundPan ?? (dx+dz)/4,-1,1);
    const blocked=state.patrol?.occluded || state.station!=null || (state.inspect!=null && state.inspect!==job.bay);
    const rear=state.patrol?.front<0;
    set(rackPan.pan,direction*(1-.25*direction*direction));
    if(binaural) {
      const height={coolant:.46,thermal:1.48,power:1.18,fire:.94}[job.type]??1;
      const depth=state.patrol?.front??.93;
      set(binaural.positionX,direction*distance,.039);
      set(binaural.positionY,height-1.605,.039);
      set(binaural.positionZ,-depth*distance,.039);
      set(planar.gain,state.patrol ? .31 : 1);
      set(direct.gain,state.patrol ? .98 : 0);
    }
    set(occlusion.frequency,blocked?940:(rear?7220:15000)/(1+.18*distance));
    const presence=state.station!=null ? .065 : blocked ? .33 : state.patrol && type ? 1.11 : 1;
    set(rack.gain,presence/Math.hypot(1,distance/3.7));
    set(crew.pan,state.patrol ? 0 : -.24*direction);
    set(breath.gain,state.station==null ? db(15*(effort-1)-(fixed&&!walking ? 5 : 0)) : 0,.085);
    set(cart.pan,clamp((state.offset?.[0] ?? -42)/180,-.42,.42));
    set(tyres.gain,rolling?pace*(.92+.16*Math.cos(axle)):0,.026);
    set(spray.gain,wet,.05);

    const work=phase==='work' ? clamp((progress-.3)*2.1,0,1) : 0;
    const isolated=step ? 1 : work, repaired=step ? work : 0;
    const strain=1+.24*(state.pressure??0)+.18*(state.shock??0);
    const standby=type==='power' ? 1-.48*isolated : type==='fire' ? .16+.36*isolated : .52*coast;
    const speed=1-.64*standby;
    const focus=state.scan || (phase==='work' && state.precision);
    if (state.station!=null) space(...serviceRooms[state.station]);
    else if (state.patrol?.occluded) space(.81,4520);
    else if (phase==='work'||state.inspect!=null) space(.12,2840);
    else space(clamp(.14+.11*dz+.38*coast,.14,.85),5240);
    const flow=type==='coolant' ? step ? .68 : .4-.21*(state.pressure??0) : .87;
    serviceWall(state,flow,standby,time);
    set(air.gain,focus ? .57 : phase==='work' ? .72 : 1-.13*effort,.12);
    // On Floor the exhaust washes over the listener, then gives way to
    // the localised fault as they close in on a cabinet.
    const wash=state.patrol ? clamp(.53+.225*distance,.72,1.39) : 1;
    set(banks.gain,(1-.9*standby)*(state.station!=null ? .28 : state.patrol?.occluded ? .64 : wash),.24);
    set(bladeL,speed*(433+11*Math.sin(.89*time)),.32);
    set(bladeR,speed*(510+14*Math.sin(.71*time)),.32);
    set(ductL,speed*(1140+146*Math.sin(1.23*time)),.31);
    set(ductR,speed*(1560+178*Math.sin(1.56*time)),.33);
    set(fan.gain,type==='thermal' ? repaired : type==='fire' ? 0 : 1-standby,.23);
    set(spill.gain,type==='coolant' ? strain*(1-isolated) : 0);
    set(stall.gain,type==='thermal' ? strain*(1-.6*isolated)*(1-repaired) : 0);
    const flicker=1+.21*Math.sin(time*7.7)+.17*Math.sin(time*13.2);
    set(flame.gain,type==='fire' ? strain*flicker*(1-.45*isolated)*(1-repaired) : 0);
  }

  let suspend;
  function gate(open,discard) {
    clearTimeout(suspend);
    const waiting=ctx.sinkId?.type==='none';
    if (open && waiting) return;
    const now=ctx.currentTime;
    fade(master.gain,open);
    if (discard) {
      island?.reset();
      watch?.reset();
      for (const source of playing) source.stop(waiting ? now : now+.027);
      stroke=3;
      previousBeat=undefined;
      pushing=false;
      effort=nextBreath=breathEnd=0;
      sole.fill(0);
      tyres.gain.setTargetAtTime(0,now,.01);
      nextMix=0;
    }
    if (open) ctx.resume().catch(()=>{});
    else suspend=setTimeout(()=>ctx.suspend().catch(()=>{}),60);
  }
  return {play,update,gate};
}
