const db = level => 10 ** (level/20);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
let scene, enabled=false, paused=false;

export function toggleSound() {
  if (!scene) {
    const Audio=globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return false;
    let context;
    try {
      context=new Audio();
      scene=createScene(context);
    } catch {
      context?.close?.()?.catch(()=>{});
      return false;
    }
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
  const hall=gain(mix,db(4));

  // Short, discrete returns off the opposing rack faces and ceiling, then
  // progressively darker diffusion down the aisle. Keep the handset UI dry.
  const room=ctx.createConvolver();
  const impulse=ctx.createBuffer(2,Math.round(rate*.72),rate);
  for (let side=0;side<2;side++) {
    const samples=impulse.getChannelData(side);
    for (const [delay,level] of [[.007,.42],[.013,-.29],[.021,.21],[.038,-.14],[.061,.1]]) {
      samples[Math.round((delay+side*random(-.002,.003))*rate)]=level;
    }
    let wall=0;
    for (let i=Math.round(.023*rate);i<samples.length;i++) {
      const t=i/rate;
      wall+=(random(-1,1)-wall)*.55/(1+10*t);
      samples[i]+=wall*Math.exp(-9*t)*.042*Math.sqrt(48000/rate);
    }
  }
  room.channelCountMode='explicit';
  room.channelCount=1;
  room.normalize=false;
  room.buffer=impulse;
  hall.connect(room).connect(gain(mix,db(-10)));

  const noise=ctx.createBuffer(1,rate*4,rate);
  const samples=noise.getChannelData(0);
  for (let i=0;i<samples.length;i++) samples[i]=random(-1,1);
  const playing=new Set();
  // A damped mode, or a band of turbulence when Q is specified. Sustained
  // layers share the noise buffer but have independent offsets and speeds.
  function voice(out,hz,level,length=0,{q=0,delay=0,to=hz,attack=.003,hold=0}={}) {
    if (length && playing.size>=56) return;
    const start=ctx.currentTime+delay;
    const peak=db(level)*(q ? Math.sqrt(rate*q/(Math.PI*hz)) : 1);
    const amp=gain(out,length?0:peak);
    let source, frequency;
    if (q) {
      source=ctx.createBufferSource();
      source.buffer=noise;
      source.loop=true;
      source.playbackRate.value=random(.85,1.15);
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
      amp.gain.setValueAtTime(0,start);
      amp.gain.linearRampToValueAtTime(peak,start+attack);
      if (hold) amp.gain.setValueAtTime(peak,start+attack+hold);
      amp.gain.exponentialRampToValueAtTime(peak*.002,start+length-.002);
      amp.gain.linearRampToValueAtTime(0,start+length);
      playing.add(source);
      source.onended=()=>{ playing.delete(source); source.disconnect(); };
    }
    source.start(start,q?random(0,noise.duration):0);
    if (length) source.stop(start+length);
    return frequency;
  }

  const air=gain(hall), banks=gain(air), plant=gain(pan(banks,-.3));
  const left=pan(banks,-.78), right=pan(banks,.74);
  voice(pan(air,-.64),1290,-43,0,{q:.5});
  voice(pan(air,.64),1740,-44,0,{q:.6});
  voice(left,280,-36,0,{q:.85});
  voice(right,360,-35,0,{q:1.1});
  const bladeL=voice(left,433,-41,0,{q:12});
  const bladeR=voice(right,510,-42,0,{q:10});
  voice(plant,92,-35,0,{q:1.6});
  voice(plant,59.3,-40);
  voice(plant,118.9,-44);

  const rackPan=pan(hall), occlusion=filter(rackPan,'lowpass',12000,0);
  const rack=gain(occlusion);
  const fan=gain(rack), spill=gain(rack,0), flame=gain(rack,0), stall=gain(rack,0);
  voice(fan,635,-38,0,{q:6});
  voice(fan,2260,-41,0,{q:.66});
  voice(spill,370,-35,0,{q:1});
  voice(spill,3940,-38,0,{q:.8});
  voice(flame,146,-27,0,{q:.75});
  voice(flame,2130,-35,0,{q:.65});
  voice(stall,815,-34,0,{q:7});
  voice(stall,1670,-35,0,{q:.6});

  const crew=pan(hall), boots=[pan(crew,-.13),pan(crew,.13)];
  const cart=pan(crew,-.2), tyres=gain(cart,0);
  voice(tyres,175,-28,0,{q:1.5});
  voice(tyres,740,-38,0,{q:1.7});
  function fabric(delay=0) {
    voice(crew,random(850,1300),-34,.24,{q:.7,attack:.05,to:1950,delay});
    voice(crew,3560,-41,.16,{q:.85,attack:.035,to:1840,delay:delay+.06});
  }
  function stride(side,weight) {
    const foot=boots[side];
    const pitch=random(.91,1.09)*weight;
    voice(foot,163*pitch,-18,.18,{q:1.2,to:92});
    voice(foot,114*pitch,-24,.15,{to:64});
    voice(foot,random(810,1270),-25,.11,{q:.66,delay:random(.035,.06)});
    fabric(.065);
  }
  function clack(out,hz,level,delay=0) {
    const pitch=hz*random(.94,1.06);
    voice(out,pitch,level,.12,{q:1.9,delay});
    voice(out,pitch*3.71,level-13,.2,{delay});
    voice(out,3250,level-5,.046,{q:.8,delay});
  }
  function breaker(on,delay=0) {
    clack(rack,408,-21,delay);
    clack(rack,132,-15,delay+.064);
    voice(rack,62,-23,.42,{delay:delay+.07,to:on?120:46});
    voice(rack,2100,-25,.095,{q:1.1,delay:delay+.085,to:5600});
  }

  // Contact, load, release. Drive the material sounds from the same work
  // progress as the hands, not an assumed animation duration.
  function tool(name,beat,delay=0) {
    switch (name) {
      case 'Close valve':
        voice(rack,364-beat*32,-26,.29,{q:9,attack:.043,to:177,delay});
        clack(rack,460,-22,delay+.065);
        if (beat===2) clack(rack,143,-18,delay+.14);
        break;
      case 'Fit seal':
        if (!beat) voice(rack,1150,-24,.43,{q:8,to:408,attack:.085,delay});
        else if (beat===1) voice(rack,760,-27,.31,{q:2.4,to:1420,attack:.08,delay});
        else {
          clack(rack,215,-17,delay);
          voice(rack,3690,-29,.25,{q:.75,to:1750,delay});
        }
        break;
      case 'Clear vent':
        voice(rack,1240,-21,.34,{q:.63,attack:.065,to:3270,delay});
        for (let j=0;j<4;j++) voice(rack,645,-24,.064,{q:2.3,delay:delay+j*.034});
        break;
      case 'Spin up fan':
        if (beat) break;
        clack(rack,292,-19,delay);
        voice(rack,113,-29,1.16,{to:536,attack:.55,delay});
        voice(rack,245,-27,1.3,{q:.7,to:1230,attack:.56,delay});
        break;
      case 'Use backup':
        if (!beat) clack(rack,256,-25,delay);
        if (beat===1) breaker(true,delay);
        break;
      case 'Boot switch':
        if (!beat) {
          clack(rack,624,-23,delay);
          clack(rack,405,-26,delay+.095);
        } else if (beat===1) voice(rack,3100,-31,.25,{q:4,delay});
        else voice(rack,1320,-34,.13,{delay});
        break;
      case 'Isolate rack':
        if (!beat) clack(crew,582,-25,delay);
        if (beat===1) breaker(false,delay);
        break;
      case 'Suppress':
        if (!beat) clack(crew,460,-22,delay);
        if (beat!==1) break;
        clack(rack,162,-17,delay);
        voice(rack,3160,-17,1.26,{q:.6,to:760,attack:.05,hold:.39,delay:delay+.02});
        voice(rack,425,-22,1.1,{q:.85,to:167,attack:.095,delay:delay+.02});
        break;
    }
  }

  let stroke=0;
  function play(event,state={},job={}) {
    const pip=(hz,delay=0,length=.14)=>voice(ui,hz,-24,length,{delay,attack:.007,hold:.02});
    switch (event) {
      case 'on': pip(554); pip(831,.086); break;
      case 'dispatch':
        voice(ui,1620,-25,.19,{q:1.8});
        pip(659,.025); pip(988,.112); break;
      case 'menu': clack(ui,485,-26); break;
      case 'walk': fabric(); break;
      case 'repair': pip(state.step?988:659); break;
      case 'work':
        fabric();
        stroke=0;
        if (state.reduced) for (let i=0;i<3;i++) tool(job.solution,i,.02+.1*i);
        break;
      case 'scan':
        voice(ui,state.scan?510:1320,-27,.34,{to:state.scan?1320:510,attack:.05,hold:.05});
        voice(ui,2740,-30,.2,{q:2.8,to:740});
        break;
      case 'precision': pip(831); pip(1108,.072); break;
      case 'wrong': case 'miss': pip(311); pip(event==='miss'?207:247,.092); break;
      case 'clear': case 'done':
        clack(rack,328,-26);
        pip(554,0,.27); pip(831,.118,.34);
        if (event==='done') pip(1108,.234,.55);
        break;
      case 'lost': pip(370); pip(277,.11); pip(185,.22,.4); break;
    }
  }

  function detail(type,step) {
    if (type==='coolant' && !step) {
      const hz=random(475,925);
      voice(spill,3100,-26,.06,{q:.62});
      voice(spill,hz,-26,.122,{to:hz*2.5});
      voice(spill,hz*1.8,-34,.08,{to:hz*3.1,delay:random(.026,.08)});
      return random(.17,.64);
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

  let nextDetail=0, nextBreath=.5, nextMix=0, previousTime=0;
  let previousFault, previousCycle=0, previousTurn=0, pushing=false;
  function update(state,job,time,dt) {
    const {phase,step,cycle=0,progress=0}=state;
    const type=phase==='clear'||phase==='done' ? null : job.type;
    const walking=phase==='walk' && !state.reduced;
    const rolling=walking && state.route==='cart' && !state.collecting;
    const weight=state.ponytail ? 1.04 : .93;
    if (time<previousTime) nextDetail=nextBreath=nextMix=0;
    previousTime=time;
    if (type!==previousFault) {
      if (type==='power' && !step) {
        breaker(false);
        voice(hall,253,-26,1.35,{to:49,attack:.03,hold:.16});
      }
      nextDetail=time+.13;
      nextMix=0;
      previousFault=type;
    }
    if (type && time>=nextDetail) nextDetail=time+detail(type,step);
    if (phase==='work' && !state.reduced) {
      const reached=progress>=.7 ? 3 : progress>=.45 ? 2 : progress>=.2 ? 1 : 0;
      if (reached>stroke) tool(job.solution,reached-1);
      stroke=reached;
    } else stroke=0;
    if (time>=nextBreath && state.station==null) {
      const effort=walking || phase==='work';
      voice(crew,1360*weight,effort?-37:-42,.82,{q:.8,attack:.28,to:910});
      voice(crew,742*weight,effort?-35:-40,1.32,{q:.85,attack:.31,to:480,delay:.91});
      nextBreath=time+random(3.3,4.6)-(effort ? .78 : 0);
    }

    // Boot plants are half a cycle apart. The 57 mm castors only roll
    // through the distance travelled after collecting the cart.
    const foot=Math.floor(cycle/Math.PI+.5);
    if (walking && foot>Math.floor(previousCycle/Math.PI+.5)) stride(foot%2,weight);
    const axle=(state.distance ?? cycle*82/(2*Math.PI))/(60*.057);
    const turn=Math.floor(axle/(2*Math.PI));
    if (rolling!==pushing) {
      clack(cart,216,-23);
      nextMix=0;
    } else if (rolling && turn>previousTurn) {
      voice(cart,216,-29,.08,{q:1.7});
      if (turn%2===0) clack(cart,317,-28,.02);
      if (random(0,1)<.35) voice(cart,random(780,1020),-31,.087,{q:5,to:633,delay:.053});
    }
    const pace=state.speed ?? clamp((cycle-previousCycle)/(7.5*dt || 1),0,1.15);
    previousCycle=walking?cycle:0;
    previousTurn=turn;
    pushing=rolling;

    if (time<nextMix) return;
    nextMix=time+1/30;
    const set=(param,value,tau=.055)=>param.setTargetAtTime(value,ctx.currentTime,tau);
    const dx=(job.bay*48+24-state.player)/60, dz=state.lane/60;
    const distance=state.soundDistance ?? Math.hypot(dx,dz);
    const direction=clamp(state.soundPan ?? (dx+dz)/4,-1,1);
    const blocked=state.station!=null || (state.inspect!=null && state.inspect!==job.bay);
    set(rackPan.pan,direction);
    set(occlusion.frequency,blocked?940:15000/(1+.18*distance));
    set(rack.gain,(blocked ? .33 : 1)/Math.sqrt(1+(distance/4)**2));
    set(crew.pan,-.24*direction);
    set(cart.pan,clamp((state.offset?.[0] ?? -42)/180,-.42,.42));
    set(tyres.gain,rolling?pace*(.92+.16*Math.cos(axle)):0,.026);

    const work=phase==='work' ? clamp((progress-.3)*2.1,0,1) : 0;
    const isolated=step ? 1 : work, repaired=step ? work : 0;
    const strain=1+.24*(state.pressure??0)+.18*(state.shock??0);
    const outage=type==='power' ? 1-isolated : 0;
    const speed=1-.64*outage;
    const focus=state.scan || (phase==='work' && state.precision);
    set(air.gain,focus ? .52 : phase==='work' ? .73 : 1,.12);
    set(banks.gain,1-.92*outage,.24);
    set(plant.gain,(state.station===1?1.85:1)+.19*Math.sin(.51*time),.32);
    set(bladeL,speed*(433+11*Math.sin(.89*time)),.32);
    set(bladeR,speed*(510+14*Math.sin(.71*time)),.32);
    set(fan.gain,type==='thermal' || type==='fire' ? repaired : 1-outage,.23);
    set(spill.gain,type==='coolant' ? strain*(1-isolated) : 0);
    set(stall.gain,type==='thermal' ? strain*(1-.6*isolated)*(1-repaired) : 0);
    const flicker=1+.21*Math.sin(time*7.7)+.17*Math.sin(time*13.2);
    set(flame.gain,type==='fire' ? strain*flicker*(1-.45*isolated)*(1-repaired) : 0);
  }

  let suspend;
  function gate(open,discard) {
    clearTimeout(suspend);
    const now=ctx.currentTime;
    const level=master.gain.value;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(level,now);
    master.gain.linearRampToValueAtTime(open?1:0,now+.026);
    if (discard) {
      for (const source of playing) source.stop(now+.027);
      stroke=3;
      pushing=false;
      tyres.gain.setTargetAtTime(0,now,.01);
      nextMix=0;
    }
    if (open) ctx.resume().catch(()=>{});
    else suspend=setTimeout(()=>ctx.suspend().catch(()=>{}),60);
  }
  return {play,update,gate};
}
