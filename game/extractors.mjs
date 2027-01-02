import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { readings } from './shift.mjs';
import { supplyLevel } from './squall.mjs';

const turn=2*Math.PI;
export const extractorOffsets=[-.435,.435];
const rubber=0x14212a, slate=0x405360, zinc=0x95a9ae, edge=0xced6cf;

function rectangle(x,y,w,h) {
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>new T.Vector2(x+i*w/2,y+j*h/2));
}

// Keep the original bevel, side and lid clearances. Replace just the flat
// -Z face with sheet metal punched through behind both mounting flanges.
function casing() {
  const bevel=.04;
  const shell=new RoundedBoxGeometry(1,1,1,1,bevel);
  const p=shell.attributes.position, keep=[];
  for(let i=0;i<p.count;i+=3) {
    if(p.getZ(i)===-.5 && p.getZ(i+1)===-.5 && p.getZ(i+2)===-.5)continue;
    keep.push(i,i+1,i+2);
  }
  shell.setIndex(keep);
  const flat=1-2*bevel;
  const face=new T.Shape(rectangle(0,0,flat,flat));
  for(const x of extractorOffsets)face.holes.push(new T.Path(rectangle(x/1.81,.03/1.073,.73/1.81,.79/1.073)));
  const sheet=new T.ShapeGeometry(face);
  const uv=sheet.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)+.5,uv.getY(i)+.5);
  return mergeGeometries([shell,sheet.rotateY(Math.PI).translate(0,0,-.5)]).scale(1.81,1.073,.81);
}

function paint(g,...palette) {
  const colors=palette.map(c=>new T.Color(c));
  const data=new Float32Array(3*g.attributes.position.count);
  for(let i=0;i<data.length/3;i++)colors[i%colors.length].toArray(data,i*3);
  return g.setAttribute('color',new T.BufferAttribute(data,3));
}

// Profiles run from the outside in. Local +Z is out toward the aisle.
function turned(profile,n=40) {
  const path=profile.map(([r,z])=>new T.Vector2(r,z));
  return paint(new T.LatheGeometry(path,n).rotateX(turn/4),...profile.map(p=>p[2]));
}

function guard() {
  const flange=new T.Shape(rectangle(0,0,.75,.806));
  flange.holes.push(new T.Path().absarc(0,0,.348,0,turn,true));
  const plate=new T.ShapeGeometry(flange,20).translate(0,0,.006);
  const uv=plate.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+uv.getX(i)/.75,.5+uv.getY(i)/.806);
  const throat=turned([
    [.357,.005,rubber],[.35,.013,zinc],[.341,.016,edge],[.328,.006,slate],
    [.318,-.024,0x263944],[.318,-.188,0x060e15],
  ]);
  const parts=[paint(plate,0x354954),throat];
  function bar(x,y,z,w,h,d,color,angle=0,slope=0) {
    parts.push(paint(new T.BoxGeometry(w,h,d).rotateY(slope).translate(x,y,z).rotateZ(angle),color));
  }
  for(const s of [-1,1]) {
    bar(s*.375,0,.002,.009,.816,.012,rubber);
    bar(0,s*.405,.002,.745,.008,.012,rubber);
  }
  // The wire cage stands off from the rolled bellmouth on eight sloping
  // ribs. Fold the wire section toward the light rather than drawing lines.
  const rise=r=>.048-.07*r;
  for(let i=0;i<7;i++) {
    const r=.098+.039*i, z=rise(r), w=i===6?.0058:.0037;
    parts.push(turned([[r+w,z-w,slate],[r,z+w,edge],[r-w,z-w,zinc]],24+4*i));
  }
  for(let j=0;j<8;j++) {
    const a=j*turn/8, end=j%2?.43:.34, mid=(.04+end)*.5;
    bar(mid,0,rise(mid)-.007,end-.04,j%2?.016:.009,.011,0x71878e,a,.07);
    if(j%2) {
      const bolt=turned([[.026,.006,rubber],[.022,.02,slate],[.016,.023,edge],
        [.009,.023,zinc],[.007,.02,rubber],[0,.02,rubber]],6);
      parts.push(bolt.translate(.43,0,0).rotateZ(a));
    }
  }
  parts.push(turned([[.039,-.06,rubber],[.039,.023,rubber],[.07,.027,slate],[.067,.048,zinc],[.06,.052,edge],[.054,.052,rubber],
    [.024,.052,slate],[.023,.06,zinc],[0,.06,zinc]],20));
  bar(.029,0,.056,.039,.008,.009,0xe6a94c,-.37);
  // Condensate collects on the lower lip and mounting flange.
  const oxide=new T.Color(0x956d45), tint=new T.Color();
  for(const {attributes:{position,color}} of [throat,plate]) {
    for(let i=0;i<position.count;i++) {
      const x=position.getX(i),y=position.getY(i);
      if(y>-.22 || position.getZ(i)<-.03)continue;
      const grit=(-y-.22)*(1.6+.9*Math.sin(94*x));
      tint.fromBufferAttribute(color,i).lerp(oxide,grit);
      color.setXYZ(i,tint.r,tint.g,tint.b);
    }
  }
  return mergeGeometries(parts);
}

function impeller() {
  const parts=[turned([[.084,-.16,rubber],[.084,-.073,slate],[.075,-.057,zinc],
    [.056,-.052,0x193239],[0,-.052,0x356568]],20)];
  // Sweep the airfoil back at the tips, twisting the wider root into the
  // hub. A single painted tip distinguishes each revolution.
  const stations=[[.072,.02,.84],[.108,.113,.88],[.17,.153,.83],[.237,.055,.74],
    [.282,-.097,.65],[.297,-.166,.61],[.306,-.218,.55]];
  const chord=[[.5,-.024,0x1b3640],[.26,-.005,0x3c6874],[-.41,.021,0x62959e],
    [-.47,.022,0xb4c1bc],[-.5,.017,0x455d65]];
  for(let j=0;j<5;j++) {
    const blade=new T.PlaneGeometry(1,1,stations.length-1,chord.length-1);
    const {position:p,uv}=blade.attributes, colors=[];
    for(let i=0;i<p.count;i++) {
      const [r,bend,width]=stations[i%stations.length];
      const [u,lift,color]=chord[Math.floor(i/stations.length)];
      const a=j*turn/5+bend+u*width;
      const radius=r-.068*u*u*(r/.306)**6;
      p.setXYZ(i,radius*Math.cos(a),radius*Math.sin(a),-.102+lift*(1.58-2.6*r));
      uv.setXY(i,.07+.86*uv.getX(i),.07+.86*uv.getY(i));
      colors.push(j===0 && r>=.297 ? 0xe7a742 : color);
    }
    blade.computeVertexNormals();
    parts.push(paint(blade,...colors));
  }
  return mergeGeometries(parts);
}

const heat=(temp,base)=>T.MathUtils.clamp((temp-base)/(40-base),0,1);

function demand(state,job) {
  const {plant,grid,storm}=state;
  if(plant)return plant.trip ? 0 : .62*supplyLevel(plant)+.38*heat(plant.temp,27);
  if(grid)return grid.ties[1] ? .24+.4*grid.power+.36*heat(grid.temp,22) : 0;
  if(storm) {
    const running=(storm.live[0]+storm.live[1]+storm.live[2])/3;
    const drive=!storm.plan ? .54 : storm.plan.id==='cool' ? .67 : .27;
    return running*(drive+.33*heat(storm.temp,22));
  }
  if(state.sweep||state.phase==='listen')return .53;
  const [power,,margin]=readings(state,job.bay);
  return .16+.004*power+.0044*(100-margin);
}

export function createExtractors(parent,banks,z,enamel) {
  const shell=new T.InstancedMesh(casing(),enamel,banks.length);
  shell.name='Chiller shells';
  shell.castShadow=shell.receiveShadow=true;
  const matrix=new T.Matrix4(), white=new T.Color(0xb4c1bf);
  banks.forEach((x,i)=>{
    shell.setMatrixAt(i,matrix.makeTranslation(x,.61,z));
    shell.setColorAt(i,white);
  });

  // Cull individual faces in both the eye and the reflected camera. The ten
  // machines share just two geometries and a single multi-draw where available.
  const centers=banks.flatMap(x=>extractorOffsets.map(u=>x+u));
  const metal=enamel.clone();
  metal.vertexColors=true;
  metal.metalness=.43;
  metal.side=T.DoubleSide;
  const cage=guard(), wheel=impeller();
  const fans=new T.BatchedMesh(centers.length*2,cage.attributes.position.count+wheel.attributes.position.count,
    cage.index.count+wheel.index.count,metal);
  fans.name='Chiller extractors';
  fans.sortObjects=false;
  fans.receiveShadow=true;
  parent.add(shell,fans);
  const fixed=fans.addGeometry(cage), rotor=fans.addGeometry(wheel);
  const facing=new T.Matrix4().makeRotationY(Math.PI), front=z-.405;
  const motors=centers.map(x=>{
    fans.setMatrixAt(fans.addInstance(fixed),matrix.copy(facing).setPosition(x,.64,front));
    return fans.addInstance(rotor);
  });

  let last;
  function pose(angle) {
    if(angle===last)return;
    last=angle;
    for(let i=0;i<centers.length;i++) {
      const a=i*1.79-angle*(.98+.004*(7*i%11));
      matrix.makeRotationZ(a).premultiply(facing).setPosition(centers[i],.64,front+.0006*Math.sin(2*a));
      fans.setMatrixAt(motors[i],matrix);
    }
  }
  pose(0);
  return (state,job,time,dt)=>{
    // The recorder already owns and interpolates unwrapped fan angles.
    // Integrate the first-order motor lag exactly, even across a load cut.
    if(!state.replaying&&!state.reduced&&!state.frozen&&dt>0) {
      const angles=state.rackFans??={};
      // Stay below half a blade pitch even on the longest (100 ms) step.
      const target=6*demand(state,job);
      const speed=state.chillerSpeed??target;
      const tau=target>speed ? .46 : .93;
      const change=(target-speed)*-Math.expm1(-dt/tau);
      state.chillerSpeed=speed+change;
      angles.chiller=(angles.chiller??0)+target*dt-change*tau;
    }
    if(parent.visible)pose(state.rackFans?.chiller??0);
  };
}
