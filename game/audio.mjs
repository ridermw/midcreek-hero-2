const db = level => 10 ** (level/20);
const clamp = (x,min,max) => Math.max(min,Math.min(max,x));
let scene, enabled=false, paused=false;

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
  roomBus.connect(room).connect(gain(mix,db(-10)));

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

  const air=gain(hall), banks=gain(air), plantPan=pan(air), plant=gain(plantPan);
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

  const planar=gain(hall), rackPan=pan(planar), occlusion=filter(rackPan,'lowpass',12000,0);
  const direct=gain(hall,0);
  const binaural=ctx.createPanner?.();
  if(binaural) {
    binaural.panningModel='HRTF';
    binaural.rolloffFactor=0;
    binaural.connect(direct);
    occlusion.connect(binaural);
  }
  const rack=gain(occlusion);
  const fan=gain(rack), spill=gain(rack,0), flame=gain(rack,0), stall=gain(rack,0);
  voice(fan,635,-38,0,{q:6});
  voice(fan,2260,-41,0,{q:.66});
  voice(fan,3680,-44,0,{q:.81});
  voice(left,2790,-46,0,{q:.78});
  voice(right,3120,-46,0,{q:.87});
  voice(spill,370,-35,0,{q:1});
  voice(spill,3940,-38,0,{q:.8});
  voice(flame,146,-27,0,{q:.75});
  voice(flame,2130,-35,0,{q:.65});
  voice(stall,815,-34,0,{q:7});
  voice(stall,1670,-35,0,{q:.6});

  const crew=pan(hall), boots=[pan(crew,-.13),pan(crew,.13)];
  const cart=pan(crew,-.2), tyres=gain(cart,0);
  const spray=gain(tyres,0);
  voice(tyres,175,-28,0,{q:1.5});
  voice(tyres,740,-38,0,{q:1.7});
  voice(spray,3420,-34,0,{q:.64});
  function fabric(delay=0) {
    voice(crew,random(850,1300),-34,.24,{q:.7,attack:.05,to:1950,delay});
    voice(crew,3560,-41,.16,{q:.85,attack:.035,to:1840,delay:delay+.06});
  }
  function tread(out,wet,boot) {
    if (wet<.01) return;
    const film=14*Math.log10(wet);
    voice(out,random(1480,2070),film-(boot?25:31),boot ? .17 : .09,
      {q:.64,attack:.009,to:3650,hold:.012});
    voice(out,random(760,1100),film-(boot?32:37),.075,
      {to:random(1250,2020),delay:random(.03,.067)});
    if (boot) voice(out,580,film-26,.13,{q:3.4,to:287,delay:.016});
  }
  function stride(side,weight,wet,pace,late) {
    const foot=boots[side];
    const pitch=random(.91,1.09)*weight;
    const load=random(-1.6,.7)-5*(1-pace);
    voice(foot,163*pitch,load-19-2*wet,.18,{q:1.2,to:92});
    voice(foot,114*pitch,load-24,.15,{to:64});
    voice(foot,random(810,1270),load-25-4*wet,.11,{q:.66,delay:Math.max(.009,random(.035,.06)-late)});
    tread(foot,wet*pace,true);
    fabric(Math.max(0,.065-late));
  }
  function clack(out,hz,level,delay=0) {
    const pitch=hz*random(.94,1.06);
    voice(out,pitch,level,.12,{q:1.9,delay});
    voice(out,pitch*3.71,level-13,.2,{delay});
    voice(out,3250,level-5,.046,{q:.8,delay});
  }
  function breaker(on,delay=0,out=rack) {
    clack(out,408,-21,delay);
    clack(out,132,-15,delay+.064);
    voice(out,62,-23,.42,{delay:delay+.07,to:on?120:46});
    voice(out,2100,-25,.095,{q:1.1,delay:delay+.085,to:5600});
  }

  // Contactor banks close in sequence from the affected end of the aisle.
  // The rotor pitch approaches operating speed as its airflow overtakes it.
  function energize(out,i,power,delay,last) {
    clack(out,(power?165:226)+13*i,last?-24:-25,delay);
    voice(out,490,-31,.084,{q:2.6,delay:delay+.033,to:270});
    const rotor=voice(out,123+7*i,-39,1.58,{q:9,attack:.49,hold:.17,delay:delay+.06});
    rotor?.setTargetAtTime((power?368:465)+i*18,ctx.currentTime+delay+.06,.39);
    voice(out,234,-39,1.75,{q:.78,attack:.7,hold:.32,to:875,delay:delay+.075});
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
    const shaft=voice(engine,60,-36), winding=voice(engine,120,-39);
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

  let island, onGrid=false, lastGridEvent=0;
  function selectMode(state) {
    const active=state.phase==='grid';
    const restart=active && (state.grid?.event??0)<lastGridEvent;
    if (active===onGrid && !restart) return;
    island??=createIsland();
    fade(hall.gain,!active);
    fade(island.bus.gain,active && !restart);
    if (onGrid) {
      island.reset();
      for (const source of playing) source.stop(ctx.currentTime+.027);
    }
    if (restart) island.bus.gain.linearRampToValueAtTime(1,ctx.currentTime+.061);
    onGrid=active;
    for (const channel of [spill,flame,stall,tyres]) set(channel.gain,0,.01);
    lastGridEvent=nextMix=0;
    previousFault=previousBeat=restoredAt=undefined;
    pushing=false;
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
    if (state.phase) selectMode(state);
    if (event.startsWith('grid:')) {
      const g=state.grid;
      if (!onGrid || !g || !g.event || g.event===lastGridEvent) return;
      lastGridEvent=g.event;
      island.action(g,event.slice(5));
      nextMix=0;
      return;
    }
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
      case 'sample':
        voice(ui,1670,-27,.09,{to:906,hold:.018});
        voice(rack,3120,-30,.11,{q:3.7,to:1470,delay:.054});
        voice(ui,698,-25,.17,{attack:.009,hold:.024,delay:.1+.01*Math.min(5,state.soundDistance??1)});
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
  let previousFault, previousBeat, previousTurn=0, pushing=false;
  function update(state,job,time,dt) {
    const {phase,step,cycle=0,progress=0}=state;
    selectMode(state);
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
    const walking=phase==='walk' && !state.reduced;
    const rolling=walking && state.route==='cart' && !state.collecting;
    const wet=clamp(state.wet??0,0,1);
    const weight=state.ponytail ? 1.04 : .93;
    if (time<previousTime) nextDetail=nextBreath=nextMix=0;
    const restoring=fixed && (job.type==='power' || job.type==='fire');
    if (!restoring) restoredAt=null;
    const coast=restoring ? recovery(state,job,time) : 0;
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

    // Match rig.walkFoot's .26 cycle offset. Compensate for the fraction
    // of the frame since heel contact when placing toe and fabric sounds.
    const beat=cycle/Math.PI+2*.26;
    const advance=beat-(previousBeat??beat);
    const pace=clamp(state.speed ?? advance*Math.PI/(7.5*dt || 1),0,1);
    const foot=Math.floor(beat);
    if (walking && dt>0 && advance>0 && advance<1 && foot>Math.floor(previousBeat)) {
      stride(foot%2,weight,wet,pace,dt*(beat-foot)/advance);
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
      voice(cart,216,-29,.08,{q:1.7});
      if (turn%2===0) clack(cart,317,-28,.02);
      if (random(0,1)<.35) voice(cart,random(780,1020),-31,.087,{q:5,to:633,delay:.053});
    }
    previousTurn=turn;
    pushing=rolling;

    if (time<nextMix) return;
    nextMix=time+1/30;
    const dx=(job.bay*48+24-state.player)/60, dz=state.lane/60;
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
    set(rack.gain,(blocked ? .33 : 1)/Math.hypot(1,distance/3.7));
    set(crew.pan,-.24*direction);
    set(cart.pan,clamp((state.offset?.[0] ?? -42)/180,-.42,.42));
    set(tyres.gain,rolling?pace*(.92+.16*Math.cos(axle)):0,.026);
    set(spray.gain,wet,.05);

    const work=phase==='work' ? clamp((progress-.3)*2.1,0,1) : 0;
    const isolated=step ? 1 : work, repaired=step ? work : 0;
    const strain=1+.24*(state.pressure??0)+.18*(state.shock??0);
    const standby=type==='power' ? 1-.48*isolated : type==='fire' ? .16+.36*isolated : .52*coast;
    const speed=1-.64*standby;
    const focus=state.scan || (phase==='work' && state.precision);
    set(air.gain,Math.max(.93*standby,focus ? .52 : phase==='work' ? .73 : 1),.12);
    set(banks.gain,1-.9*standby,.24);
    set(plantPan.pan,state.station===1 ? -.23 : 0,.25);
    set(plant.gain,(1-.61*standby)*((state.station===1?1.85:1)+.19*Math.sin(.51*time)),.32);
    set(bladeL,speed*(433+11*Math.sin(.89*time)),.32);
    set(bladeR,speed*(510+14*Math.sin(.71*time)),.32);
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
      for (const source of playing) source.stop(waiting ? now : now+.027);
      stroke=3;
      previousBeat=undefined;
      pushing=false;
      tyres.gain.setTargetAtTime(0,now,.01);
      nextMix=0;
    }
    if (open) ctx.resume().catch(()=>{});
    else suspend=setTimeout(()=>ctx.suspend().catch(()=>{}),60);
  }
  return {play,update,gate};
}
