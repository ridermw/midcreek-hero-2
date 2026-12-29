import { writeFile } from 'node:fs/promises';
import { DataUtils } from 'three';

// Geometry proxies are in the same metres as architecture, ceiling and
// rack-row. A patch represents the *diffuse* energy leaving one part of the
// building. Direct, specular, local fault and crew lights remain real time.
const solids=[
  [-4.8,0,-1.14,2.4,2.21,0],[3.2,0,-1.14,8,2.21,0],
  [-7.56,0,-5.35,-7.31,5.47,8.1],
  [9.38,0,-5.35,10.53,2.35,7.1],
  [-8.01,0,5.91,10,2.17,6.99],
  [-2.09,0,-5.02,-.59,2.49,-3.78],
  [-7.24,0,-5.32,-2.8,2.48,-4.68],
  [2.9,0,-5.31,4.86,2.4,-4.46],
  [5.72,0,-5.23,7.33,1.93,-4.51],
  ...[-7,-4,0,4,7].map(x=>[x-.69,0,3.995,x+1.115,1.17,4.805]),
  [-4.8,2.82,-1.01,2.4,2.99,-.58],[3.2,2.82,-1.01,8,2.99,-.58],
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
for(let row=-2;row<3;row++){
  for(let i=0;i<6;i++){
    const left=Math.max(-7.46,-9.6+i*3.28);
    const right=Math.min(9.5,-9.6+i*3.28+3.06);
    for(let j=0;j<4;j++) {
      const color=row<0?[8.2,9.89,11.13]:[9.81,9.85,9.85];
      lights.push({x:left+(j+.5)*(right-left)/4,y:3.934,z:row*2.32,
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
  for(const [x,width] of [[-1.2,7.2],[5.6,4.8]]){
    panel([x,1.12,.006],[width,0,0],[0,2.18,0],[0,0,1],[.07,.12,.16]);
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
