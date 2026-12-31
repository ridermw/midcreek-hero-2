import { pickup } from './spill.mjs';
import { leakage, loopFlow } from './cascade.mjs';
import { valveStops, valveStroke } from './drive.mjs';
import { frontWeather, gridDown, supplyLevel } from './squall.mjs';
import { createWorkshop } from './workshop/sound.mjs';
export { workshopCredits } from './workshop/NOTICE.mjs';

const db = level => 10 ** (level/20);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
let scene, enabled=false, paused=false, focused=true;
let musicLevel=1, effectsLevel=1;
const audible=()=>enabled&&!paused&&focused;

export function setMix(music,effects) {
  if (Number.isFinite(music)) musicLevel=clamp(music,0,1);
  if (Number.isFinite(effects)) effectsLevel=clamp(effects,0,1);
  scene?.setMix(musicLevel,effectsLevel);
}

function focusSound(value) {
  focused=value;
  if (enabled&&!paused) scene.gate(focused,false);
}
globalThis.addEventListener?.('blur',()=>focusSound(false));
globalThis.addEventListener?.('focus',()=>focusSound(true));

function ramp(start,end,value) {
  const t=clamp((value-start)/(end-start),0,1);
  return t*t*(3-2*t);
}

// Read the same parcels as jet.mjs without advancing them. No parcel
// can reach the floor before a free fall from the 460 mm union.
function floorSpeed({head,hz}) {
  let y=.46;
  for(let i=Math.floor(hz*Math.sqrt(.46/4.905));i<head.length;i++) {
    const age=i/hz, next=.46+age*(.44*head[i]-4.905*age);
    if(next<=0)return head[i-1]+(head[i]-head[i-1])*y/(y-next);
    y=next;
  }
  return 0;
}

// Match the alternating 600 mm vents in surfaces.tileMap. The slotted
// panel also flexes under a boot on the lip of the neighbouring tile.
function grille(x,z) {
  if (Math.floor(x/.6)%2) return 0;
  const row=z-4.8*Math.floor(z/4.8);
  return clamp((1.2-row)/.6,0,1);
}

function waterAt(state,job,x,z,fixed) {
  if (!state.aisle) return pickup(state,job,x,z,fixed);
  const leak=state.aisle.tickets.coolant;
  return leak ? pickup({jobErrors:leak.errors},{type:'coolant',bay:0},x,z,leak.done) : 0;
}

// Sweep the four fork centres from rig.mjs over the 600 mm floor seams.
function crossing(previous,x,z,yaw) {
  const c=Math.cos(yaw), s=Math.sin(yaw), a=Math.cos(previous.yaw), b=Math.sin(previous.yaw);
  for (const u of [-.212,.212]) for (const v of [-.27,.27]) {
    if (Math.floor((previous.x+u*a+v*b)/.6)!==Math.floor((x+u*c+v*s)/.6) ||
        Math.floor((previous.z-u*b+v*a)/.6)!==Math.floor((z-u*s+v*c)/.6)) return true;
  }
  return false;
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
        if (audible()) next.gate(true,false);
      },()=>{
        // A browser may support the silent sink but reject output switching.
        context.close().catch(()=>{});
        scene=enabled ? openScene(Audio,false) : undefined;
        if (!scene) enabled=false;
        else {
          scene.gate(audible(),false);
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
  scene.gate(audible(),!enabled);
  if (enabled) cue('on');
  return enabled;
}

export function pauseSound(value) {
  if (paused===value) return;
  paused=value;
  if (enabled) scene.gate(audible(),false);
}

export function changeShift(state) {
  if(scene)scene.changeShift(state);
}

export function updateSound(state,job,time,dt) {
  if (audible()) scene.update(state,job,time,dt);
}

export function cue(event,state,job) {
  if (audible()) scene.play(event,state,job);
}

export function createScene(ctx,output=ctx.destination) {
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

  const master=gain(output,0);
  // Linear below -3 dBFS; leave headroom even for overlapping transients.
  const guard=ctx.createWaveShaper();
  guard.curve=Float32Array.from({length:1025},(_,i)=>{
    const x=i/512-1;
    return Math.abs(x)<=.7 ? x : Math.sign(x)*(.7+.18*Math.tanh((Math.abs(x)-.7)/.18));
  });
  guard.connect(master);
  const sum=filter(gain(guard,db(4.5)),'highpass',28,0);
  // Match the room's input trim on the dry stems without adding hall reverb.
  const trim=db(4), mix=gain(sum,effectsLevel), music=gain(sum,trim*musicLevel);
  const ui=gain(mix,db(-2));
  const roomBus=gain(mix,trim), hall=gain(roomBus);
  const set=(param,value,tau=.055)=>param.setTargetAtTime(value,ctx.currentTime,tau);
  function setMix(musicValue,effectsValue) {
    set(music.gain,trim*clamp(musicValue,0,1),.014);
    set(mix.gain,clamp(effectsValue,0,1),.014);
  }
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

  // A wall image carries the machine's own transients before the direct
  // path is muffled. Fixed taps avoid pitching a return as the head turns.
  function reflection(source,out,seconds) {
    const image=pan(out), surface=filter(image,'lowpass',2600,0);
    const path=ctx.createDelay(.08);
    path.delayTime.value=seconds;
    path.connect(surface);
    const send=gain(path,0);
    source.connect(send);
    return (side,level,hz)=>{
      set(image.pan,side,.072);
      set(send.gain,level,.105);
      set(surface.frequency,hz,.13);
    };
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

  const equipment=gain(hall), air=gain(equipment), banks=gain(air);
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
  const westWall=-7.62, eastWall=9.59;
  const units=[];
  function unit(station,x,z) {
    const stereo=pan(air), cover=filter(stereo,'lowpass',1500,0);
    const out=gain(cover,0);
    const wall=x<1 ? westWall : eastWall;
    const image=2*wall-x;
    const bounce=reflection(out,air,2*Math.abs(wall-x)/343);
    units.push({station,x,z,stereo,cover,out,image,bounce});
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
  function serviceWall(state,flow,standby,time,x,z,yaw,hero) {
    const {patrol,station}=state;
    const tour=station!=null, back=(patrol??hero)?.occluded;
    if (tour) {
      x=(station-1)*5;
      z=-2.2;
    }
    const sin=Math.sin(yaw), cos=Math.cos(yaw);
    for (const u of units) {
      const dx=u.x-x, dz=u.z-z, distance=Math.max(.5,Math.hypot(dx,dz));
      const behind=dx*sin-dz*cos<0;
      // Intersect the sightline with row B. The pump remains screened
      // longer than the door as the listener rounds the west end.
      const cross=x+dx*clamp((z+.61)/-dz,0,1);
      const screen=ramp(-1.31,-.37,z)*ramp(-5.11,-4.45,cross)*(1-ramp(7.65,8.32,cross));
      const image=u.image-x, span=Math.hypot(image,dz);
      const level=tour ? u.station===station ? 1.05 : .115 :
        1.18/Math.hypot(1,distance/(patrol?.occluded ? 2.45 : 1.78));
      const load=u.out===door ? .81+.17*Math.sin(time*.63) :
        (1-.65*standby)*(u.station===1 ? .24+.86*flow : 1);
      // Low rumble transmitted through a rack is less directional than
      // a clear line to the machine once we round the end of the row.
      set(u.stereo.pan,(hero ? .9-.55*screen : .9)*(dx*cos+dz*sin)/distance,hero ? .045 : .095);
      set(u.cover.frequency,(7900-6930*screen)*(behind ? .53 : 1),.105);
      set(u.out.gain,level*load*(1-.17*screen),.15);
      u.bounce(.87*(image*cos+dz*sin)/span,.105+.19*distance/span,3150-1510*screen);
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

  const planar=gain(equipment), rackPan=pan(planar), occlusion=filter(rackPan,'lowpass',12000,0);
  const direct=gain(equipment,0);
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
  const rack=gain(occlusion,0);
  const westImage=reflection(rack,equipment,.032), eastImage=reflection(rack,equipment,.052);
  const local=gain(rack);
  const fan=gain(local), spill=gain(local,0), flame=gain(rack,0), stall=gain(local,0);
  const blade=voice(fan,685,-42,0,{q:2.5});
  const exhaust=voice(fan,1690,-42,0,{q:.55});
  voice(fan,3680,-48,0,{q:.81});
  const runoff=gain(local,0);
  const splashBand=voice(runoff,370,-37,0,{q:1});
  const hissBand=voice(spill,3940,-41,0,{q:.8});
  voice(flame,146,-27,0,{q:.75});
  voice(flame,2130,-35,0,{q:.65});
  const bearing=voice(stall,815,-37,0,{q:5});
  voice(stall,1670,-39,0,{q:.6});

  // Only the hand tools follow the selected rack. In Cascade each machine
  // keeps its own direct path and a delayed image in the nearer end wall.
  let plantMix, coupled=false;
  function createPlantMix(jobs) {
    const bus=gain(hall,0);
    function source(x,height) {
      const wall=x<0?westWall:eastWall;
      const stereo=pan(bus), screen=filter(stereo,'lowpass',8000,0), out=gain(screen,0);
      const image=x==null?null:reflection(out,bus,2*Math.abs(wall-x)/343);
      function locate(earX,z,yaw,earY,walker) {
        const dx=(walker?walker.player/60:x)-earX, dz=(walker?walker.lane/60:.17)-z;
        const c=Math.cos(yaw), s=Math.sin(yaw);
        const d=Math.max(.32,Math.hypot(dx,dz,height-earY));
        const rear=ramp(0,.8,(dz*c-dx*s)/d);
        const behind=ramp(-.4,.21,.17-z);
        set(stereo.pan,(.91-.46*behind)*(dx*c+dz*s)/d,.028);
        set(screen.frequency,(14100-9200*rear)*(1-.85*behind)/(1+.21*d),.05);
        set(out.gain,(1-.26*rear)*(1-.68*behind)/Math.hypot(1,d/1.92),.045);
        if(image) {
          const bounce=2*wall-x-earX, span=Math.hypot(bounce,dz,height-earY);
          image(.82*(bounce*c+dz*s)/span,.075+.23*d/span,3390-1640*behind);
        }
      }
      return {out,locate};
    }
    const sources=jobs.map(([,bay],i)=>source(bay*.8+.4,[.46,1.48,1.16][i]));
    const feet=source(null,0);
    const [loop,rotor,supply]=sources.map(s=>s.out);
    spill.connect(loop);
    runoff.connect(loop);
    fan.connect(rotor);
    stall.connect(rotor);
    let drop=0,rub=0,hum=0,last,alarm=0,level=0,onBattery;
    function drive(state,time,x,z,yaw,earY) {
      const p=state.plant, [valve,intake,feed]=p.sites;
      for(const source of sources)source.locate(x,z,yaw,earY);
      if(state.partner?.phase==='walk')feet.locate(x,z,yaw,earY,state.partner);
      if(time<last)drop=rub=hum=alarm=0;
      last=time;
      if(p.trip)return;
      if(p.alert!==level){
        level=p.alert;
        alarm=time;
      }
      if(level&&time>=alarm){
        const target=p.temp>=34?rotor:!feed.step&&p.charge<p.water?supply:loop;
        voice(target,771,-27,.27,{attack:.016,hold:.048});
        if(level>1)voice(target,1042,-29,.21,{attack:.012,hold:.036,delay:.16});
        alarm=time+(level===1?4.2:level===2?2.14:1.09);
      }
      if(!valve.step&&leakage(p)>0&&time>=drop)drop=time+detail('coolant',0);
      if(!intake.step&&time>=rub)rub=time+detail('thermal',0);
      const standby=!feed.step||gridDown(p);
      if(time>=hum||standby!==onBattery) {
        onBattery=standby;
        const hz=standby?438+1.48*p.charge:120;
        voice(supply,hz,standby?-32:-39,.84,{attack:.18,hold:.24,q:standby?19:11});
        voice(supply,2*hz,-42,.83,{attack:.16,hold:.19,q:7});
        if(standby&&p.charge<30)clack(supply,172,-26,.15);
        hum=time+.53;
      }
    }
    return {bus,loop,supply,drive,feet:feet.out,source:type=>({coolant:loop,thermal:rotor,power:supply})[type],
      reset(){drop=rub=hum=alarm=level=0}};
  }

  const crew=pan(hall), boots=[pan(crew,-.13),pan(crew,.13)];
  const cart=pan(crew,-.2), cover=filter(cart,'lowpass',rate*.49,0);
  const wheels={stereo:cart,cover,out:gain(cover)}, tyres=gain(wheels.out,0);
  const spray=gain(tyres,0);
  const rumble=voice(tyres,175,-31,0,{q:1.5});
  const whirr=voice(tyres,740,-39,0,{q:1.7});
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
  function tread(out,wet,boot,distant=false) {
    if (wet<.05) return;
    const level=12*Math.log10(wet)-(boot ? 23 : 31);
    voice(out,random(1250,1940),level,boot ? .17 : .086,
      {q:.75,attack:.009,to:3370,hold:.014});
    bead(out,random(590,1020),level-4,random(.038,.071));
    if (!boot || distant) return;
    voice(out,550,level-1,.14,{q:2.7,to:224,delay:.018});
    voice(out,3770,level-6,.16,{q:.93,to:1810,shape:folds,delay:.037});
    if (wet>.44) bead(out,random(1110,1830),level-6,random(.091,.174));
    voice(out,random(397,519),level-4,.124,{q:4.7,to:1160,delay:random(.16,.23)});
  }
  const sole=[0,0], mateSole=[0,0];
  let airborne=0;
  function landing(state,hero,side,pace,late) {
    // footing.mjs records the solved [x,z,angle,lift,pitch] of each boot
    // at the end of the frame, including the shortened steps in a strafe.
    if (hero && state.footing) {
      const f=state.footing, i=f.length-10+5*side;
      return {x:f[i],z:f[i+1],yaw:f[i+2]};
    }
    // A strafe plants along the velocity, not the sightline. The rig faces
    // local +Z; only the Floor observer uses the camera's -Z convention.
    const p=state.patrol, offset=side ? .11 : -.11;
    const yaw=p?.yaw ?? hero?.bodyYaw ?? state.heading ?? 0;
    const sin=Math.sin(yaw), cos=Math.cos(yaw);
    const walker=p ?? hero, lead=hero ? .15-late : .15;
    const x=(p?.x ?? state.player/60)+offset*cos+(walker ? lead*(walker.vx??0) : .24*pace*sin);
    const z=(p?.z ?? state.lane/60)+offset*(p ? sin : -sin)+(walker ? lead*(walker.vz??0) : .24*pace*cos);
    return {x,z,yaw};
  }
  function stride(state,job,fixed,side,weight,pace,late,hero,remote) {
    const foot=remote??boots[side], {x,z,yaw}=landing(remote?state.partner:state,hero,side,pace,late);
    let wet=waterAt(state,job,x,z,fixed), panel=grille(x,z);
    if (hero) {
      // Sample both ends of the sole (tracks.mjs), even in reduced motion.
      for (const d of [-.063,.189]) {
        const u=x+d*Math.sin(yaw), v=z+d*Math.cos(yaw);
        wet=Math.max(wet,waterAt(state,job,u,v,fixed));
        panel=Math.max(panel,.8*grille(u,v));
      }
    }
    if (remote && !state.aisle) wet=Math.max(wet,state.partner.wet??0);
    else if (hero || state.patrol) {
      const tread=remote?mateSole:sole;
      wet=Math.max(wet,tread[side]);
      tread[side]=Math.max(0,wet-(hero ? .25 : .34));
    } else wet=Math.max(wet,clamp(state.wet??0,0,1));
    const metal=panel*(1-.58*wet);
    const pitch=random(.89,1.12)*weight*(side ? 1.04 : .97);
    const lateral=hero ? Math.abs((hero.vx??0)*Math.cos(yaw)-(hero.vz??0)*Math.sin(yaw)) : 0;
    const load=random(-1.7,.65)-5*(1-pace)-2*lateral-(state.aisle?5.5:0);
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
    tread(foot,wet*(.64+.36*pace),true,!!remote);
    if(!remote)fabric(toe+random(.036,.106),load-random(30,34)-(state.aisle?3:0),boots[1-side]);
  }
  function clack(out,hz,level,delay=0) {
    const pitch=hz*random(.93,1.07);
    voice(out,pitch,level,random(.105,.147),{q:2.1,delay});
    voice(out,pitch*3.71,level-12,.17,{delay:delay+.002});
    voice(out,random(2460,3940),level-5,.053,{q:1.1,attack:.001,delay});
    voice(out,pitch*2.28,level-7,.098,{q:4,delay:delay+random(.014,.032)});
  }
  const chatter=new Float32Array([0,1,.25,.07,.58,.13,.03,.36,.12,.02,0]);
  let caster;
  function stopWheels() {
    if(!caster)return;
    // Don't reopen a pending contact from before a stop or seek.
    if(caster.shots)set(caster.shots.gain,0,.004);
    caster=undefined;
    set(tyres.gain,0,.004);
    set(rumble,175);
    set(whirr,740);
  }
  function rollCart(h,wet,elapsed,replay,field=false) {
    const {cartX:x,cartZ:z,cartYaw:yaw,cartVx:vx,cartVz:vz,hit,vx:ux=0,vz:uz=0}=h;
    const speed=Math.hypot(vx,vz);
    const distance=caster?Math.hypot(x-caster.x,z-caster.z):0;
    // Anchor a seek or a return; a jump is never a wheel revolution.
    if(!caster||caster.replay!==replay||distance>.016+(field?4.2:1.8)*elapsed) {
      stopWheels();
      caster={x,z,yaw,hit,replay,arc:0,scrub:0,still:0};
      return;
    }
    const turn=yaw-caster.yaw;
    const angle=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)));
    const glance=hit>caster.hit&&h.contact==='cart'&&speed>.32;
    const joint=field&&speed>.18&&distance>0&&crossing(caster,x,z,yaw);
    caster.x=x;caster.z=z;caster.yaw=yaw;caster.hit=hit;
    // Displays faster than the 120 Hz solver can repeat a pose.
    const span=caster.still+elapsed;
    caster.still=distance<1e-6?span:0;
    if(!(speed>.018)||caster.still>=1/120) {
      if(caster.shots)stopWheels();
      return;
    }
    if(caster.still)return;
    const shots=caster.shots??=gain(tyres);
    const pace=Math.min(1,speed/(field?2.6:1.32));
    const load=Math.min(1,2.5*Math.hypot(ux-vx,uz-vz));
    const arc=caster.arc+distance/.057;
    set(tyres.gain,pace*(.84+.13*Math.cos(arc)+.21*load),.017);
    set(rumble,115+64*pace+18*load,.036);
    set(whirr,502+263*pace+126*load,.031);
    // A glancing impact leaves the forks rattling along the open axis.
    // Only a sustained change of bar bearing scrubs the planted rubber.
    const scrub=clamp(caster.scrub+angle-.45*span,0,.16);
    const braced=ux*vx+uz*vz>.7*speed*speed;
    if(glance) {
      const level=-27+6*(h.kick??0);
      voice(shots,1840,level,.115,{q:5,shape:chatter,to:1180});
      voice(shots,570,level-2,.102,{q:2.3,shape:chatter,delay:.009});
    } else if(scrub>=.068&&!caster.squeak&&speed>.25&&braced) {
      voice(shots,1150+220*load,-30,.102,{to:850,attack:.012,hold:.009});
      voice(shots,2150,-34,.12,{q:15,to:1620,shape:folds});
      caster.squeak=true;
    } else if(joint) {
      voice(shots,random(175,223),-27,.093,{q:2.1,to:117});
      voice(shots,random(610,780),-35+(h.cargo??0),.058,{q:6,delay:.009});
      tread(shots,wet*pace,false);
    } else if(!field&&arc>=2*Math.PI&&pace>.18&&braced) {
      tread(shots,wet*pace,false);
      voice(shots,random(184,232),-28,.083,{q:1.7});
    }
    caster.arc=arc%(2*Math.PI);
    caster.scrub=scrub;
    if(!scrub)caster.squeak=false;
  }
  function breaker(on,delay=0,out=rack) {
    clack(out,408,-21,delay);
    clack(out,132,-15,delay+.064);
    voice(out,82,-22,.45,{q:2.2,delay:delay+.07,to:on?120:49});
    voice(out,2100,-25,.095,{q:1.1,delay:delay+.085,to:5600});
  }

  // Let the local equipment answer before the more distant rack banks.
  function restore(type,final,out=rack) {
    clack(out,326,-24);
    voice(hall,127,-23,.62,{q:1.65,to:58,attack:.033,delay:.056});
    if (type==='coolant') {
      voice(tank,214,-27,1.28,{q:1.6,attack:.25,to:494,delay:.1});
      voice(out,663,-29,.72,{q:1.25,to:1940,attack:.14,delay:.11});
      bead(out,640,-31,.24);
      bead(out,924,-34,.37);
    } else if (type==='thermal') {
      voice(out,371,-28,1.25,{q:6,attack:.27,to:682,delay:.04});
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

  function weatherBed() {
    const bus=gain(roomBus,0);
    const loops=[];
    const layer=(out,hz,level,q,buffer)=>voice(out,hz,level,0,{q,buffer,loops});
    function leave() {
      for (const source of loops) {
        if (source.playbackRate) flutter.disconnect(source.playbackRate);
        source.stop(ctx.currentTime+.027);
      }
    }
    const west=pan(bus,-.9), east=pan(bus,.86);
    const glass=gain(west,0), roof=gain(bus,0);
    const sheets=[pan(roof,-.42),pan(roof,.78)];
    // Hundreds of short impacts per second without a node per raindrop.
    // Offset, filter and vary the speed separately on glass and sheet metal.
    // Starting a source can detach earlier getChannelData views in Firefox.
    const source=noise.getChannelData(0);
    const buffer=ctx.createBuffer(1,noise.length,rate), rain=buffer.getChannelData(0);
    for (let i=0;i<rain.length;i+=Math.ceil(random(.001,.019)*rate)) {
      const decay=Math.exp(-1/(random(.0008,.005)*rate));
      for (let j=i,v=random(.14,1)**2;j<rain.length && v>.01;j++,v*=decay) rain[j]+=source[j]*v;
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

    return {bus,layer,leave,weather,thunder,west,east};
  }

  function createWatch() {
    const {bus,layer,leave,weather,thunder,east}=weatherBed();
    const panel=pan(bus,.42);
    const utility=gain(panel,0), cell=gain(panel,0);
    layer(utility,132,-35,4.6);
    layer(utility,815,-42,.91);
    const inverter=layer(cell,588,-36,5.4);
    layer(cell,1740,-42,.92);
    const skid=pan(bus,-.6), shroud=filter(skid,'lowpass',2080,0);
    const wheel=gain(shroud,0), casing=gain(wheel);
    const wheelReturn=reflection(wheel,bus,.026);
    const shaft=layer(casing.gain,32,-14);
    const bearing=layer(casing,158,-33,2.3);
    const rim=layer(wheel,612,-32,19);
    const mesh=layer(wheel,1331,-39,15);
    const cooling=gain(pan(bus,.61),0), impeller=gain(cooling);
    const pipeReturn=reflection(cooling,bus,.034);
    const vane=layer(impeller.gain,11.7,-16);
    const pump=layer(impeller,226,-35,1.27);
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
          // The return wave in rack-row.mjs covers one bay every 174 ms.
          sectors.forEach((out,i)=>energize(out,i,true,.18+5*i*.174,i===2));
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
    function drive({storm:s,rotorTurns=0,visor,reduced},action) {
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
      // The middle front takes the lens right up to the kinetic reserve.
      // Follow its three web arms on the visual clock, even between orders.
      const age=s.origin ? s.time-s.origin.time : 0;
      const close=s.stage!==2 || reduced || visor ? 0 : cut ? 1-ramp(2.36,4.61,age) :
        phase==='decision' ? 1 : phase==='warning' ? ramp(1.24,3.92,age) : 0;
      space(.76-.46*close,4660-1270*close);
      weather(s.rain*(ended ? .5 : 1-.17*close));
      const live=ended ? s.power*.61 : 1;
      const speed=Math.sqrt(s.flywheel/100);
      set(utility.gain,live*s.power**3,.042);
      set(skid.pan,-.62+.59*close,.16);
      set(shroud.frequency,1950+6890*close,.13);
      set(casing.gain,1+.27*close*speed*Math.cos(6*Math.PI*rotorTurns),.035);
      wheelReturn(.83-.22*close,.22-.11*close,1760+1250*close);
      set(wheel.gain,live*Math.sqrt(speed)*(cut ? 1.13+.21*close : phase==='recovery' ? .78 : .23+.3*close),.079);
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
      set(vane,cut && !cool ? 2 : 11.7,.26);
      set(pump,126+103*flow,.26);
      pipeReturn(-.72,.17+.07*close,2380-680*close);
      set(intake,630+790*flow,tau);
      fans.forEach(({fan,air},i)=>{
        set(fan.gain,s.live[i]*live*rpm,tau);
        set(air,(1260+225*i)*rpm,tau);
      });
    }
    return {bus,drive,leave,reset(){phase=undefined}};
  }

  let island, watch, onGrid=false, lastGridEvent=0, currentStorm=null, stormTime=0;
  let squall,frontTime;
  let workshop, recordings;
  const fieldFeet=[{},{}];
  function resetField(restart=false) {
    for (const foot of fieldFeet) foot.beat=undefined;
    mateSole.fill(0);
    nextMix=0;
    workshop?.reset(restart);
  }
  function fieldMode(active) {
    if (!!workshop===active) return;
    if (active) {
      recordings??=ctx.decodeAudioData ? import('./workshop/recordings.mjs')
        .then(m=>m.decodeWorkshop(ctx)).catch(()=>{ console.warn('Workshop recordings unavailable.'); return {}; })
        : Promise.resolve({});
      workshop=createWorkshop(ctx,{music,hall,ui,wheels,gain,pan,filter,set,voice,clack,bead,fabric,random,space,flutter},recordings);
    } else {
      workshop.leave();
      workshop=undefined;
      set(wheels.cover.frequency,rate*.49);
      set(wheels.out.gain,1);
    }
    set(equipment.gain,active?0:1,.012);
    resetField();
    stopWheels();
    sole.fill(0);
    previousBeat=previousFault=previousWork=undefined;
    nextMix=nextBreath=breathEnd=effort=0;
  }

  // Both live operators own a gait clock. There is no recorded Relay pose
  // or plant clock in the long aisle, and either operator can move the cart.
  function updateField(state,time,dt) {
    const elapsed=time-previousTime;
    const live=!state.frozen&&dt>0&&dt<=.11&&elapsed>0&&elapsed<=.11;
    if (elapsed<0) {
      resetField(true);
      sole.fill(0);
      nextBreath=breathEnd=effort=0;
    }
    previousTime=time;
    workshop.update(state,time,live);
    const hero=state.hero;
    for (let i=0;i<2;i++) {
      const actor=i?state.partner:state, foot=fieldFeet[i];
      if (!actor?.hero?.free) {
        foot.beat=undefined;
        continue;
      }
      const pose=actor.footing, beat=pose?.[0]??(actor.cycle??0)/Math.PI+.52;
      const pace=clamp(pose?.[1]??actor.speed??0,0,1), advance=beat-foot.beat;
      const strike=Math.floor(beat);
      if (live&&pace>.01&&advance>0&&advance<1&&strike>Math.floor(foot.beat)) {
        stride(state,null,false,pose?foot.raised:strike%2,actor.ponytail?1.04:.93,
          pace,dt*(beat-strike)/advance,actor.hero,i?workshop.mate:null);
      }
      foot.raised=pose?.at(-7)>pose?.at(-2)?0:1;
      foot.beat=beat;
    }
    const operator=state.partner?.hero?.pushing?state.partner:state, h=operator.hero;
    const wet=h?.pushing?waterAt(state,null,h.cartX,h.cartZ):0;
    if (live&&h?.pushing) rollCart(h,wet,elapsed,operator===state?'player':'partner',true);
    else stopWheels();
    if (time<nextMix) return;
    nextMix=time+1/30;
    const load=hero?.free?(state.speed??0)*(hero.pushing?1:.84):.24;
    effort+=(load-effort)*(1-Math.exp(-(load>effort?3.2:.53)/30));
    if (live) breathe(time,state.ponytail?1.04:.93);
    const spread=(state.visor?.19:.11)*Math.cos((hero?.bodyYaw??0)+(hero?.yaw??0));
    set(boots[0].pan,-spread);
    set(boots[1].pan,spread);
    set(crew.pan,0);
    set(breath.gain,db(15*(effort-1)-(state.visor?2:7)),.085);
    set(spray.gain,wet,.05);
  }
  function stopFront() {
    if(!squall)return;
    fade(squall.bus.gain,false);
    squall.leave();
    squall=frontTime=undefined;
  }
  function selectMode(state,skip=false) {
    fieldMode(!!state.aisle?.tickets);
    if(squall&&!state.plant?.squall)stopFront();
    if(coupled!==!!state.plant) {
      coupled=!!state.plant;
      if(coupled)plantMix??=createPlantMix(state.jobs);
      set(plantMix.bus.gain,coupled?1:0,.017);
      set(local.gain,coupled?0:1,.017);
      nextMix=0;
    }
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
    for (const channel of [spill,runoff,flame,stall,tyres,contact]) set(channel.gain,0,.01);
    lastGridEvent=nextMix=0;
    previousFault=previousBeat=previousWork=restoredAt=undefined;
    pushing=false;
    stopWheels();
    effort=nextBreath=breathEnd=0;
    sole.fill(0);
  }

  // Contact, load and release on the same travel intervals as the moving
  // control faces in incidents.mjs. A parked hand cannot finish a stroke.
  // The pawl catches half a stroke after each loaded stop, not on a timer.
  const contacts={
    'Close valve':[.18,...valveStops.flatMap(stop=>[stop,stop+.08])], 'Fit seal':[.22,.5,.74],
    'Clear vent':[.17,.5,.8], 'Spin up fan':[.23,.52,.84],
    'Use backup':[.31,.53,.62], 'Boot switch':[.25,.43,.67],
    'Isolate rack':[.24,.45,.52], 'Suppress':[.17,.26,.87],
  };
  function surface(out,loops) {
    const path=gain(out,0);
    return {gain:path.gain,grain:voice(path,620,-29,0,{q:2.3,loops}),edge:voice(path,2150,-32,0,{q:.72,loops})};
  }
  const contact=surface(rack);
  function friction(job,t,speed,marks,path=contact,ratchet) {
    let load=0, body, tip;
    if (marks && speed>.025 && t>=marks[0] && t<marks.at(-1)) {
      const angle=t*6*Math.PI;
      switch (job.solution) {
        case 'Close valve': {
          const stroke=valveStroke(t,ratchet), loaded=stroke.effort>0;
          load=.08+(loaded ? .45 : .24)*Math.abs(stroke.effort);
          body=loaded ? 470-208*stroke.closed : 1080+310*stroke.angle;
          tip=loaded ? 1240 : 2710-570*stroke.angle;
          break;
        }
        case 'Fit seal': {
          const fit=ramp(marks[0],marks[2],t);
          load=job.alternate ? .66+.24*Math.sin(angle) : .18+.23*fit;
          body=job.alternate ? 448 : 980-536*fit;
          tip=job.alternate ? 2490 : 1780-660*fit;
          break;
        }
        case 'Clear vent':
          load=job.alternate ? .69 : .47+.65*Math.abs(Math.cos(angle));
          body=job.alternate ? 520 : 790;
          tip=job.alternate ? 1670 : 2410+840*Math.sin(angle);
          break;
        case 'Spin up fan':
          load=.93;
          body=189+520*t; tip=520+1370*t;
          break;
        case 'Use backup':
          load=.77;
          body=256; tip=950+820*t;
          break;
        case 'Suppress':
          load=2*ramp(.21,.34,t)*(1-ramp(.68,.87,t));
          body=521-294*t; tip=3350-2230*t;
          break;
      }
    }
    if (load) {
      set(path.grain,body,.018);
      set(path.edge,tip,.018);
    }
    if (load || path.sliding) set(path.gain,load*clamp(1.8*(speed-.025),0,1.16),.016);
    path.sliding=load>0;
  }
  function pawl(out,delay=0) {
    voice(out,2670,-22,.046,{q:5,to:1960,shape:chatter,delay});
    voice(out,1270,-23,.049,{q:6.3,to:1670,attack:.001,hold:.004,delay:delay+.01});
  }
  function freewheel(from,to,out) {
    if(from?.effort>=0&&to?.effort<0&&to.angle<from.angle)pawl(out);
  }
  function tool(job,beat,delay=0,reduced=false,remote) {
    const out=remote??rack;
    const valveMark=job.solution==='Close valve'&&!reduced ? contacts[job.solution][beat] : null;
    const end=valveMark!=null ? valveMark===valveStops.at(-1) : beat===2;
    if (end && !remote) fabric(delay+.057,-33);
    switch (job.solution) {
      case 'Close valve':
        if (reduced) clack(out,end ? 143 : 460,end ? -19 : -26,delay);
        else if (!beat) {
          voice(out,342,-32,.11,{q:1.8,to:220,delay});
        } else if (!valveStops.includes(valveMark)) {
          pawl(out,delay);
        } else {
          // The stem loads up as the valve closes. Its short knock excites
          // the longer steel mode; the pawl alone never drives the stem.
          const pitch=(352-143*valveStroke(valveMark).closed)*random(.97,1.03);
          voice(out,random(2640,3410),-22,.041,{q:1.5,to:1590,attack:.001,hold:.002,delay});
          voice(out,pitch,-20,.093,{q:2.8,to:pitch*.54,attack:.003,hold:.007,delay:delay+.004});
          voice(out,pitch*3.7,-24,.139,{attack:.002,hold:.005,delay:delay+.007});
        }
        if (end && !remote) {
          // The pressure pulse returns along the header to P-02 and the tank.
          voice(pump,196,-18,.36,{q:1.7,to:83,delay:delay+.037});
          voice(tank,274,-21,.51,{q:2.3,to:148,delay:delay+.096});
        }
        break;
      case 'Fit seal':
        if (job.alternate && beat<2) {
          clack(out,384,-23,delay);
        } else if (!beat) {
          voice(out,1150,-25,.147,{q:6,to:408,attack:.026,delay});
          if (reduced) voice(out,247,-26,.126,{q:1.6,delay:delay+.047});
          else voice(out,357,-22,.082,{q:2.2,to:186,attack:.003,hold:.006,delay});
        } else if (beat===1) {
          if (reduced) voice(out,760,-29,.119,{q:2.4,to:1420,shape:folds,delay});
          else {
            voice(out,312,-20,.119,{q:2.3,to:133,attack:.009,hold:.011,delay});
            voice(out,738,-24,.084,{q:6.4,to:1440,shape:folds,delay:delay+.009});
          }
        } else if (reduced || job.alternate) {
          clack(out,215,-17,delay);
          voice(out,3690,-29,.25,{q:.75,to:1750,delay});
        } else {
          voice(out,208,-20,.102,{q:1.7,to:109,attack:.002,hold:.005,delay});
          voice(out,3260,-22,.037,{q:1.6,attack:.001,hold:.002,delay:delay+.008});
          voice(out,994,-24,.108,{attack:.001,delay:delay+.009});
        }
        break;
      case 'Clear vent':
        if (job.alternate && beat!==1) clack(rack,374,-23,delay);
        else voice(rack,beat===1?3220:1180,-25,.126,{q:.82,shape:folds,to:beat===1?1080:3050,delay});
        voice(rack,random(528,802),-26,.066,{q:2.6,delay});
        break;
      case 'Spin up fan':
        if (beat) break;
        clack(rack,292,-21,delay);
        if (reduced) voice(rack,145,-32,.58,{q:5,to:536,attack:.21,delay});
        break;
      case 'Use backup':
        if (!beat) clack(rack,256,-25,delay);
        if (beat===1) {
          voice(rack,296,-25,.16,{q:3.2,to:675,shape:folds,delay});
          breaker(true,delay+.063);
        }
        break;
      case 'Boot switch':
        if (!beat) voice(crew,960,-29,.083,{q:1.8,delay});
        else clack(rack,beat===1 ? 624 : 405,beat===1 ? -23 : -27,delay);
        break;
      case 'Isolate rack':
        if (!beat) clack(crew,582,-25,delay);
        if (beat===1) breaker(false,delay);
        break;
      case 'Suppress':
        if (!beat) clack(crew,460,-22,delay);
        if (beat!==1) break;
        clack(rack,162,-17,delay);
        voice(rack,3160,-21,reduced ? .71 : .29,{q:.6,to:760,attack:.033,delay:delay+.02});
        voice(rack,425,-23,.32,{q:.85,to:167,attack:.049,delay:delay+.02});
        break;
    }
  }

  let previousWork;
  function rememberWork(state) {
    previousWork??={};
    previousWork.index=state.index;
    previousWork.step=state.step;
    previousWork.progress=state.progress??0;
    previousWork.ratchet=state.ratchet;
  }
  function crossContacts(job,marks,from,to,remote,ratchet) {
    let delay=0;
    for (let i=0;i<marks.length;i++) if (from<marks[i] && to>=marks[i]) {
      if(ratchet&&i&&marks[i]<=ratchet.travel&&!valveStops.includes(marks[i]))continue;
      tool(job,i,delay,false,remote);
      delay+=.016;
    }
  }

  // Replay only physical contacts. The live operator owns all handset cues.
  let lead;
  function leaveLead() {
    if(!lead)return;
    for(const bus of [lead.boots,lead.tools])set(bus.gain,0,.004);
    for(const source of lead.loops) {
      flutter.disconnect(source.playbackRate);
      source.stop(ctx.currentTime+.027);
    }
    lead=undefined;
  }
  function relaySound(state,job,elapsed,dt) {
    const p=state.partner, a=lead?.pose;
    if(!state.plant||!p||p.event===2||state.plant.trip||state.frozen||dt<=0||dt>.11||elapsed<=0||elapsed>.11||
      a&&(p.t<a.t||p.t-a.t>.11||p.clock<a.clock||p.clock-a.clock>.11))return leaveLead();
    lead??={boots:gain(plantMix.feet),tools:gain(plantMix.loop),loops:[]};
    lead.pose=p;
    if(!a||state.replaying&&!state.plant.untimed&&p.t===a.t)return;
    const forward=p.t>a.t&&p.clock>a.clock&&p.event===a.event&&p.step===a.step&&p.phase===a.phase;
    if(!forward&&!lead.drag?.sliding)return;
    // Do not alter the live operator's tread wear or sound variation.
    const saved=seed;
    seed=Math.floor(p.clock*rate);
    if(forward&&p.phase==='walk'&&p.hero.free&&a.footing&&p.footing) {
      const [beat,pace]=p.footing, advance=beat-a.footing[0], foot=Math.floor(beat);
      if(pace>.01&&advance>0&&advance<1&&foot>Math.floor(a.footing[0])) {
        const side=a.footing.at(-7)>a.footing.at(-2)?0:1;
        stride(state,job,false,side,state.ponytail ? .93 : 1.04,pace,dt*(beat-foot)/advance,p.hero,lead.boots);
      }
    }
    const travel=p.progress-a.progress;
    if(forward&&p.phase==='work')freewheel(a.ratchet,p.ratchet,lead.tools);
    if(forward&&p.phase==='work'&&travel>0) {
      const task={solution:p.step?'Fit seal':'Close valve',alternate:state.alternate[0]};
      const marks=contacts[task.solution];
      crossContacts(task,marks,a.progress,p.progress,lead.tools,p.ratchet);
      lead.drag??=surface(lead.tools,lead.loops);
      friction(task,p.progress,travel/(p.clock-a.clock),marks,lead.drag,p.ratchet);
    }else if(lead.drag?.sliding)friction(null,0,0,null,lead.drag);
    seed=saved;
  }

  function play(event,state={},job={}) {
    if (state.phase) selectMode(state,event==='storm:skip');
    if (workshop && ['dispatch','repair','scan','sample','wrong','miss','clear','done'].includes(event)) workshop.duck();
    if (event.startsWith('storm:')) {
      if (currentStorm) watch.drive(state,event.slice(6));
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
      case 'relay': {
        if (!state.plant) break;
        const shed=state.plant.shed;
        clack(crew,435,-26);
        clack(plantMix.supply,shed?183:238,-20,.033);
        voice(plantMix.supply,shed?305:124,-25,.54,{q:3.1,to:shed?94:339,delay:.057});
        break;
      }
      case 'impact': {
        const level=-31+12*state.hero.strength;
        fabric(.01,level-6);
        if(state.hero.contact==='crew') {
          voice(crew,208,level,.15,{q:2.4,to:132});
          fabric(.067,level);
          break;
        }
        if(state.hero.contact==='cart') {
          voice(cart,137,level,.21,{q:2.3,to:73});
          clack(cart,749,level-2,.013);
          if(!state.hero.pushing||Math.hypot(state.hero.cartVx,state.hero.cartVz)<=.32)
            clack(cart,1255,level-7,.062);
          voice(cart,313,level-11,.39,{q:13,delay:.04});
        }else{
          voice(crew,330,level-5,.13,{q:.76,to:130});
          if(state.hero.contact==='rack')clack(crew,582,level-6,.04);
        }
        break;
      }
      case 'ping': {
        const {pins}=state.echo;
        const hz=pins.length===1?690:1035;
        const delay=pins.at(-1).ms/1000;
        clack(crew,330,-26);
        voice(ui,hz,-27,.11,{attack:.006,to:hz*2});
        voice(rack,hz*2,-23,.36,{delay,attack:.01,to:hz*.72});
        voice(rack,hz*.5,-32,.48,{delay:delay+.069,q:3.8});
        break;
      }
      case 'found':
        pip(518,0,.2);pip(777,.079,.29);pip(1036,.14,.42);
        voice(hall,177,-25,.34,{to:58,q:1.34});
        break;
      case 'pluck':
        voice(crew,random(110,158),-28,.32,{to:88});
        voice(crew,random(980,1390),-33,.085,{q:1.7,to:453,delay:.014});
        clack(crew,214,-33,.076);
        break;
      case 'detent':
        // The manual drive shaft leads the visible valve by its spring travel.
        if (job.solution==='Close valve') break;
        if (job.solution==='Clear vent') {
          voice(crew,job.alternate?835:2320,-29,.106,{q:.93,shape:folds});
        } else {
          clack(crew,job.type==='coolant' ? random(440,503) : random(286,348),-30);
          voice(crew,random(1400,1980),-35,.048,{q:3,to:2310,delay:.018});
        }
        break;
      case 'splash':
        if (state.phase==='hunt') break;
        voice(coupled?plantMix.loop:rack,random(1400,2400),-24,.16,{q:.64,to:3600,attack:.007});
        bead(coupled?plantMix.loop:rack,random(650,970),-25,.013);
        bead(coupled?plantMix.loop:rack,random(1330,1610),-31,.088);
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
        rememberWork(state);
        if (state.reduced) for (let i=0;i<3;i++) tool(job,i,.02+.1*i,true);
        break;
      case 'scan':
        voice(ui,state.scan?510:1320,-27,.34,{to:state.scan?1320:510,attack:.05,hold:.05});
        voice(ui,2740,-30,.2,{q:2.8,to:740});
        break;
      case 'sample':
        voice(ui,1670,-27,.09,{to:906,hold:.018});
        voice(state.phase==='hunt' ? ui : rack,3120,-30,.11,{q:3.7,to:1470,delay:.054});
        voice(ui,698,-25,.17,{attack:.009,hold:.024,
          delay:state.phase==='hunt' ? .11 : .1+.01*Math.min(5,state.soundDistance??1)});
        break;
      case 'precision': pip(831); pip(1108,.072); break;
      case 'wrong': case 'miss': pip(311); pip(event==='miss'?207:247,.092); break;
      case 'clear': case 'done':
        if(coupled) {
          const {type}=state.history.at(-1);
          restore(type,event==='done',plantMix.source(type));
        }else if(!workshop) restore(job.type,event==='done');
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
    if (type==='thermal' && !step) {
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
  let nextDetail=0, nextMix=0, previousTime=0, lastSoak, nextSoak=0, lastGlass;
  let previousFault, previousBeat, previousTurn=0, pushing=false, lastDrip, previousWalker;
  function update(state,job,time,dt) {
    const {phase,step,cycle=0,progress=0}=state;
    selectMode(state);
    if (workshop) return updateField(state,time,dt);
    if (currentStorm) {
      if (time>=nextMix || time<previousTime) {
        watch.drive(state);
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
    const hunt=phase==='hunt';
    const fixed=!hunt && (phase==='clear' || phase==='done' || state.survey && state.history?.at(-1)?.bay===job.bay);
    const type=hunt || fixed ? null : job.type;
    const hero=state.hero?.free && !state.patrol && !hunt && state.station==null && state.inspect==null ? state.hero : null;
    const listener=state.patrol ?? hero;
    const elapsed=time-previousTime;
    const running=!state.frozen&&dt>0&&dt<=.11&&elapsed>0&&elapsed<=.11;
    const leaking=state.plant ? !state.plant.trip&&!state.plant.sites[0].done : type==='coolant';
    const bay=state.plant ? state.jobs[0][1] : job.bay;
    const jet=leaking&&!state.reduced&&state.jetFlows?.[bay];
    const struck=jet&&state.wash?.bay===bay&&state.wash.strike;
    const gear=struck&&(struck.kind==='Boot'||struck.kind==='Service case'||struck.kind==='Valve key');
    if(struck && running && lastSoak!=null && state.wash.event!==lastSoak && time>=nextSoak) {
      const out=state.plant?plantMix.loop:rack;
      voice(out,gear?938:517,-28,.21,{q:1.7,to:217});
      voice(out,2740,-31,.34,{q:.71,to:1140,delay:.015});
      bead(out,random(621,863),-29,.087);
      nextSoak=time+.12;
    }
    lastSoak=state.wash?.event??0;
    const beadHit=state.wash?.glass?.at(-1);
    if(running&&beadHit&&beadHit.time>lastGlass&&!state.reduced&&time-beadHit.time<.1) {
      const helmet=state.replayAngle===6?beadHit.lead:!beadHit.lead&&state.visor;
      const out=beadHit.lead&&!helmet?plantMix.feet:boots[beadHit.x>0?0:1];
      voice(out,1560,helmet?-32:-42,.039,{attack:.001,q:2.3,to:2510});
      voice(out,4900,helmet?-30:-41,.018,{attack:.001,q:.82});
    }
    lastGlass=beadHit?.time??-1;
    const walker=state.patrol ? 'floor' : hero ? 'hero' : null;
    const wet=hero?.pushing && hero.cartX!=null ? pickup(state,job,hero.cartX,hero.cartZ,fixed) :
      state.patrol ? 0 : clamp(state.wet??0,0,1);
    const weight=(state.patrol ? !state.ponytail : state.ponytail) ? 1.04 : .93;
    if (time<previousTime) {
      nextSoak=nextDetail=effort=breathEnd=nextBreath=nextMix=0;
      previousWork=previousBeat=undefined;
      sole.fill(0);
    }
    if (walker!==previousWalker) {
      previousWalker=walker;
      previousBeat=undefined;
      nextMix=0;
      sole.fill(0);
    }
    const restoring=!coupled && fixed && (job.type==='power' || job.type==='fire');
    if (!restoring) restoredAt=null;
    const coast=restoring ? recovery(state,job,time) : 0;
    previousTime=time;
    if (type!==previousFault) {
      if (!coupled && type==='power' && !step) {
        breaker(false);
        voice(hall,253,-25,1.35,{q:4.8,to:49,attack:.03,hold:.16});
      }
      nextDetail=time+.13;
      nextMix=0;
      previousFault=type;
    }
    if(type&&phase==='listen') {
      const period=[1.14,.67,.94][state.index];
      if(time>=nextDetail) {
        const hz=[281,815,120][state.index];
        const delay=(state.soundDistance??0)/343;
        voice(rack,hz,-22,.32,{delay,q:5.6,to:hz*.81});
        voice(rack,hz*2.09,-29,.21,{delay:delay+.084,q:4});
        if(state.index===2)clack(rack,768,-26,delay+.167);
        nextDetail=time+period;
      }
    }else if(!coupled&&type&&time>=nextDetail)nextDetail=time+detail(type,step);
    const working=phase==='work' && !state.reduced;
    // One pointer sample can cross several teeth. Only compare consecutive frames of the same operation.
    const continuing=working && running && previousWork && state.index===previousWork.index && step===previousWork.step;
    const travel=continuing ? clamp((progress-previousWork.progress)/dt,0,2.1) : 0;
    const marks=working && contacts[job.solution];
    if (continuing) freewheel(previousWork.ratchet,state.ratchet,rack);
    if (marks && travel>0) crossContacts(job,marks,previousWork.progress,progress,null,state.ratchet);
    friction(job,progress,travel,marks,contact,state.ratchet);
    if (working) rememberWork(state);
    else previousWork=undefined;

    // Match rig.walkFoot's .26 cycle offset. Compensate for the fraction
    // of the frame since heel contact when placing toe and fabric sounds.
    const footing=hero && state.footing;
    const beat=footing?.[0] ?? cycle/Math.PI+2*.26;
    const advance=beat-(previousBeat??beat);
    const pace=clamp(state.speed ?? advance*Math.PI/(7.5*dt || 1),0,1);
    // Free travel continues before dispatch and after repair. A turn, a
    // blocked push or a menu phase change does not advance either axle.
    const walking=hero ? pace>.01 : phase==='walk' && (!state.reduced || !!state.patrol);
    const guided=!state.hero && walking && state.route==='cart' && !state.collecting;
    const load=hero ? pace*(hero.pushing ? 1 : .84) : .51+.49*pace;
    const exertion=walking ? load : .91*ramp(.025,.33,travel);
    effort+=(exertion-effort)*(1-Math.exp(-dt*(exertion>effort ? 3.2 : .53)));
    if (state.station==null) breathe(time,weight);
    const foot=Math.floor(beat);
    if (walking && dt>0 && advance>0 && advance<1 && foot>Math.floor(previousBeat)) {
      stride(state,job,fixed,footing ? airborne : foot%2,weight,pace,dt*(beat-foot)/advance,hero);
    }
    // The boot that was raised last frame is the one that just landed.
    if (footing) airborne=footing.at(-7)>footing.at(-2) ? 0 : 1;
    previousBeat=walking || hero ? beat : undefined;
    if(hero?.pushing&&running)rollCart(hero,wet,elapsed,!!state.replaying);
    else stopWheels();
    // The guided route still measures travel from its pickup marker.
    const axle=guided?(state.distance ?? cycle*82/(2*Math.PI))/(60*.057):0;
    const turn=Math.floor(axle/(2*Math.PI));
    if (!state.hero && guided!==pushing) {
      clack(cart,216,-23);
      nextMix=0;
    } else if (guided && turn>previousTurn) {
      tread(cart,wet*pace,false);
      voice(cart,random(187,241),-29,.083,{q:1.7});
      if (turn%2===0) clack(cart,random(285,341),-28,random(.014,.04));
      if (random(0,1)<.35) voice(cart,random(780,1020),-31,.087,{q:5,to:633,delay:.053});
    }
    previousTurn=turn;
    pushing=guided;
    if(state.partner||lead)relaySound(state,job,elapsed,dt);

    if (time<nextMix) return;
    nextMix=time+1/30;
    const visor=state.visor && !hunt && !state.patrol && state.station==null && state.inspect==null;
    const atTool=visor && (working || phase==='repair');
    const earX=state.patrol?.x ?? (state.player??0)/60;
    const dz=atTool ? job.type==='fire' ? 1.01 : .58 : state.patrol?.z ?? (state.lane??64)/60;
    const sourceX=hunt ? earX : job.bay*.8+.4, dx=sourceX-earX;
    const distance=hunt ? 0 : state.soundDistance ?? Math.hypot(dx,dz);
    const direction=hunt ? 0 : clamp(state.soundPan ?? (dx+dz)/4,-1,1);
    const yaw=listener?.yaw ?? (visor ? Math.atan2(dx,dz)-Math.asin(direction) : state.station!=null ? -.24 : 0);
    const front=listener?.front ?? Math.sqrt(Math.max(0,1-direction*direction));
    const blocked=state.station!=null || (!hunt && state.inspect!=null && state.inspect!==job.bay);
    const shadow=blocked ? 1 : state.patrol ? 1-ramp(-.48,.43,dz) : Number(hero?.occluded??0);
    const rear=hero ? ramp(0,.85,-front) : Number(front<0);
    const track=hero ? .024 : .039;
    set(rackPan.pan,direction*(1-(hero ? .1 : .25)*direction*direction),hero ? track : .055);
    if(binaural) {
      const height={coolant:step ? .46 : .63,thermal:1.48,power:step ? .96 : 1.21,fire:.94}[hunt ? null : job.type]??1;
      const kneeling=atTool && job.type==='coolant';
      // Rotate the signed source vector into head space. Recovering yaw
      // from pan alone folds the back half of a turn onto the front.
      const pitch=hero?.pitch??0, up=height-(kneeling ? 1.11 : 1.605), ahead=front*distance;
      set(binaural.positionX,direction*distance,track);
      set(binaural.positionY,up*Math.cos(pitch)-ahead*Math.sin(pitch),hero ? track : .105);
      set(binaural.positionZ,-ahead*Math.cos(pitch)-up*Math.sin(pitch),track);
      set(planar.gain,state.patrol || visor ? .31 : hero ? .86 : 1);
      set(direct.gain,state.patrol ? .98 : visor ? .78 : hero ? .22 : 0);
    }
    const clearHz=(15000-(hero ? 10900 : 7780)*rear)/(1+.18*distance);
    set(occlusion.frequency,clearHz+(920-clearHz)*shadow);
    const presence=state.station!=null ? .065 : (1-.69*shadow)*(hero ? 1-.28*rear : state.patrol && type ? 1.11 : 1);
    set(rack.gain,hunt ? 0 : presence/Math.hypot(1,distance/(hero ? 2.15 : 3.7)),hunt ? .006 : .055);
    const west=2*westWall-sourceX-earX, east=2*eastWall-sourceX-earX;
    const wetRoom=hunt ? 0 : .08+.1*ramp(.48,5,distance)+.09*shadow;
    const cos=Math.cos(yaw), lateral=dz*Math.sin(yaw);
    const side=x=>(x*cos-lateral)/Math.max(.5,Math.hypot(x,dz));
    westImage(.86*side(west),wetRoom,3440-1910*shadow);
    eastImage(.86*side(east),.81*wetRoom,2710-1430*shadow);
    // Two broad banks remain attached to row B as the listener turns.
    set(left.pan,hero ? .32*side(-1.6-earX) : -.78);
    set(right.pan,hero ? .32*side(4.8-earX) : .74);
    const relative=(hero?.bodyYaw??state.heading??0)+yaw;
    const spread=hero ? (visor ? .19 : .11)*Math.cos(relative) : .13;
    set(boots[0].pan,-spread);
    set(boots[1].pan,spread);
    set(crew.pan,listener || visor ? 0 : -.24*direction);
    const breathLevel=15*(effort-1)-(fixed&&!walking ? 5 : 0)-(hero&&!visor ? 3 : 0);
    set(breath.gain,state.station==null ? db(breathLevel) : 0,.085);
    set(cart.pan,hero ? .38*Math.sin(relative) : clamp((state.offset?.[0] ?? -42)/180,-.42,.42));
    if(!state.hero)set(tyres.gain,guided ? pace*(.92+.16*Math.cos(axle)) : 0,.026);
    set(spray.gain,wet,.05);

    const work=working ? progress : 0;
    const a=step ? 1 : work, b=step ? work : 0;
    const isolated=type==='coolant' ? valveStroke(a,state.ratchet).closed : type==='thermal' ? ramp(.17,.8,a) :
      type==='fire' ? ramp(.34,.52,a) : ramp(.31,.62,a);
    const repaired=type==='fire' ? ramp(.33,.71,b) : ramp(.23,.84,b);
    const strain=1+.24*(state.pressure??0)+.18*(state.shock??0);
    const plant=state.plant;
    const standby=plant ? plant.trip?1:1-supplyLevel(plant)+(plant.sites[2].step?0:.19) :
      type==='power' ? 1-.48*isolated : type==='fire' ? .16+.36*isolated : .52*coast;
    const speed=(1-.64*standby)*(plant&&!plant.trip?1+.085*plant.alert:1);
    const focus=state.scan || (phase==='work' && state.precision);
    if (state.station!=null) space(...serviceRooms[state.station]);
    else if (listener?.occluded) space(.81,4520);
    else if (phase==='work'||state.inspect!=null) space(.12,2840);
    else space(clamp(.14+.11*dz+.38*coast,.14,.85),5240);
    const flow=plant ? loopFlow(plant) : type==='coolant' ? step ? .68 : .4-.21*(state.pressure??0) : .87;
    serviceWall(state,flow,standby,time,earX,dz,yaw,hero);
    // Make space in the exhaust bed near a live cabinet rather than
    // increasing the gain of the spray, bearing or entire room.
    const close=hero && type && !plant ? (1-shadow)*(1-ramp(.85,5.1,distance)) : 0;
    const bed=phase==='listen'?.46:focus ? .57 : phase==='work' ? .72 : 1-.13*effort;
    set(air.gain,plant?.trip?.19:hero ? bed*db(-3.5-.75*close) : bed,.12);
    const wash=state.patrol ? clamp(.53+.225*distance,.72,1.39) : 1-.2*close;
    set(banks.gain,(1-.9*standby)*(state.station!=null ? .28 : listener?.occluded ? .64 : wash),.24);
    set(bladeL,speed*(433+11*Math.sin(.89*time)),.32);
    set(bladeR,speed*(510+14*Math.sin(.71*time)),.32);
    set(ductL,speed*(1140+146*Math.sin(1.23*time)),.31);
    set(ductR,speed*(1560+178*Math.sin(1.56*time)),.33);
    if(plant) {
      plantMix.drive(state,time,earX,dz,yaw,atTool&&job.type==='coolant'?1.11:1.605);
      set(plantMix.bus.gain,plant.trip?0:1,.13);
      if(plant.squall){
        if(!squall){
          squall=weatherBed();
          set(squall.bus.gain,.66,.19);
        }
        const cut=gridDown(plant);
        const leftWall=westWall-earX;
        const direction=(leftWall*cos+(1-dz)*Math.sin(yaw))/Math.max(.1,Math.hypot(leftWall,1-dz));
        set(squall.west.pan,.93*direction,.05);
        set(squall.east.pan,-.72*direction,.1);
        squall.weather(frontWeather(plant).rain*(plant.trip?.41:.8));
        if(plant.time>frontTime&&cut!==squall.cut&&!plant.trip&&!state.frozen) {
          if(cut)squall.thunder();
          breaker(!cut,0,plantMix.supply);
        }
        squall.cut=cut;
        frontTime=plant.time;
      }
    }
    const spin=plant ? plant.sites[1].done?1:type==='thermal'?repaired:0 : type==='thermal' ? repaired : 1;
    set(blade,130+555*spin,.065);
    set(exhaust,412+1278*spin,.079);
    set(fan.gain,hunt || type==='fire' || hero && fixed && !plant ? 0 : spin*(1-standby),type==='thermal' ? .079 : .23);
    const obstructed=plant ? !plant.sites[1].step : type==='thermal';
    // The outlet hisses now; the lower splash follows launch history.
    // Hard gear rings higher than the floor; cloth damps the fine spray.
    const outlet=jet ? jet.head[0] : plant ? leakage(plant)/2 : type==='coolant'?strain*(1-isolated):0;
    const impact=struck ? struck.speed : jet ? floorSpeed(jet) : outlet;
    set(spill.gain,outlet*(struck ? gear ? .68 : .49 : 1),.018);
    set(runoff.gain,impact*(struck ? gear ? .83 : 1.15 : 1),.026);
    set(splashBand,struck ? gear ? 660 : 249 : 370,.025);
    set(hissBand,struck ? gear ? 3020 : 2270 : 3940,.025);
    // The shut joint drips until the O-ring seats. Match the fall from
    // the 450 mm outlet instead of continuing the pressurised spray.
    const drip=Math.floor((time-.18-Math.sqrt(.9/9.81))/1.14);
    const joint=plant && type!=='coolant' ? state.partner??plant.sites[0] : state;
    const jointTravel=joint.phase==='work' ? joint.progress : 0;
    const dripping=leaking && (joint.step ? ramp(.22,.74,jointTravel)<.64 : jointTravel>=.83);
    if (running && !state.reduced && dripping && impact<.02 && drip===lastDrip+1)
      bead(plant?plantMix.loop:rack,random(614,795),-31,0);
    lastDrip=drip;
    const rub=Math.sin(6*time);
    set(bearing,hero && obstructed ? 815+126*rub : 815,.04);
    set(stall.gain,obstructed ? strain*(type==='thermal'?1-isolated:1)*(1+.24*rub) : 0);
    const flicker=1+.21*Math.sin(time*7.7)+.17*Math.sin(time*13.2);
    set(flame.gain,type==='fire' ? strain*flicker*(1-.32*isolated)*(1-repaired) : 0);
  }

  let suspend;
  function gate(open,discard) {
    clearTimeout(suspend);
    const waiting=output===ctx.destination && ctx.sinkId?.type==='none';
    if (open && waiting) return;
    const now=ctx.currentTime;
    fade(master.gain,open);
    if (!open) {
      resetField();
      stopWheels();
      set(spill.gain,0,.009);
      set(runoff.gain,0,.009);
      frontTime=undefined;
      lastGlass=lastSoak=lastDrip=previousWork=undefined;
      nextSoak=0;
      leaveLead();
      // The menu can resume into Hunt. Keep the previous rack quiet until
      // the first listener update, even if the new view is slow to draw.
      set(rack.gain,0,.009);
      set(contact.gain,0,.01);
      nextMix=0;
    }
    if (discard) {
      island?.reset();
      watch?.reset();
      for (const source of playing) source.stop(waiting ? now : now+.027);
      previousBeat=undefined;
      pushing=false;
      effort=nextBreath=breathEnd=0;
      sole.fill(0);
      tyres.gain.setTargetAtTime(0,now,.01);
      nextMix=0;
    }
    if (open) ctx.resume().catch(()=>{});
    else if (workshop) {
      // Freeze the Web Audio clock now, not on a throttled background timer.
      // Keep the loop and any in-flight score ramp; drop outstanding contacts.
      for (const source of playing) source.stop(now);
      ctx.suspend().catch(()=>{});
    }
    else suspend=setTimeout(()=>ctx.suspend().catch(()=>{}),60);
  }
  function changeShift(state) {
    // The master is behind the pause gate here. Reset shared source sends
    // before opening it, rather than one render frame after the first note.
    stopWheels();
    for(const source of playing)source.stop(ctx.currentTime);
    leaveLead();
    stopFront();
    selectMode(state);
    resetField(true);
    plantMix?.reset();
    for(const channel of [spill,runoff,stall,flame,fan,contact,tyres,rack,plantMix?.bus])if(channel) {
      channel.gain.cancelScheduledValues(ctx.currentTime);
      channel.gain.setValueAtTime(0,ctx.currentTime);
    }
    local.gain.cancelScheduledValues(ctx.currentTime);
    local.gain.setValueAtTime(coupled?0:1,ctx.currentTime);
    lastGlass=lastSoak=lastDrip=previousWork=previousBeat=previousFault=undefined;
    nextSoak=nextMix=effort=breathEnd=nextBreath=0;
    sole.fill(0);
  }
  return {play,update,gate,changeShift,setMix};
}
