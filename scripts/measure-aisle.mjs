import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { clearHall } from '../game/patrol.mjs';
import { bays } from '../game/hall.mjs';
import { bounds, boxes, clearAisle, racks, route, sites } from '../game/aisle-layout.mjs';

const step=.05;
const start={x:-128/60,z:64/60};
const original={x0:-6.79,x1:9.09,z0:-3.31,z1:3.56};
const area=b=>(b.x1-b.x0)*(b.z1-b.z0);

// Use the same origin, four-neighbour connectivity and static standing
// clearance in both halls. Movable people, carts and hazards are not walls.
export function reachableArea(clear,inside=()=>true) {
  const width=900,height=720;
  const cells=new Uint8Array(width*height);
  const q=new Int32Array(cells.length);
  const seed=(Math.round(start.z/step)+height/2)*width+Math.round(start.x/step)+width/2;
  cells[seed]=1;
  q[0]=seed;
  let tail=1,count=0;
  const deltas=[-width,-1,1,width];
  for(let head=0;head<tail;head++){
    const here=q[head];
    if(inside((here%width-width/2)*step,(Math.floor(here/width)-height/2)*step))count++;
    for(const offset of deltas) {
      const i=here+offset;
      if(cells[i])continue;
      cells[i]=1;
      if(clear((i%width-width/2)*step,(Math.floor(i/width)-height/2)*step))q[tail++]=i;
    }
  }
  return count*step*step;
}

function map(b,blocks,labels,title){
  const scale=22,span=(b.x1-b.x0)*scale,deep=(b.z1-b.z0)*scale;
  const x=n=>Math.round(35+(n-b.x0)*scale),z=n=>Math.round(60+(n-b.z0)*scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${span+70}" height="${deep+132}" font-family="sans-serif" font-size="12">
    <rect width="100%" height="100%" fill="#112431"/>
    <text x="35" y="32" font-size="17" fill="white">${title}</text>
    <rect x="35" y="60" width="${span}" height="${deep}" fill="#e1e4d9"/>
    ${blocks.map(r=>`<rect x="${x(r.x0)}" y="${z(r.z0)}" width="${scale*(r.x1-r.x0)}" height="${scale*(r.z1-r.z0)}" fill="${r.kind==='bank'?'#416272':'#785f39'}"/>`).join('\n')}
    ${labels.map(s=>`<circle cx="${x(s.slot.x)}" cy="${z(s.slot.z)}" r="4" fill="#a22e11"/><text x="${x(s.slot.x)+6}" y="${z(s.slot.z)+4}" fill="#182e35">${s.id}</text>`).join('\n')}
    <circle cx="${x(start.x)}" cy="${z(start.z)}" r="6" fill="#1275d9"/>
    <g fill="white" transform="translate(35 ${deep+86})"><path d="M0 -6 V0 H110 V-6" stroke="white" fill="none"/>
    <text y="18">5 metres</text><text x="142">North up / blue: entry</text></g>
  </svg>`;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const before=reachableArea(clearHall),after=reachableArea(clearAisle);
  const floor=reachableArea(clearAisle,(x,z)=>!(x>=-6.6&&x<=.4&&z>=4.2&&z<=10.2));
  const metres=(to,extra)=>{
    let length=0,p=start;
    for(const next of route(start,to,extra)??[]) {
      length+=Math.hypot(next.x-p.x,next.z-p.z);
      p=next;
    }
    return p===to?+length.toFixed(2):null;
  };
  const distances=Object.values(sites).map(s=>({id:s.id,walk:metres(s.slot,0),wheels:metres(s.slot,.25)}));
  console.log(JSON.stringify({step,start,standingRadius:.4,
    original:{gross:area(original),reachable:before,racks:bays.length},
    expanded:{gross:area(bounds),reachable:after,excludingStorage:floor,racks:racks.length},
    ratioExcludingStorage:floor/before,distances},null,2));
  if(process.argv[2]){
    const old=[[-4.79,8,-1.17,.32],[-4.76,-3.54,-3.31,-2.97],[-4.47,-3.69,3.13,3.56],[-6.065,-5.795,.385,.655]]
      .map(([x0,x1,z0,z1],i)=>({x0,x1,z0,z1,kind:i?'fixture':'bank'}));
    await writeFile(`${process.argv[2]}/original.svg`,map(original,old,[sites.coolant],'01    /    Original • Hall B'));
    await writeFile(`${process.argv[2]}/expanded.svg`,map(bounds,boxes,Object.values(sites),'02    /    The Long Aisle • floor plan and service positions'));
  }
}
