// node scripts/measure-motion.mjs > motion.json
// Use --field for simulation routes, --baseline on the old rig to skip new grips.
// Pass local GLBs instead to compare the source clips without shipping a mesh.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { AnimationMixer, Group, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRig } from '../game/rig.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { enableHero } from '../game/hero.mjs';

const v=(x,y,z)=>new Vector3(x,y,z);
const round=x=>+x.toFixed(5);
const mm=(a,b)=>1000*a.distanceTo(b);
const palm=hand=>hand.localToWorld(v(0,-.076,.034));
function distribution(values) {
  const n=values.length;
  if(!n)return {n};
  if(!values.every(Number.isFinite))throw Error('Non-finite motion sample');
  values.sort((a,b)=>a-b);
  const at=p=>round(values[Math.ceil(n*p)-1]);
  return {n,min:round(values[0]),p50:at(.5),p95:at(.95),max:at(1)};
}

function sole(boot,plants,errors) {
  const heel=boot.localToWorld(v(0,0,-.063)),toe=boot.localToWorld(v(0,0,.189));
  if(Math.max(Math.abs(heel.y),Math.abs(toe.y))>.002)return plants.delete(boot);
  const first=plants.get(boot);
  if(first)errors.push(Math.max(mm(heel,first.heel),mm(toe,first.toe)));
  else plants.set(boot,{heel,toe});
}

async function source(file) {
  // Leave the embedded BIN chunk and animation data intact. No image decoding,
  // DOM shims or external I/O are needed for a skeleton-only read in Node.
  const bytes=readFileSync(file),end=20+bytes.readUInt32LE(12);
  const json=JSON.parse(bytes.subarray(20,end));
  for(const node of json.nodes){delete node.mesh;delete node.skin}
  const header=JSON.stringify(json);
  if(Buffer.byteLength(header)>end-20)throw Error('Cannot fit skeleton header');
  bytes.fill(32,20,end).write(header,20);
  const {scene,animations}=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const mixer=new AnimationMixer(scene);
  const at=name=>v().setFromMatrixPosition(scene.getObjectByName(name).matrixWorld);
  scene.updateMatrixWorld();
  const rest=Object.fromEntries(['root','pelvis','thigh_l','calf_l','foot_l','ball_l',
    'upperarm_l','lowerarm_l','hand_l','Head'].map(name=>[name,at(name).toArray().map(round)]));
  const clips={};
  for(const clip of animations) {
    if(!['Walk_Loop','Jog_Fwd_Loop','Push_Loop','PickUp_Table','Fixing_Kneeling'].includes(clip.name))continue;
    mixer.clipAction(clip).play();
    const samples=240,poses=[];
    for(let i=0;i<samples;i++) {
      mixer.setTime(clip.duration*i/samples);
      scene.updateMatrixWorld();
      const hip=at('pelvis'),arm=at('upperarm_l'),elbow=at('lowerarm_l'),hand=at('hand_l');
      const chest=arm.clone().sub(at('upperarm_r'));
      const foot=at('foot_l'),knee=at('calf_l'),thigh=at('thigh_l');
      // Direction retarget to the game leg, without the game's contact solver.
      const ankle=hip.clone().addScaledVector(thigh.clone().sub(hip).normalize(),.094)
        .addScaledVector(knee.clone().sub(thigh).normalize(),.423)
        .addScaledVector(foot.clone().sub(knee).normalize(),.409);
      poses.push({root:at('root'),hipX:hip.x,hipY:hip.y,handZ:hand.z-hip.z,
        bend:elbow.clone().sub(arm).angleTo(hand.clone().sub(elbow)),chest:Math.atan2(-chest.z,chest.x),
        wristSpan:hand.distanceTo(at('hand_r')),ankle,heel:foot.y,toe:at('ball_l').y});
    }
    mixer.stopAllAction();
    const stats=key=>distribution(poses.map(p=>p[key]));
    const data=clips[clip.name]={seconds:round(clip.duration),rootTravel:round(Math.max(...poses.map(
      p=>p.root.distanceTo(poses[0].root)))),pelvisY:stats('hipY'),elbowRad:stats('bend'),wristSpan:stats('wristSpan')};
    if(clip.name!=='Walk_Loop')continue;
    const slip=[],toe=stats('toe').min,heel=stats('heel').min;
    let first;
    for(const [i,p] of poses.entries()){
      if(p.heel>heel+.012||p.toe>toe+.012){first=null;continue}
      const point=v(p.ankle.x,0,p.ankle.z+1.4*i/samples);
      if(first)slip.push(point.distanceTo(first)*1000);
      else first=point;
    }
    data.retargetSlipMm=distribution(slip);
    data.midStanceSlipMm=distribution(poses.slice(37,61).map(({ankle},i)=>{
      const d=ankle.clone().sub(poses[36].ankle);
      return Math.hypot(d.x,d.z+1.4*(i+1)/samples)*1000;
    }));
    data.harmonics={};
    for(const key of ['handZ','chest','bend','hipX','hipY']){
      const terms=[0,0,0,0,0];
      for(const [i,p] of poses.entries()){
        const a=2*Math.PI*i/samples;
        [1,2*Math.cos(a),2*Math.sin(a),2*Math.cos(2*a),2*Math.sin(2*a)]
          .forEach((k,j)=>terms[j]+=k*p[key]/samples);
      }
      data.harmonics[key]=terms.map(round);
    }
  }
  return {file:basename(file),bytes:bytes.length,joints:json.skins[0].joints.length,count:animations.length,rest,clips};
}

function motion(hz,jo,baseline) {
  const scene=new Scene(),rig=createRig(scene),state=createShift(jo),job=incident(state);
  enableHero(state,job);
  const h=state.hero,dt=1/hz;
  Object.assign(state,{phase:'walk',aisle:true,carrying:[]});
  Object.assign(h,{bodyYaw:0,yaw:Math.PI});
  const find=name=>scene.getObjectsByProperty('name',name);
  const boots=find('Boot'),hands=find('Glove'),knees=find('Shin'),hips=find('Thigh');
  const sleeves=find('Sleeve'),elbows=find('Forearm');
  const cart=find('Field cart')[0],key=find('Valve key')[0],spanner=find('Collar spanner')[0];
  const errors={flatSole:[],bar:[],valve:[],spanner:[],kneeGap:[],legStretch:[],armStretch:[],walkElbowRad:[]};
  const plants=new Map(),cadence={};
  let time=0;
  function tick() {
    time+=dt;
    rig.update(state,job,time,dt);
    for(const i of [0,1]){
      errors.armStretch.push(Math.abs(elbows[i].scale.y-1)*253,Math.abs(sleeves[i].scale.y-1)*299);
      errors.legStretch.push(Math.abs(knees[i].scale.y-1)*409,Math.abs(hips[i].scale.y-1)*423);
      sole(boots[i],plants,errors.flatSole);
    }
  }
  tick();
  for(const [label,x,z,turn] of [['walk',0,1.78,0],['brisk',0,3.12,0],['back',0,-1.38,0],
    ['strafe',1.55,0,0],['pivot',0,0,2.8],['brake',0,0,0],['push',0,2.6,.83],['park',0,0,0]]) {
    h.pushing=label==='push';
    let start;
    for(let i=0;i<hz*2;i++) {
      h.bodyYaw+=turn*dt;
      h.yaw=Math.PI-h.bodyYaw;
      h.vx=x*Math.cos(h.bodyYaw)+z*Math.sin(h.bodyYaw);
      h.vz=z*Math.cos(h.bodyYaw)-x*Math.sin(h.bodyYaw);
      state.speed=Math.min(1,Math.hypot(x,z)/1.78);
      state.player+=h.vx*60*dt;
      state.lane+=h.vz*60*dt;
      if(h.pushing){
        h.cartYaw=h.bodyYaw;
        h.cartX=state.player/60+.87*Math.sin(h.cartYaw);
        h.cartZ=state.lane/60+.87*Math.cos(h.cartYaw);
      }
      tick();
      if(i===hz-1)start=state.footing[0];
      if(label==='walk'&&i>=hz)elbows.forEach((e,k)=>errors.walkElbowRad.push(
        e.position.clone().sub(sleeves[k].position).angleTo(hands[k].position.clone().sub(e.position))));
      if(h.pushing&&i>=.3*hz)hands.forEach((hand,k)=>errors.bar.push(
        mm(palm(hand),cart.localToWorld(v(k?.155:-.155,1.025,-.458)))));
    }
    cadence[label]=round(state.footing[0]-start);
  }
  if(!baseline){
    errors.tray=[];errors.reach=[];
    const world=(x,y,z)=>v(x,y,z).applyAxisAngle(v(0,1,0),h.bodyYaw).add(v(state.player/60,0,state.lane/60));
    for(const height of [1.08,.54,1.52]){
      for(let i=0;i<2*hz;i++){
        const t=i/hz,z=height===1.08?.57-.19*t:.59;
        const right=world(.12,height,z),left=world(-.12,height,z);
        state.contactGrip={weight:Math.min(1,t*4),right:right.toArray(),left:height===1.08?left.toArray():null};
        tick();
        if(t<.3)continue;
        if(height===1.08)errors.tray.push(mm(palm(hands[0]),left),mm(palm(hands[1]),right));
        else errors.reach.push(mm(palm(hands[1]),right));
      }
      state.contactGrip=null;
      for(let i=0;i<hz;i++)tick();
    }
  }
  h.free=false;
  plants.clear(); // Independent fixture setup, not a continuation of the walking route.
  state.player=job.target;
  state.lane=64;
  for(const step of [0,1]){
    Object.assign(state,{phase:'repair',progress:0,step});
    Object.assign(job,incident(state));
    for(let i=0;i<hz;i++)tick();
    state.phase='work';
    for(let i=0;i<=2*hz;i++){
      state.progress=i/(hz*2);
      tick();
      if(state.progress<.16||state.progress>.87)continue;
      if(step)errors.spanner.push(mm(palm(hands[0]),spanner.localToWorld(v(-.144,0,-.1))));
      else hands.forEach((hand,k)=>errors.valve.push(mm(palm(hand),key.localToWorld(v(k?.111:-.111,0,-.092)))));
      knees[0].updateWorldMatrix(true,false);
      const p=v(),vertices=knees[0].geometry.attributes.position;
      let min=Infinity;
      for(let j=0;j<vertices.count;j++)min=Math.min(min,p.fromBufferAttribute(vertices,j).applyMatrix4(knees[0].matrixWorld).y);
      errors.kneeGap.push(min*1000);
    }
  }
  return {hz,actor:jo?'Jo':'Max',cadence,...Object.fromEntries(Object.entries(errors).map(([k,a])=>[k,distribution(a)]))};
}

async function field(hz,jo) {
  const {createAisle,advanceAisle,guide,radio,work}=await import('../game/long-aisle.mjs');
  const scene=new Scene(),branch=new Group(),dt=1/hz;
  scene.add(branch);
  const rigs=[createRig(scene),createRig(branch,true)],cart=scene.getObjectByName('Field cart');
  const pair=['Technician','Relay lead'].map(name=>{
    const root=scene.getObjectByName(name),find=n=>root.getObjectsByProperty('name',n);
    return {hands:find('Glove'),boots:find('Boot'),arms:find('Forearm')};
  });
  const errors={movingSole:[],forearmStretch:[],cart:[],tray:[],cable:[],valve:[],spanner:[]};
  for(const key of ['cart','tray','cable','coolant']) {
    const s=key==='cart'?createAisle('shortest','coolant',jo):createAisle('practice',key,jo);
    const a=s.aisle,t=a.tickets[key],plants=new Map();
    if(key==='cart') {
      guide(s,'tray');
      for(let i=0;i<12*hz&&a.walk;i++)advanceAisle(s,dt);
      radio(s,'cart');
    } else if(key==='tray'){
      radio(s,'help',key,'support');
      guide(s,key);
    } else radio(s,'take',key);
    for(let i=0;i<30*hz&&a.crew.task;i++) {
      advanceAisle(s,dt);
      if(key==='tray'&&t.ready&&!a.walk&&!t.braced)work(s,key,'brace');
      for(const [k,p] of [s,s.partner].entries()){
        const rig=rigs[k],{hands,boots,arms}=pair[k];
        rig.update(p,incident(p),a.time,dt,k?s:s.partner);
        for(const arm of arms)errors.forearmStretch.push(Math.abs(arm.scale.y-1)*253);
        for(const boot of boots){
          if(p.hero.free&&p.speed>.01)sole(boot,plants,errors.movingSole);
          else plants.delete(boot);
        }
        if(p.hero.pushing&&p.footing[9]>=1)hands.forEach((hand,j)=>errors.cart.push(
          mm(palm(hand),cart.localToWorld(v(j?.155:-.155,1.025,-.458)))));
        if((key==='tray'||key==='cable')&&p.contactGrip?.weight===1&&p.gripPose?.weight===1){
          const {left,right}=p.contactGrip;
          if(!left||!right) {
            errors[key].push(mm(palm(hands[left?0:1]),v(...(left??right))));
            continue;
          }
          const ends=[v(...left),v(...right)],gloves=hands.map(palm);
          const cost=i=>mm(gloves[i],ends[0])+mm(gloves[1-i],ends[1]);
          if(cost(1)<cost(0))ends.reverse();
          gloves.forEach((g,j)=>errors[key].push(mm(g,ends[j])));
        }
        if(key==='coolant'&&p.phase==='work'&&p.toolPose?.draw===1) {
          if(p.step)errors.spanner.push(mm(palm(hands[0]),rig.spanner.localToWorld(v(-.144,0,-.1))));
          else hands.forEach((hand,j)=>errors.valve.push(
            mm(palm(hand),rig.valveKey.localToWorld(v(j?.111:-.111,0,-.092)))));
        }
      }
    }
    if(a.crew.task||t&&!t.done)throw Error(`Incomplete ${key} route at ${hz} Hz`);
  }
  return {hz,player:jo?'Jo':'Max',...Object.fromEntries(Object.entries(errors).map(([k,a])=>[k,distribution(a)]))};
}

const args=process.argv.slice(2),baseline=args.includes('--baseline');
const files=args.filter(a=>a.endsWith('.glb'));
const pairs=[30,60,120].flatMap(hz=>[true,false].map(jo=>[hz,jo]));
const report=files.length?{
  method:'Three AnimationMixer, 240 samples per cycle. Metres, radians. Fourier order mean, cos, sin, cos2, sin2. Walk: left ankle directions retargeted at 1.40 m per cycle; XZ slip from first loaded sample, foot and ball within 12 mm of respective minima. Mid-stance also reported over fixed phases .15–.25. Diagnostic proxy, not game boot lugs.',
  sources:await Promise.all(files.map(source)),
}:args.includes('--field')?{
  method:'Simulation orders (not browser capture): fetch shared cart at G08, support tray, delegate cable and B07. Both technicians. mm, nearest-rank. Sole drift from first flat sample (both lugs within 2 mm of floor), moving only. Cart and tool grips to mesh socket, tray/cable to requested world contacts paired one-to-one, not vertices or surface clearance. Full grip weights only. Forearm length change includes transitions.',
  results:await Promise.all(pairs.map(([hz,jo])=>field(hz,jo))),
}:{
  method:'Scripted rig samples, not frame timing or player inputs. Errors in mm (except elbow radians); nearest-rank percentiles. Cadence counts steps in the final second of each 2 s segment. Feet: max of two world lug drifts from flat landing, both within 2 mm of floor, excluding initial sample and intentional rolls. Grips: glove socket to physical prop or authored world target; excludes first .30 s or B07 outside [.16,.87]. Knee gap: lowest rendered rear shin vertex during B07. Stretch: absolute change per bone including transitions.',
  baseline,
  results:pairs.map(([hz,jo])=>motion(hz,jo,baseline)),
};
console.log(JSON.stringify(report,null,2));
