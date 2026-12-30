import { writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { DataUtils } from 'three';
import { fittingHeight, floorField, galleryInset, rows, runs, supplyBays, tubeColor } from '../game/lighting-layout.mjs';

// Geometry proxies are in the same metres as architecture, ceiling and
// rack-row. A patch represents the *diffuse* energy leaving one part of the
// building. Direct, specular, local fault and crew lights remain real time.
const solids=[
  [-4.8,0,-1.14,2.4,2.21,0],[3.2,0,-1.14,8,2.21,0],
  [-4.8,0,.027,2.4,.071,.131],[3.2,0,.027,8,.071,.131],
  [-7.56,0,-5.35,-7.31,5.47,8.1],
  [9.38,0,-5.35,10.53,2.35,.45],[9.38,0,4,10.53,2.35,7.1],
  [9.38+galleryInset,0,.45,10.53,2.35,4],
  [-8.01,0,5.91,10,2.17,6.99],
  [-2.09,0,-5.02,-.59,2.49,-3.78],
  [-7.24,0,-5.32,-2.8,2.48,-4.68],
  [2.9,0,-5.31,4.86,2.4,-4.46],
  [5.72,0,-5.23,7.33,1.93,-4.51],
  ...[-7,-4,0,4,7].map(x=>[x-.69,0,3.995,x+1.115,1.17,4.805]),
  [-4.8,2.82,-1.01,2.4,3,-.57],[3.2,2.82,-1.01,8,2.99,-.58],
  ...supplyBays.flatMap(bay=>[-1,1].flatMap(side=>{
    const x=bay*.8+.4+side*.196, knee=2.506+side*.06;
    return [[x-.059,2.19,-.104,x+.059,knee,.029],
      [x-.041,knee-.041,-.56,x+.041,knee+.111,-.08],
      [x-.059,knee+.05,-.66,x+.059,2.84,-.51]];
  })),
];

function visible(x,y,z,dx,dy,dz){
  const ax=1/(dx||1e-9),ay=1/(dy||1e-9),az=1/(dz||1e-9);
  for(const b of solids){
    const left=(b[0]-x)*ax, right=(b[3]-x)*ax;
    const bottom=(b[1]-y)*ay, top=(b[4]-y)*ay;
    const front=(b[2]-z)*az,back=(b[5]-z)*az;
    const first=Math.max(.0005,Math.min(left,right),Math.min(bottom,top),Math.min(front,back));
    const last=Math.min(.9995,Math.max(left,right),Math.max(bottom,top),Math.max(front,back));
    if(first<last)return false;
  }
  return true;
}

const lights=[];
for(const [k,z] of rows.entries()){
  for(const [run,[left,right]] of runs.entries()){
    const a=tubeColor(k-2,run,-1),b=tubeColor(k-2,run,1);
    const color=a.map((channel,i)=>(channel+b[i])*.5);
    for(let j=0;j<4;j++) {
      lights.push({x:left+(j+.5)*(right-left)/4,y:fittingHeight,z,
        nx:0,ny:-1,nz:0,area:.312*(right-left)/4,color});
    }
  }
}

function patches(){
  const samples=[];
  function panel(center,u,v,n,tint){
    const rows=Math.ceil(Math.hypot(...u)/.65),cols=Math.ceil(Math.hypot(...v)/.65);
    const area=Math.hypot(...u)*Math.hypot(...v)/(rows*cols);
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const [x,y,z]=center.map((d,k)=>d+((i+.5)/rows-.5)*u[k]+((j+.5)/cols-.5)*v[k]+n[k]*.017);
      const [nx,ny,nz]=n;
      if(solids.some(b=>x>b[0]&&x<b[3]&&y>b[1]&&y<b[4]&&z>b[2]&&z<b[5]))continue;
      const color=[0,0,0];
      for(const lamp of lights) {
        const dx=lamp.x-x,dy=lamp.y-y,dz=lamp.z-z;
        const incidence=dx*nx+dy*ny+dz*nz;
        if(incidence<=0||dy<=0||!visible(x,y,z,dx,dy,dz))continue;
        const flux=lamp.area*dy*incidence/(Math.PI*(dx*dx+dy*dy+dz*dz)**2);
        for(let k=0;k<3;k++)color[k]+=flux*lamp.color[k]*tint[k];
      }
      samples.push({x,y,z,nx,ny,nz,area,color});
    }
  }
  panel([1,0,.3],[16.5,0,0],[0,0,11.1],[0,1,0],[.37,.4,.427]);
  panel([1,1.97,-5.35],[16.5,0,0],[0,3.94,0],[0,0,1],[.47,.52,.55]);
  panel([-7.31,1.95,.39],[0,0,10.38],[0,3.9,0],[1,0,0],[.235,.31,.382]);
  panel([1,1.08,5.904],[17.6,0,0],[0,2.16,0],[0,0,-1],[.34,.404,.42]);
  panel([9.38,1.17,-2.45],[0,0,5.8],[0,2.34,0],[-1,0,0],[.31,.37,.38]);
  panel([9.38+galleryInset,1.17,2.225],[0,0,3.55],[0,2.34,0],[-1,0,0],[.14,.2,.25]);
  panel([9.38,1.17,5.55],[0,0,3.1],[0,2.34,0],[-1,0,0],[.31,.37,.38]);
  for(const [x,width] of [[-1.2,7.2],[5.6,4.8]]){
    panel([x,1.12,.006],[width,0,0],[0,2.18,0],[0,0,1],[.273,.314,.331]);
    panel([x,.044,.131],[width,0,0],[0,.053,0],[0,0,1],[.92,.47,.038]);
    panel([x,1.12,-1.146],[width,0,0],[0,2.18,0],[0,0,-1],[.12,.15,.18]);
    panel([x,2.21,-.556],[width,0,0],[0,0,1.108],[0,1,0],[.53,.56,.58]);
    for(const side of [-1,1])panel([x+side*width/2,1.11,-.55],[0,2.21,0],[0,0,1.1],[side,0,0],[.46,.49,.5]);
  }
  for(const x of [-7,-4,0,4,7]) {
    panel([x+.21,.59,3.994],[1.803,0,0],[0,1.17,0],[0,0,-1],[.29,.39,.41]);
  }
  return samples;
}

// Each probe stores 9 RGB real spherical harmonic coefficients. Integrate
// each finite patch by projected solid angle and test line of sight. The
// softened distance prevents point-like spikes inside the nearest patch.
const width=23,height=7,depth=16;
const radiance=patches();
const slice=width*height*4;
const volume=new Uint16Array(slice*(depth+2)*7);
const coefficients=new Float64Array(28);
const basis=new Float64Array(9);
let visiblePatches=0;
for(let k=0;k<depth;k++)for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  let x=-7.15+i*16.3/(width-1), y=.127+j*3.66/(height-1), z=-5.17+k*10.82/(depth-1);
  for(const box of solids) {
    if(x>box[0]&&x<box[3]&&y>box[1]&&y<box[4]&&z>box[2]&&z<box[5]){
      z=z<(box[2]+box[5])*.5?box[2]-.045:box[5]+.045;
    }
  }
  coefficients.fill(0);
  for(const p of radiance) {
    const dx=p.x-x,dy=p.y-y,dz=p.z-z;
    const cosine=-(dx*p.nx+dy*p.ny+dz*p.nz);
    if(cosine<=0)continue;
    const r2=dx*dx+dy*dy+dz*dz;
    if(!visible(x,y,z,dx,dy,dz))continue;
    visiblePatches++;
    const inv=1/Math.sqrt(r2);
    const weight=p.area*cosine*inv/(r2+p.area/Math.PI);
    const a=dx*inv,b=dy*inv,c=dz*inv;
    basis[0]=.282095;
    basis[1]=.488603*b;
    basis[2]=.488603*c;
    basis[3]=.488603*a;
    basis[4]=1.092548*a*b;
    basis[5]=1.092548*b*c;
    basis[6]=.315392*(3*c*c-1);
    basis[7]=1.092548*a*c;
    basis[8]=.546274*(a*a-b*b);
    for(let n=0;n<9;n++)for(let channel=0;channel<3;channel++){
      coefficients[n*3+channel]+=basis[n]*weight*p.color[channel];
    }
  }
  for(let band=0;band<7;band++){
    const offset=((depth+2)*band+1+k)*slice+(j*width+i)*4;
    for(let n=0;n<4;n++)volume[offset+n]=DataUtils.toHalfFloat(coefficients[band*4+n]);
    if(k===0)volume.copyWithin(offset-slice,offset,offset+4);
    if(k===depth-1)volume.copyWithin(offset+slice,offset,offset+4);
  }
}
const file=new URL('../game/hall-light.bin',import.meta.url);
await writeFile(file,new Uint8Array(volume.buffer));
console.log(width*height*depth,'probes;',radiance.length,'reflectors;',visiblePatches,'visible patch contributions;',volume.byteLength,'bytes');

// Integrate the portion of each finite strip visible from each tile. The
// static silhouettes are intervals on the light, not shadows painted on the
// ground. Their union gives a soft penumbra even behind several blockers.
const blockers=[
  ...solids,
  ...[-4.81,2.4,3.2,8.01].map(x=>[x-.045,0,.315,x+.045,.73,.405]),
  [2.58,.57,-.69,2.96,.794,-.37],
  [-4.485,0,3.019,-3.855,.26,3.459],[-4.485,.2,3,-3.855,.61,3.06],
  [-3.7,0,3.18,-3.58,.25,3.3],
  ...[3.61,3.788].map(z=>[-7,.1,z-.072,9.5,.244,z+.072]),
];

function floorLine(z,lampZ) {
  const dz=lampZ-z,h=fittingHeight;
  const bounds=[];
  for(const [x0,y0,z0,x1,y1,z1] of blockers) {
    const a=(z0-z)/(dz||1e-9),b=(z1-z)/(dz||1e-9);
    const first=Math.max(.00001,y0/h,Math.min(a,b));
    const last=Math.min(1,y1/h,Math.max(a,b));
    if(first<last)bounds.push([x0,x1,1/first,1/last]);
  }
  const r2=h*h+dz*dz,r=Math.sqrt(r2);
  const integral=x=>.5*h*h/r2*(x/(r2+x*x)+Math.atan(x/r)/r);
  return x=>{
    const blocked=[];
    for(const [x0,x1,near,far] of bounds) {
      const left=x+(x0-x)*(x<x0?far:near);
      const right=x+(x1-x)*(x>x1?far:near);
      if(left<9.5&&right> -7.46)blocked.push([left,right]);
    }
    blocked.sort((a,b)=>a[0]-b[0]);
    let total=0;
    for(const [start,end] of runs) {
      let from=start;
      for(const [left,right] of blocked) {
        if(from>=end||left>=end)break;
        if(right<=from)continue;
        if(left>from)total+=integral(left-x)-integral(from-x);
        from=right;
      }
      if(from<end)total+=integral(end-x)-integral(from-x);
    }
    return total;
  };
}

const floor=new Uint8Array(floorField.width*floorField.height*rows.length);
let cursor=0;
for(const center of rows)for(let j=0;j<floorField.height;j++){
  const z=floorField.z+(j+.5)*floorField.depth/floorField.height;
  const sample=[-.104,0,.104].map(d=>floorLine(z,center+d));
  for(let i=0;i<floorField.width;i++){
    const x=floorField.x+(i+.5)*floorField.span/floorField.width;
    const energy=.104*(sample[0](x)+sample[1](x)+sample[2](x));
    // A fully visible infinite run directly over the receiver gives 0.125.
    floor[cursor++]=Math.round(255*Math.min(1,energy/.125));
  }
}
const packed=deflateSync(floor,{level:9});
await writeFile(new URL('../game/floor-light.bin',import.meta.url),packed);
console.log(floor.length,'floor transfer samples;',packed.length,'packed bytes');
