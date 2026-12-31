import { bays } from './hall.mjs';

export const bounds={x0:-21.6,x1:21.6,z0:-17.4,z1:17.4};
export const boxes=[];
export const racks=[];
export const sites={};
export const entry={x:-128/60,z:64/60};
export const cartHome={x:-2.4,z:3.9};
export const tandem=.69;
export const storage={x0:-6.6,x1:.4,z0:4.2,z1:10.2};
const radius=.4;
const pitch=.8;
const round=n=>Math.round(n*1000)/1000;
function obstacle(kind,x0,x1,z0,z1,h,details) {
  boxes.push({kind,x0,x1:round(x1),z0:round(z0),z1,h,...details});
}

// z is the front lip. A letter belongs to the entire run, including both
// sides of a pedestrian cut. B10 is a closed riser, not a service address.
function bank(row,z,style,...runs) {
  let number=0;
  for(const [left,count] of runs) {
    const first=number+1;
    for(let i=0;i<count;i++) {
      number++;
      if(row==='B'&&!bays.includes(number-7))continue;
      const id=row+String(number).padStart(2,'0');
      racks.push({id,x:round(left+pitch*(i+.5)),z,style,row});
    }
    obstacle('bank',left,left+pitch*count,z-1.17,z+(row==='B'?.32:.08),2.29,{row,style,first,last:number});
  }
}
bank('A',0,'old',[-19.2,6],[-13.2,7]);
bank('B',0,'original',[-4.8,16]);
bank('C',0,'dense',[10.4,11]);
bank('D',-4.2,'old',[-19.2,6],[-13.2,7],[-4.8,9],[5.6,7],[13.6,7]);
bank('E',-8.4,'dense',[-19.2,14],[-5.6,10],[5.6,17]);
bank('F',-12.6,'quiet',[-18.4,11],[-6.4,11],[5.6,10],[14.8,5]);
bank('G',4.8,'dense', [1.2,9],[11.2,10]);
bank('H',5.4,'old',[-19.2,13]);
bank('J',9.6,'dense',[1.2,9],[11.2,10]);
bank('K',9.6,'old',[-19.2,7],[-12.4,5]);
bank('L',14.4,'quiet',[-19.2,13],[-5.6,10],[5.6,14]);

// Both the visible diffuser rails and the lighting pass use aisle centres.
export const lightRows=[];
let lip=bounds.z0;
for(const bank of [...boxes,{z0:bounds.z1,z1:bounds.z1}].sort((a,b)=>a.z0-b.z0)) {
  if(bank.z0>lip+1)lightRows.push(round((bank.z0+lip)/2));
  lip=Math.max(lip,bank.z1);
}

obstacle('riser',-6.12,-5.74,.32,.72,1.62);
obstacle('wall',-6.6,-6.45,4.2,10.2,3.25);
obstacle('wall',.25,.4,4.2,10.2,3.25);
obstacle('wall',-6.45,-4.8,4.2,4.35,3.25);
obstacle('wall',-1.2,.25,4.2,4.35,3.25);
obstacle('wall',-6.45,-4.8,10.05,10.2,3.25);
obstacle('wall',-1.2,.25,10.05,10.2,3.25);
obstacle('bench',-6.45,-5.7,4.8,9.55,1.15);
obstacle('locker',-.5,.25,4.8,9.55,1.88);
obstacle('bench',-19.4,-14.6,-16.95,-16.15,1.04);

export function placeAt(x,z) {
  if(x>=storage.x0&&x<=storage.x1&&z>=storage.z0-.45&&z<=storage.z1)return 'Storage';
  if(z< -11||z>12)return z< -15&&x< -13?'Return bench':'Commissioning';
  if(Math.abs(x-9.55)<1.33)return 'Cable bridge';
  if(z>.3&&z<3.7&&x> -7.5)return 'Service spine';
  if(x< -7)return 'Old bank';
  if(x>8||z>3.7)return 'New bank';
  return 'Hall B';
}

function point(key,id,label,x,z,side,slotX=x,reach=.88) {
  const slot={x:round(slotX),z:round(z+side*reach)};
  sites[key]={key,id,label,x,z,side,slot,zone:placeAt(slot.x,slot.z)};
}
function rackSite(key,id,label,side=1) {
  const {x,z,row}=racks.find(r=>r.id===id);
  const legacy=row==='B';
  const shift=['disk','supply','fan','catch','cable'].includes(key)?-.28*side:0;
  point(key,id,label,x,round(z+(side<0?-1.17:0)),side,legacy?x+26/60:x+shift,legacy?64/60:.88);
}
rackSite('coolant','B07','Cooling');
rackSite('thermal','B04','Airflow');
rackSite('power','B08','Power');
point('fire','EXIT','Remote suppression',-5.93,.72,1,-5.7,.62);
rackSite('catch','G01','Loose module',-1);
rackSite('cable','A12','Patch panel');
rackSite('disk','A02','Drive replacement');
rackSite('supply','C09','Supply replacement',-1);
rackSite('fan','C08','Hunting fan');
rackSite('tray','G08','Instrument tray',-1);
const trolley=sites.tray;
trolley.slot.x=round(trolley.x-.74);
obstacle('trolley',trolley.x-.33,trolley.x+.33,trolley.z-.9,trolley.z-.05,1.29);
point('stock','STOCK','Spares',-.5,7,0,-1.36);
point('dbd','DBD','Drive returns',-5.7,5.8,0,-4.84);
point('green','REC','Recycling',-5.7,8.5,0,-4.84);
point('bench','R1','Return bench',-17,-16.15,1);
rackSite('far','F34','Commissioning');
point('east','EAST','East crossover',20.1,1.9,0);
point('home','B / IN','Hall entrance',entry.x,entry.z,0);

export function clearAisle(x,z,extra=0) {
  const r=radius+extra;
  if(!(x>=bounds.x0+r&&x<=bounds.x1-r&&z>=bounds.z0+r&&z<=bounds.z1-r))return false;
  for(const b of boxes)if(x>b.x0-r&&x<b.x1+r&&z>b.z0-r&&z<b.z1+r)return false;
  return true;
}

// Slab entry time over a finite segment. A segment parallel to a face can
// travel along it. Tests use the same box expansion as walking and the lens.
export function hitBox(a,b,box,r=0) {
  const dx=b.x-a.x,dz=b.z-a.z;
  let lo=0,hi=1;
  if(dx) {
    const u=(box.x0-r-a.x)/dx,v=(box.x1+r-a.x)/dx;
    lo=Math.max(lo,Math.min(u,v));
    hi=Math.min(hi,Math.max(u,v));
    if(hi<=lo)return Infinity;
  } else if(a.x<=box.x0-r||a.x>=box.x1+r)return Infinity;
  if(dz) {
    const u=(box.z0-r-a.z)/dz,v=(box.z1+r-a.z)/dz;
    lo=Math.max(lo,Math.min(u,v));
    hi=Math.min(hi,Math.max(u,v));
  } else if(a.z<=box.z0-r||a.z>=box.z1+r)return Infinity;
  return lo<hi?lo:Infinity;
}

export function sight(a,b) {
  return !boxes.some(box=>!(b.key==='tray'&&box.kind==='trolley')&&hitBox(a,b,box)<1&&!(
    b.x>=box.x0&&b.x<=box.x1&&b.z>=box.z0&&b.z<=box.z1&&
    (b.side>0&&a.z>box.z1||b.side<0&&a.z<box.z0)));
}

export const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
function avoids(a,b,discs) {
  const dx=b.x-a.x,dz=b.z-a.z;
  for(const d of discs) {
    const t=Math.max(0,Math.min(1,((d.x-a.x)*dx+(d.z-a.z)*dz)/(dx*dx+dz*dz||1)));
    if(Math.hypot(a.x+dx*t-d.x,a.z+dz*t-d.z)<d.r&&!(t===0&&distance(b,d)>d.r))return false;
  }
  return true;
}

const graphs=new Map();
function graph(extra) {
  if(graphs.has(extra))return graphs.get(extra);
  const nodes=[],edges=[];
  const r=radius+extra+.045;
  for(const b of boxes)for(const x of [b.x0-r,b.x1+r])for(const z of [b.z0-r,b.z1+r]){
    if(clearAisle(x,z,extra))nodes.push({x,z});
  }
  for(let i=0;i<nodes.length;i++) {
    edges[i]=[];
    for(let j=0;j<i;j++)if(!boxes.some(b=>hitBox(nodes[i],nodes[j],b,radius+extra)<1)) {
      edges[i].push(j);
      edges[j].push(i);
    }
  }
  const result={nodes,edges};
  if(extra===0||extra===.25||extra===tandem)graphs.set(extra,result);
  return result;
}

// Visibility graph over the actual inflated corners, augmented only for
// temporary obstructions. The costed route and the one followed are identical.
export function route(from,to,extra=0,avoid=[]) {
  if(!clearAisle(to.x,to.z,extra)||!clearAisle(from.x,from.z,extra))return null;
  const visible=(a,b)=>!boxes.some(box=>hitBox(a,b,box,radius+extra)<1);
  if(visible(from,to)&&avoids(from,to,avoid))return [to];
  const {nodes,edges}=graph(extra);
  const all=[...nodes,from,to],start=nodes.length,end=start+1;
  for(const d of avoid)for(let i=0;i<12;i++) {
    const a=i*Math.PI/6,r=d.r*1.05+.04;
    const x=d.x+Math.sin(a)*r,z=d.z+Math.cos(a)*r;
    if(clearAisle(x,z,extra))all.push({x,z});
  }
  const costs=new Float64Array(all.length).fill(Infinity);
  const score=costs.slice(),seen=new Set(),prev=[];
  costs[start]=score[start]=0;
  for(;;){
    let u=-1;
    for(let i=0;i<all.length;i++)if(!seen.has(i)&&score[i]<(u<0?Infinity:score[u]))u=i;
    if(u<0)return null;
    if(u===end) {
      const out=[];
      for(;u!==start;u=prev[u])out.push(all[u]);
      return out.reverse();
    }
    seen.add(u);
    const visit=v=>{
      if(seen.has(v))return;
      const cost=costs[u]+distance(all[u],all[v]);
      if(cost>=costs[v]||!avoids(all[u],all[v],avoid))return;
      if((u>=start||v>=start)&&!visible(all[u],all[v]))return;
      costs[v]=cost;
      score[v]=cost+distance(all[v],to);
      prev[v]=u;
    };
    if(u<start)for(const v of edges[u])visit(v);
    for(let v=u<start?start:0;v<all.length;v++)visit(v);
  }
}
