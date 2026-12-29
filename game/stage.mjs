import {
  Color, DirectionalLight, EquirectangularReflectionMapping, FogExp2, Group,
  HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, NeutralToneMapping,
  PCFShadowMap, PointLight, Scene, TubeGeometry, Vector3, WebGLRenderer, CurvePath,
  LineCurve3, BoxGeometry, InstancedMesh, Matrix4,
} from 'three';
import { bays } from './hall.mjs';
import { overview } from './world.mjs';
import { incident } from './shift.mjs';
import { createLens } from './lens.mjs';
import { createRig } from './rig.mjs';
import { createService } from './service.mjs';
import { createIncidents } from './incidents.mjs';
import { createArchitecture } from './architecture.mjs';
import { lightProbe, raisedFloor, wear } from './surfaces.mjs';
import { rackRow } from './rack-row.mjs';
import { createTracer } from './tracer.mjs';

const { clamp, smoothstep } = MathUtils;

function luminaires(scene, compact) {
  const ambient=new HemisphereLight(0xc4e2f6,0x889095,1.12);
  const key=new DirectionalLight(0xfff2da,2.14);
  const returnLight=new DirectionalLight(0xb5deff,1.13);
  const fault=new PointLight(0xff5f1e,0,4.5,2);
  const bridge=new PointLight(0xa1eaff,0,4.2,2);
  key.position.set(-3.8,8.4,4.4);
  returnLight.position.set(4,5.2,-3.7);
  scene.add(ambient,key,key.target,returnLight,fault,bridge);
  key.castShadow=true;
  key.shadow.mapSize.setScalar(compact?1024:2048);
  Object.assign(key.shadow.camera,{near:.5,far:24,left:-8,right:8,top:7,bottom:-7});
  key.shadow.normalBias=.013;
  key.shadow.bias=-.00022;
  key.shadow.radius=2.5;
  key.shadow.camera.updateProjectionMatrix();
  const ticks = new InstancedMesh(new BoxGeometry(.36,.014,.036),
    new MeshBasicMaterial({toneMapped:false}),36);
  const matrix = new Matrix4(), color = new Color();
  for(let n=0;n<36;n++) {
    ticks.setMatrixAt(n,matrix.makeTranslation((n%18)*.8-5.32,.011,n<18?1.45:2.96));
    ticks.setColorAt(n,color);
  }
  scene.add(ticks);
  const colors={coolant:0x65e2ff,power:0xffad42,thermal:0xff5623,fire:0xff7a22};
  const height={coolant:.51,power:1.16,thermal:1.47,fire:.99};
  return (state,job,time,dt,restored,scan)=>{
    const {phase,step,shock}=state;
    const boot=phase==='clear'||phase==='done';
    const on=boot ? Math.max(0,1-restored*1.2) : 1;
    const power=job.type==='power' && !step ? on : 0;
    const fire=job.type==='fire'?on:0;
    const intensity=1-.19*power-.12*fire-.58*scan;
    const easing=state.reduced?1:1-Math.exp(-dt*8);
    const x=job.bay*.8+.4;
    ambient.intensity+=(1.12*intensity-ambient.intensity)*easing;
    key.intensity+=(2.14*intensity-key.intensity)*easing;
    scene.environmentIntensity+=(.85*intensity-scene.environmentIntensity)*easing;
    returnLight.intensity+=(1.13*(1-.67*scan)-returnLight.intensity)*easing;
    fault.position.set(x,height[job.type],.53);
    fault.color.setHex(colors[job.type]);
    if(state.precision)fault.color.setHex(0x7effc7);
    const suppressing=job.type==='fire'&&step&&phase==='work';
    const live=step?.53:1;
    const strength=fire ? (1.64+.21*Math.sin(time*15)+.19*Math.sin(time*23))*
      (suppressing?1-smoothstep(state.progress,.22,.72):1) :
      (job.type==='coolant'?.22:job.type==='power'?.29:.46)*(.9+.12*Math.sin(time*4));
    fault.intensity=on*live*strength*(1+state.pressure*.66)+shock*.45;
    bridge.position.set(x,1.41,.8);
    bridge.intensity=scan*.91;
    if(boot && restored<2.7) {
      const center=clamp(x+Math.sin(restored*2)*restored*3.18,-5.4,6.5);
      bridge.position.set(center,1.07,.73);
      bridge.intensity=1.39*Math.max(0,1-restored/2.7);
    }
    for(let n=0;n<36;n++){
      const distance=Math.abs((n%18)*.8-5.32-x);
      const pulse=boot && restored<2.8 ? Math.exp(-Math.abs(distance-restored*4.7)*1.8) : 0;
      color.setHex(fire?0xf17336:power?0x75ccfc:0x91dddb);
      ticks.setColorAt(n,color.multiplyScalar(.25+.46*power+.41*fire+1.56*pulse));
    }
    ticks.instanceColor.needsUpdate=true;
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
    root.visible=phase==='route'&&state.inspect==null&&state.station==null;
    if(!root.visible) {previous=null;return}
    const signature=[player,parked,job.target].join('/');
    if(signature===previous)return;
    previous=signature;
    for(const child of root.children)child.geometry.dispose();
    root.clear();
    const fire=job.type==='fire';
    const u=player/60, v=64/60, ramp=(fire?159:130)/60, w=job.target/60, p=(parked??player)/60;
    line(fire?[[u,v],[u,ramp],[w,ramp],[w,v]]:[[u,v],[w,v]],foot);
    if(!state.challenge||state.cartCharges){
      const collect=fire&&p!==u?[[u,v],[u,ramp],[p,ramp],[p,v]]:[[u,v],[p,v]];
      line([...collect,[p,ramp],[w,ramp],[w,v]],cart);
    }
  };
}

function beacon(marker,lens,canvas) {
  let position;
  let label='';
  return {
    position(state,job) {
      const visible=state.station==null&&state.inspect==null&&
        ['ready','route','walk'].includes(state.phase);
      marker.hidden=!visible;
      if(!visible) {position=undefined;return}
      const remote=job.type==='fire'&&state.phase!=='ready';
      const x=remote?job.target/60-.23:job.bay*.8+.4;
      const [u,v]=lens.project(x,remote?1.31:2.22,remote?.5:.02);
      const w=canvas.clientWidth,h=canvas.clientHeight;
      const px=clamp(u,48,w-48);
      const py=clamp(v-16, h<500?72:w<540?142:97, h-126);
      position=[px,py-20];
      marker.style.transform='translate3d('+px.toFixed(1)+'px,'+py.toFixed(1)+'px,0) translate(-50%,-100%)';
      const value=remote?'EXIT':job.rack;
      if(value!==label) {
        label=value;
        marker.querySelector('span').textContent=label;
      }
    },
    hit(x,y) {return position && Math.hypot(x-position[0],y-position[1])<42;},
  };
}

export function createStage(canvas,map,marker) {
  const compact=canvas.clientWidth<750||canvas.clientHeight<500;
  const renderer=new WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=PCFShadowMap;
  renderer.toneMapping=NeutralToneMapping;
  renderer.toneMappingExposure=1.06;
  const scene=new Scene();
  scene.background=new Color(0x535f65);
  scene.fog=new FogExp2(0x7d919d,.017);
  scene.environment=lightProbe();
  scene.environment.mapping=EquirectangularReflectionMapping;
  scene.environmentIntensity=.85;
  const lens=createLens(canvas);
  const mainRow=new Group();
  scene.add(mainRow);
  const hall=new Group();
  scene.add(hall);
  const worn=wear();
  const lights=luminaires(scene,compact);
  const near=createArchitecture(scene,worn);
  const floor=raisedFloor(scene,renderer,worn,compact);
  const cabinets=rackRow(mainRow,worn);
  const service=createService(scene);
  const crew=createRig(hall);
  const calls=createIncidents(hall);
  const scanner=createTracer(hall);
  const path=routeLines(hall);
  const alarm=beacon(marker,lens,canvas);
  let lastMap, current;

  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(2400000/(w*h))));
    renderer.setSize(w,h,false);
    lens.resize();
  }
  resize();

  function draw(state,ms,dt) {
    const job=incident(state);
    const {phase,inspect,station,player,reduced}=state;
    const fixed=phase==='clear'||phase==='done';
    const time=reduced?0:ms/1000;
    const restored=fixed?reduced?10:Math.max(0,time-(state.restoredAt??time)):Infinity;
    const moving=lens.follow(state,job,time,dt);
    mainRow.visible=hall.visible=station==null;
    near.visible=station==null && lens.camera.position.y>2.18;
    const scan=scanner(state,job,time,dt);
    lights(state,job,time,dt,restored,scan);
    floor(state,job,time,moving||phase==='walk'||phase==='work');
    cabinets(state,job,time,restored);
    service.update(state,job,time,dt);
    crew.update(state,job,time,dt);
    calls.update(state,job,time,dt);
    path(state,job);
    alarm.position(state,job);
    current=job.bay;
    renderer.render(scene,lens.camera);
    const key=[Math.round(player),job.bay,fixed,inspect].join('/');
    if (lastMap!==key) {
      overview(map,player,job.bay,fixed,inspect);
      lastMap=key;
    }
    return moving;
  }

  function pickRack(x,y) {
    const bay=lens.onRack(x,y);
    return bays.includes(bay)?bay:undefined;
  }
  return {
    draw, resize, pickRack, orbit:lens.orbit, home:lens.home,
    hitsRack:(x,y)=>alarm.hit(x,y)||pickRack(x,y)===current,
  };
}
