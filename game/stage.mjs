import {
  Color, DirectionalLight, EquirectangularReflectionMapping, FogExp2, Group,
  HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFShadowMap, PointLight, Scene, TubeGeometry, Vector3, WebGLRenderer, CurvePath,
  LineCurve3, BoxGeometry, InstancedMesh, Matrix4, SpotLight,
} from 'three';
import { bays } from './hall.mjs';
import { overview } from './world.mjs';
import { incident, createShift, routes } from './shift.mjs';
import { createLens, inAisle } from './lens.mjs';
import { objective, operatorPosition } from './hero.mjs';
import { valveStroke } from './drive.mjs';
import { aisleMap } from './aisle-map.mjs';
import { safetyMarks } from './safety-marks.mjs';
import { echoField } from './echo-field.mjs';
import { controlPoint, usesVisor } from './visor.mjs';
import { createRig } from './rig.mjs';
import { createTracks } from './tracks.mjs';
import { createService } from './service.mjs';
import { createIncidents } from './incidents.mjs';
import { fireOutput } from './plume.mjs';
import { createArchitecture } from './architecture.mjs';
import { createDistricts } from './districts.mjs';
import { createFixtures, patchHit } from './field-fixtures.mjs';
import { finishPlant, lightProbe, raisedFloor, wear } from './surfaces.mjs';
import { rackRow } from './rack-row.mjs';
import { createInserts } from './inserts.mjs';
import { createTracer } from './tracer.mjs';
import { bouncePass } from './bounce.mjs';
import { createSubstation } from './substation.mjs';
import { createCeiling } from './ceiling.mjs';
import { createUmbilicals } from './umbilicals.mjs';
import { indirectLight } from './radiance.mjs';
import { createHandset } from './handset.mjs';
import { createHandover } from './handover.mjs';
import { createWeather } from './weather.mjs';
import { createBufferBank } from './buffer.mjs';
import { createImager } from './imager.mjs';
import { westSun } from './lighting-layout.mjs';
import { frontWeather, gridDown, returnAge } from './squall.mjs';
import { returnRun, spray, westWindow } from './director.mjs';

const { clamp, smoothstep } = MathUtils;

function luminaires(scene, compact, illumination) {
  const ambient=new HemisphereLight(0xd6e3ee,0x9c9390,.75);
  const key=new DirectionalLight(0xffefd7,2.34);
  const returnLight=new DirectionalLight(0xb4dbff,1.41);
  const fault=new PointLight(0xff5f1e,0,4.5,2);
  const bridge=new PointLight(0xa1eaff,0,4.2,2);
  const lamp=new SpotLight(0xe6f4ff,0,9,.363,.79,2);
  const direction=new Vector3();
  key.position.fromArray(westSun).multiplyScalar(7.31);
  returnLight.position.set(4,5.2,-3.7);
  scene.add(ambient,key,key.target,returnLight,fault,bridge,lamp,lamp.target);
  key.castShadow=true;
  key.shadow.mapSize.setScalar(compact?1024:2048);
  Object.assign(key.shadow.camera,{near:.12,far:22,left:-7,right:7,top:6.6,bottom:-3.8});
  key.shadow.normalBias=.009;
  key.shadow.bias=-.00022;
  key.shadow.radius=3.65;
  key.shadow.camera.updateProjectionMatrix();
  const ticks = new InstancedMesh(new BoxGeometry(.36,.014,.036),
    new MeshBasicMaterial({toneMapped:false}),36);
  const matrix = new Matrix4(), color = new Color();
  for(let n=0;n<36;n++) {
    ticks.setMatrixAt(n,matrix.makeTranslation((n%18)*.8-5.32,.011,n<18?1.45:2.96));
    ticks.setColorAt(n,color);
  }
  scene.add(ticks);
  const colors={coolant:0x2efbe1,power:0x72a0ff,thermal:0xff4b19,fire:0xff7a22};
  const height={coolant:.51,power:1.16,thermal:1.47,fire:.99};
  return (state,job,time,dt,restored,scan,circuit,camera,helmet)=>{
    const {phase,step,shock,storm}=state;
    const ticket=state.aisle?.tickets[job.type];
    const anchorX=state.aisle?Math.round(state.player/60*8)/8:0;
    const anchorZ=state.aisle?Math.round(state.lane/60*8)/8:0;
    key.target.position.set(anchorX,0,anchorZ);
    key.position.set(anchorX+westSun[0]*7.31,westSun[1]*7.31,anchorZ+westSun[2]*7.31);
    const listening=phase==='listen';
    const boot=state.aisle?!ticket||ticket.done:phase==='clear'||phase==='done'||phase==='hunt'||listening;
    const on=circuit?0:boot ? Math.max(0,1-restored*1.2) : 1;
    const power=state.plant?Number(!state.plant.sites[2].step):job.type==='power' && !step ? on : 0;
    const fire=job.type==='fire'?on:0;
    const sag=state.grid?.spin===0 ? 1-.19*smoothstep(state.grid.surge,15,57) : 1;
    const squall=frontWeather(state.plant,state.reduced);
    const cut=gridDown(state.plant);
    const flash=state.reduced?0:storm?.flash??squall?.flash??0;
    const age=squall?returnAge(state,time):Infinity;
    const base=state.plant?state.plant.trip?.22:cut?.38+.19*state.plant.load+.29*flash:.7+.3*state.plant.load-.045*power:
      listening?.49:storm ? .42+.62*storm.power-.137*storm.rain :
      circuit ? (.295+.705*circuit.energy)*sag : 1-.18*power-.17*fire;
    const intensity=base*(1-.57*scan)*(state.patrol ? .75 : 1);
    const easing=state.reduced||state.replaying||cut?1:1-Math.exp(-dt*8);
    const x=job.bay*.8+.4;
    const tending=phase==='repair'||phase==='work';
    if(state.patrol?.lamp||state.hero?.lamp&&state.station==null&&state.inspect==null&&!state.patrol) {
      let length=listening?3.7:state.soundDistance??2;
      if(state.patrol) {
        lamp.position.copy(camera.position);
        camera.getWorldDirection(direction);
      } else if(tending) {
        lamp.position.copy(helmet);
        controlPoint(direction,state,job).sub(helmet);
        length=direction.length();
        direction.normalize();
      } else {
        const {yaw,pitch}=state.hero;
        lamp.position.set(state.player/60,state.ponytail?1.6:1.71,state.lane/60);
        direction.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
      }
      lamp.position.y+=.07;
      lamp.target.position.copy(lamp.position).add(direction);
      lamp.intensity=tending&&!state.patrol?clamp(length*length*1.45,.26,2.1):clamp(1.15*length+.3,1.8,5.35);
    } else lamp.intensity=0;
    illumination.value.x=intensity;
    ambient.intensity+=(.21*intensity-ambient.intensity)*easing;
    key.intensity+=(.93*intensity-key.intensity)*easing;
    scene.environmentIntensity+=(.48*intensity-scene.environmentIntensity)*easing;
    returnLight.intensity+=(.64*base*(1-.46*scan)-returnLight.intensity)*easing;
    fault.position.set(x,height[job.type],fire?.68:.53);
    fault.distance=fire?6.8:4.5;
    fault.color.setHex(colors[job.type]);
    if(state.precision&&!fire)fault.color.setHex(0x7effc7);
    const progress=phase==='work'?state.progress:0;
    const flow=job.type==='coolant'&&!step?1-(ticket?.progress??valveStroke(progress,state.ratchet).closed):0;
    const strength=fire ? 14.1*fireOutput(step?1:progress,step?progress:0,state.pressure,state.reduced?1.25:time).flux :
      (job.type==='coolant'?.14+.49*flow:job.type==='power'?.67:1.14)*(.9+.12*Math.sin(time*4))*
      (step?.53:1)*(1+state.pressure*.66);
    fault.intensity=fire&&boot?0:(on*strength+shock*.45)*(usesVisor(state)&&!fire?.109:1);
    bridge.position.set(x,1.41,.8);
    bridge.distance=4.2;
    bridge.color.setHex(0xa1eaff);
    bridge.intensity=scan*.91;
    if(!fire&&!boot&&!scan&&!state.plant&&!circuit) {
      const gap=Math.hypot((state.player-job.target)/60,state.lane/60-64/60);
      const near=tending?1:1-smoothstep(gap,.18,1.44);
      bridge.position.set(x-.43,height[job.type]+.68,1.02);
      bridge.color.setHex(0xfff0cf);
      bridge.intensity=near*intensity*1.41;
    }
    if(listening&&state.echo.pins.length){
      const pin=state.echo.pins.at(-1);
      bridge.position.set(pin.x,.19,pin.z);
      bridge.color.setHex(state.echo.pins.length===1?0x69ffec:0xffb547);
      bridge.intensity=.12+.26*(state.reduced?0:Math.max(0,1-(time-pin.time)*1.9));
    }
    if(state.plant) {
      const p=state.plant;
      const [loop,fan]=p.sites;
      fault.position.set(state.jobs[0][1]*.8+.4,.57,.59);
      fault.color.setHex(0x64dcff);
      fault.intensity=loop.done||p.trip?0:loop.step?.09:.26;
      const heat=Math.max(0,p.temp-27)/13;
      bridge.position.set(state.jobs[1][1]*.8+.4,1.84,.48);
      bridge.color.setHex(p.alert>=2?0xff5421:0xffb457);
      bridge.intensity=fan.done||p.trip?0:.16+heat*.32;
      if(!p.trip&&age>=0&&age<2.4){
        bridge.position.set(-5.2+age*5.5,1.42,1.22);
        bridge.color.setHex(0x9dd5ff);
        bridge.intensity=1.7*(1-age/2.4);
      }
    }
    if(fire && !scan && !boot) {
      bridge.position.set(x+.14,1.72,.41);
      bridge.color.setHex(0xff5421);
      bridge.intensity=fault.intensity*.254;
    }
    if(boot && restored<2.7 && age>=2.4) {
      const center=clamp(x+Math.sin(restored*2)*restored*3.18,-5.4,6.5);
      bridge.position.set(center,1.07,.73);
      bridge.intensity=1.39*Math.max(0,1-restored/2.7);
    }
    if(storm) {
      fault.position.set(-6.94,3.19,-.65);
      fault.distance=13;
      fault.color.setHex(0xaddaff);
      fault.intensity=2.7+flash*47;
      const recovering=storm.phase==='recovery';
      const sweep=4-storm.remaining;
      const braking=storm.stage===2&&!recovering;
      bridge.position.set(recovering?Math.min(7,-5.2+sweep*4.5):braking?-1.55:-5.6,
        braking?2.16:1.37,braking?3.27:1.64);
      bridge.color.setHex(storm.phase==='lost'?0xff6039:storm.power>.5?0x84eeff:0xffba50);
      bridge.intensity=recovering?3.51*Math.max(0,1-sweep*.23):braking?2.1+storm.flywheel*.019:.88;
    } else if(circuit){
      const {grid}=state;
      const trip=grid.phase==='tripped'||grid.phase==='locked';
      const stable=grid.phase==='stable';
      const restoredX=-4.7+Math.min(1,restored/2.12)*12.6;
      bridge.position.set(stable?restoredX:Math.sin(time)*2.2,.87,1.38);
      bridge.color.setHex(trip?0xff542b:stable?0xc4fffc:0x60b5ff);
      bridge.intensity=stable ? 2.85*Math.max(0,1-restored/3) : trip ? 2.15 : .97;
      fault.color.setHex(trip?0xff523b:grid.bypass?0xfbc481:0x64eddf);
      fault.position.set(-4.32,1.1,.94);
      fault.intensity=.5+(grid.bypass?.46:0)+grid.surge*.022;
    }
    for(let n=0;n<36;n++){
      const u=(n%18)*.8-5.32;
      const distance=Math.abs(u-x);
      const pulse=boot && restored<2.8 ? Math.exp(-Math.abs(distance-restored*4.7)*1.8) : 0;
      color.setHex(fire?0xf17336:power?0x75ccfc:0x91dddb);
      if(circuit)color.setHex(circuit.energy<.25?0xffa246:0x6cfde4);
      const live=!storm||storm.live[Math.floor(n%18/6)];
      if(state.plant?.alert) {
        const {alert,trip}=state.plant;
        color.setHex(alert>=3?0xff5123:0xffac35);
        const sweep=state.reduced||trip?0:.21*Math.cos(u*1.24+time*4.86);
        ticks.setColorAt(n,color.multiplyScalar(.24+.29*alert+sweep));
      } else {
        if(cut)color.setHex(0xffb046);
        ticks.setColorAt(n,color.multiplyScalar(cut?.93:live?.25+.46*power+.41*fire+1.56*pulse:.015));
      }
    }
    ticks.instanceColor.needsUpdate=true;
    return flash>0||age>=0&&age<2.7&&!state.plant?.trip;
  };
}

function routeLines(scene) {
  const root=new Group();
  scene.add(root);
  const foot=new MeshBasicMaterial({color:0x44efda,transparent:true,opacity:.76});
  const cart=new MeshBasicMaterial({color:0xffbf32,transparent:true,opacity:.9});
  let previous;
  function line(points, material) {
    const path=new CurvePath();
    for(let i=1;i<points.length;i++) {
      const a=points[i-1], b=points[i];
      if(a[0]===b[0]&&a[1]===b[1])continue;
      path.add(new LineCurve3(new Vector3(a[0],.038,a[1]),new Vector3(b[0],.038,b[1])));
    }
    if(path.curves.length)root.add(new Mesh(new TubeGeometry(path,72,.015,5,false),material));
  }
  return (state,job)=>{
    const {phase,player,parked}=state;
    root.visible=!state.hero&&phase==='route'&&state.inspect==null&&state.station==null;
    if(!root.visible) {previous=null;return}
    const signature=[player,parked,job.target].join('/');
    if(signature===previous)return;
    previous=signature;
    for(const child of root.children)child.geometry.dispose();
    root.clear();
    const fire=job.type==='fire';
    const u=player/60, v=64/60, ramp=(fire?159:130)/60, w=job.target/60, p=(parked??player)/60;
    line(fire?[[u,v],[u,ramp],[w,ramp],[w,v]]:[[u,v],[w,v]],foot);
    if(!routes(state).blocked&&(!state.challenge||state.cartCharges)){
      const collect=fire&&p!==u?[[u,v],[u,ramp],[p,ramp],[p,v]]:[[u,v],[p,v]];
      line([...collect,[p,ramp],[w,ramp],[w,v]],cart);
    }
  };
}

function beacon(marker,lens,canvas) {
  let position;
  let label='';
  let safe;
  const panels=['systems','tools','overview','plant','dispatch','move'].map(id=>document.getElementById(id));
  return {
    reset() {safe=null},
    position(state,job) {
      const visible=!state.aisle&&!state.patrol&&state.station==null&&state.inspect==null&&
        ['ready','route','walk'].includes(state.phase);
      marker.hidden=!visible;
      if(!visible) {position=undefined;return}
      const goal=state.hero&&objective(state,job);
      const remote=job.type==='fire'&&(goal||state.phase!=='ready');
      const x=goal?.targetX??(remote?job.target/60-.23:job.bay*.8+.4);
      const level=goal?.kind==='take'?1.28:goal?.kind==='park'?.19:remote?1.31:2.22;
      const [u,v,d]=lens.project(x,level,goal?.targetZ??(remote?.5:.02));
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const overhead=state.hero?.command;
      const behind=goal&&!overhead&&(d>1||d< -1||Math.abs(goal.bearing)>Math.PI*.55);
      const edge=goal?Math.min(w/2,91):48;
      let px=behind?(goal.bearing<0?edge:w-edge):clamp(u,edge,w-edge);
      const stamp=state.phase+':'+w+':'+h;
      if(safe?.stamp!==stamp){
        safe={stamp,boxes:panels.map(p=>p.getBoundingClientRect())};
      }
      const topAt=x=>Math.max(8,...safe.boxes.slice(0,4).filter(b=>x>b.left-edge&&x<b.right+edge).map(b=>b.bottom));
      const pad=safe.boxes[5];
      const low=Math.min(h-42,safe.boxes[4].top-9);
      const ideal=behind?h*.48:v-15;
      let py=clamp(ideal,topAt(px)+41,low);
      if(pad.width&&px<pad.right+edge&&py>pad.top-8&&py<pad.bottom+40){
        if(pad.top-8>=topAt(px)+41)py=pad.top-8;
        else {
          px=pad.right+edge;
          py=clamp(ideal,topAt(px)+41,low);
        }
      }
      position=[px,py-20];
      marker.style.transform='translate3d('+px.toFixed(1)+'px,'+py.toFixed(1)+'px,0) translate(-50%,-100%)';
      const value=goal?goal.label+(goal.close?'':' · '+goal.distance.toFixed(1)+' m'):remote?'EXIT':job.rack;
      const arrow=goal&&!goal.close?'↑':'!';
      const flag=marker.firstElementChild;
      if(flag.textContent!==arrow)flag.textContent=arrow;
      flag.style.transform=arrow==='↑'?'rotate('+(overhead?goal.yaw:goal.bearing).toFixed(2)+'rad)':'';
      marker.classList.toggle('near',Boolean(goal?.close));
      if(value!==label) {
        label=value;
        marker.querySelector('span').textContent=label;
      }
    },
    hit(x,y) {return position && Math.hypot(x-position[0],y-position[1])<42;},
  };
}

function yieldFrame() {
  return globalThis.scheduler?.yield?.() ?? new Promise(resolve=>setTimeout(resolve,0));
}

export async function createStage(canvas,map,marker,context) {
  const compact=canvas.clientWidth<750||canvas.clientHeight<500;
  const renderer=new WebGLRenderer({canvas,context,antialias:true,alpha:false,powerPreference:'high-performance'});
  const plates=createInserts({compact});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=PCFShadowMap;
  renderer.toneMapping=NeutralToneMapping;
  renderer.toneMappingExposure=1.06;
  const scene=new Scene();
  scene.background=new Color(0x535f65);
  scene.fog=new FogExp2(0xadb6ac,.013);
  // Prefiltering the probe in Three requires renderable half-float targets.
  // The baked hall irradiance and local fittings don't need that extension.
  if(renderer.extensions.has('EXT_color_buffer_float')) {
    scene.environment=lightProbe();
    scene.environment.mapping=EquirectangularReflectionMapping;
    scene.environmentIntensity=.85;
  }
  const lens=createLens(canvas);
  scene.add(lens.camera);
  const handset=createHandset(lens.camera);
  await yieldFrame();
  lens.camera.layers.enable(1);
  const bounce=bouncePass(renderer,lens.camera,compact);
  const mainRow=new Group();
  scene.add(mainRow);
  const hall=new Group();
  scene.add(hall);
  const worn=wear();
  const illumination={value:new Vector3(1,1,1)};
  const lights=luminaires(scene,compact,illumination);
  const structure=new Group();
  scene.add(structure);
  const {foreground,otherAisles,exhaust,extractors,feed}=createArchitecture(structure,worn);
  await yieldFrame();
  const scenery=new Group();
  scene.add(scenery);
  const weather=createWeather(scenery);
  await yieldFrame();
  const floor=raisedFloor(scene,renderer,worn,compact);
  await yieldFrame();
  const looms=createUmbilicals(mainRow);
  const roof=new Group();
  scene.add(roof);
  const ceiling=createCeiling(roof);
  roof.traverse(node=>node.layers.set(2));
  await yieldFrame();
  const service=createService(structure);
  const handover=createHandover(scenery);
  await yieldFrame();
  const cabinets=rackRow(mainRow,worn,compact,await plates);
  const extended=new Group();
  scene.add(extended);
  const districts=createDistricts(extended,worn,compact);
  const fixtures=createFixtures(extended);
  finishPlant(mainRow,worn,illumination);
  finishPlant(structure,worn,illumination);
  await yieldFrame();
  const crew=createRig(hall);
  await yieldFrame();
  const tracks=createTracks(hall);
  const damage=new Group();
  hall.add(damage);
  const second=new Group();
  second.visible=false;
  hall.add(second);
  await yieldFrame();
  const lead=createRig(second,true);
  const leadTracks=createTracks(second);
  const calls=createIncidents(damage,floor.reflection,compact,ceiling.radiance);
  const scanner=createTracer(hall);
  const path=routeLines(hall);
  const limits=safetyMarks(hall);
  const echo=echoField(hall);
  const alarm=beacon(marker,lens,canvas);
  const substation=createSubstation(scene);
  const buffer=createBufferBank(scene);
  const probe=document.getElementById('probe');
  let imager;
  await yieldFrame();
  let lastMap, current, upper, lower, ratio, frames=0, late=0, cool=0;

  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const pixels=w*h;
    upper=Math.min(devicePixelRatio,2,Math.sqrt((compact?1130000:2880000)/pixels));
    lower=Math.min(upper,Math.max(.62,Math.sqrt(740000/pixels)));
    ratio=upper;
    frames=late=cool=0;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    floor.resize(w,h);
    alarm.reset();
    lens.resize();
  }
  resize();

  // Use a rolling window of animation frames only; a deliberately idle 30 Hz
  // hall should never be mistaken for a struggling GPU. Resize infrequently.
  function adapt(dt) {
    if (dt<=0 || dt>=.1 || lower>=upper) return;
    frames++;
    if (dt>.023)late++;
    if (frames<96)return;
    const before=ratio;
    if(late>13) {
      ratio=Math.max(lower,ratio*.855);
      cool=0;
    } else if(late<3){
      if(++cool>=2) {
        ratio=Math.min(upper,ratio*1.085);
        cool=0;
      }
    } else cool=0;
    if(Math.abs(before-ratio)>.012)renderer.setPixelRatio(ratio);
    frames=late=0;
  }

  const warm=createShift(true,false,()=>.31);
  warm.reduced=true;
  for(let n=warm.jobs.length-1;n>=0;n--) {
    warm.index=n;
    calls.update(warm,incident(warm),0,0);
  }
  const indirect=indirectLight(scene,ceiling,cabinets);
  await yieldFrame();
  await bounce.prepare(scene);
  await yieldFrame();
  const textures=new Set();
  scene.traverse(({material})=>{
    if(!material)return;
    for(const item of [material.map,material.roughnessMap,material.bumpMap,material.metalnessMap,material.normalMap]){
      if(item&&!item.isRenderTargetTexture)textures.add(item);
    }
  });
  for(const texture of textures) {
    renderer.initTexture(texture);
    if(texture.image?.width>=512)await yieldFrame();
  }

  function draw(state,ms,dt,cameraDt=dt) {
    const job=incident(state);
    const field=state.aisle;
    const ticket=field?.tickets[job.type];
    extended.visible=!!field;
    scenery.visible=structure.visible=roof.visible=!field;
    scene.fog.density=field&&!state.hero.command?.024:.013;
    const {phase,inspect,station,player,reduced}=state;
    const search=state.sweep;
    // Keep the alarm, dimmed lamps and fault geometry latent until tagged.
    if(search)Object.assign(job,{bay:inspect,type:'thermal'});
    if(phase==='listen')Object.assign(job,{bay:-30,type:'thermal'});
    const fixed=field?!ticket||ticket.done:phase==='clear'||phase==='done'||state.grid?.phase==='stable';
    const time=reduced?0:ms/1000;
    const restored=fixed?reduced?10:Math.max(0,time-(state.restoredAt??time)):Infinity;
    const circuit=substation(state,time,dt);
    tip=null;
    buffer.update(state);
    if(circuit) {
      const pressing=circuit.pulse>0&&circuit.pulse<1;
      crew.update({...state,grid:state.grid??state.storm,phase:pressing?'work':'repair',progress:circuit.pulse,step:0},
        {type:'fire',target:state.player,action:'Suppress',control:state.grid?.focus??state.focus??1},time,dt);
    } else tip=crew.update(state,job,time,dt);
    second.visible=!!state.partner;
    if(second.visible&&field){
      const p=state.partner;
      const task=incident(p);
      lead.update(p,task,time,dt,state);
      leadTracks.update(p,task,time,dt,calls.splashAt);
    }else if(second.visible){
      const frame={...state.partner,index:0,jobs:state.jobs,order:state.order,signals:state.signals,
        alternate:state.alternate,measured:true,replaying:true,reduced,plant:state.plant,
        route:null,history:state.history};
      const task=incident(frame);
      // A held take uses the original garment and stance time, while the
      // chronograph reads the shared plant. It never advances either solver.
      const at=frame.clock+Math.max(0,state.plant.time-state.plant.finishAt);
      lead.update(frame,task,at,0,state);
      leadTracks.update(frame,task,at,0);
    }
    const {rotation:{x:pitch,y:yaw},position:{x:eyeX,z:eyeZ},fov}=lens.camera;
    const moving=lens.follow(state,job,time,cameraDt,crew.visor,lead.visor);
    if(field){
      districts(lens.camera,time,state);
      fixtures(state,time,lens.camera);
    }
    const eye=Boolean(state.patrol)&&!lens.transitioning();
    const direct=inAisle(state);
    const serviceView=state.hero&&station==null&&inspect==null&&!state.replayAngle&&
      job.type!=='fire'&&(phase==='repair'||phase==='work'||!!state.patrol);
    const insert=state.replayAngle===westWindow||state.replayAngle===returnRun||state.replayAngle===spray;
    const interior=eye||direct||serviceView||usesVisor(state)||lens.watchLevel()||state.replayAngle===4||state.replayAngle===6||insert;
    const twoShot=state.replayAngle===5;
    const aboveRoof=state.hero&&!state.replayAngle&&lens.camera.position.y>3.15;
    const ceilingVisible=interior&&!aboveRoof||state.replayAngle===1&&station==null;
    if(ceilingVisible)lens.camera.layers.enable(2);
    else lens.camera.layers.disable(2);
    if(eye)lens.camera.layers.enable(3);
    else lens.camera.layers.disable(3);
    handset.update(state,job,time,dt);
    if(!state.replaying&&!reduced&&((direct?state.speed>.01:phase==='walk')||phase==='work'||state.storm?.remaining>0||state.patrol?.speed>.1))adapt(dt);
    mainRow.visible=station==null;
    hall.visible=mainRow.visible&&!search;
    exhaust.visible=Boolean(state.patrol||direct||serviceView||state.replayAngle===4||state.replayAngle===6||insert);
    damage.visible=!circuit&&(!field||!!ticket);
    foreground.visible=interior||!twoShot&&!lens.transitioning()&&station==null && lens.camera.position.y>2.26 && !(job.type==='fire'&&
      (phase==='repair'||phase==='work'));
    otherAisles.visible=interior||!twoShot&&!lens.transitioning()&&station==null && lens.camera.position.y>3.84 &&
      !(inspect!=null||phase==='repair'||phase==='work'||phase==='walk');
    const scan=scanner(state,job,time,dt);
    const changingLight=lights(state,job,time,dt,restored,scan,circuit,lens.camera,crew.visor);
    const {hero,partner}=state;
    // Direct play stays in walk at rest. Dragging turns the lens without setting a key or aim.
    const looking=lens.camera.fov!==fov||lens.camera.rotation.x!==pitch||lens.camera.rotation.y!==yaw||
      hero?.command&&(lens.camera.position.x!==eyeX||lens.camera.position.z!==eyeZ);
    const fullRate=state.replaying||moving||phase==='work'||state.storm?.remaining>0||changingLight||
      (direct||hero?.command?looking||state.speed>.01||hero.aim!=null||hero.keys.size>0||
        partner?.speed>.01||partner?.phase==='work':phase==='walk');
    floor.update(state,job,time,fullRate);
    cabinets.update(state,job,time,restored,circuit);
    feed(cabinets.returnPower);
    ceiling.update(state,job,time,dt);
    if(!field)weather.update(state,job,time,dt);
    looms.update(state,job,time,dt);
    if(!field){
      service.update(state,job,time,dt);
      extractors(state,job,time,dt);
      handover.update(state,job,time,dt);
    }
    indirect(illumination.value.x,state);
    if(!circuit&&!search) {
      tracks.update(state,job,time,dt,calls.splashAt);
      if(damage.visible)calls.update(state,job,time,dt,state.partner&&(!field||ticket?.owner==='partner')?lead.spanner:crew.spanner);
    }
    path(state,job);
    limits(state,job,time);
    echo(state,time,canvas.height);
    alarm.position(state,job);
    current=job.bay;
    if(search&&!state.replaying) {
      const [x,y]=lens.project(inspect*.8+.4,.206+search.row*.0889,.048);
      probe.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
    if(search&&state.infrared){
      imager??=createImager(renderer,lens.camera);
      imager(scene,state);
    } else bounce.draw(scene,damage.visible&&hall.visible?calls:null,state,job,time);
    if(field){lastMap=null;return moving}
    const markerPosition=state.patrol?state.patrol.x*60:player;
    const selected=state.patrol?state.patrol.selected:inspect;
    const pilot=state.hero&&!state.patrol&&station==null&&inspect==null;
    const other=state.partner&&operatorPosition(state.partner);
    const key=[Math.round(markerPosition),job.bay,fixed,selected,!!search,state.grid?.event,state.storm?.live.join(''),
      phase==='listen'&&state.echo.pins.length,phase==='listen'&&state.echo.field,
      state.plant&&state.plant.sites.map(site=>site.done?2:site.step).join(''),
      other&&Math.round(other[0]*60),other&&Math.round(other[1]*60),
      pilot&&Math.round(state.lane),pilot&&Math.round(state.hero.yaw*32),pilot&&state.collecting,
      pilot&&state.hero.pushing,pilot&&Math.round(state.hero.cartYaw*20)].join('/');
    if (lastMap!==key) {
      if(pilot)aisleMap(map,state,job,fixed||phase==='listen');
      else overview(map,markerPosition,job.bay,fixed||circuit||search,selected,state.grid||state.storm);
      lastMap=key;
    }
    return moving;
  }

  function pickRack(x,y,tops=false) {
    const bay=lens.onRack(x,y,tops);
    return bays.includes(bay)?bay:undefined;
  }
  function ripple(x,y) {
    if(lens.camera.position.z<=0)return false;
    const point=lens.onFloorTile(x,y);
    return damage.visible&&hall.visible&&point&&calls.splashAt(...point,1.47,true);
  }
  let tip;
  const fallback=new Vector3();
  function contact(state,job) {
    // The key turns about the hub; the spanner carries the collar in.
    const valve=job.action==='Close valve';
    if(job.action==='Fit seal'&&state.progress<.16)return;
    const fixed=valve||job.solution==='Clear vent';
    const pin=tip&&!fixed?tip:controlPoint(fallback,state,job);
    if(valve)pin.z=.241;
    const [x,y,depth]=lens.project(pin.x,pin.y,pin.z);
    if(Math.abs(depth)>1||x<0||x>canvas.clientWidth||y<0||y>canvas.clientHeight)return;
    if(!valve)return {x,y};
    const [u,v]=lens.project(pin.x,pin.y+.125,pin.z);
    const diameter=2*Math.hypot(u-x,v-y)+19;
    if(!crew.valveKey.visible||state.progress<.16||state.progress>.87)return {x,y,diameter};
    const end=crew.valveKey.localToWorld(fallback.set(-.168,0,-.092));
    const [a,b]=lens.project(end.x,end.y,end.z);
    return {x,y,diameter,lever:Math.atan2(b-y,a-x)};
  }
  return {
    draw, resize, pickRack, contact, ripple, orbit:lens.orbit, home:lens.home,tug:looms.tug,resetMarker:alarm.reset,
    patchHit:(ticket,x,y)=>patchHit(lens,ticket,x,y),
    pickCable:(x,y)=>looms.pick(lens.camera,2*x/canvas.clientWidth-1,1-2*y/canvas.clientHeight),
    pickFloor:lens.onFloorTile,hitsHero:lens.onHero,hitsAlarm:alarm.hit,
    hitsRack:(x,y)=>alarm.hit(x,y)||pickRack(x,y)===current,
  };
}
