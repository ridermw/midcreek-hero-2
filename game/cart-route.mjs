import { clearAisle, distance, route, sight, tandem } from './aisle-layout.mjs';
import { position } from './fieldwork.mjs';

// Plan for the swept pair, not just the feet. The middle of the .87 m
// handle-to-axle span has room to pivot even at a square corner.
const half=.435;
const middle=(p,h)=>({x:(p.player/60+h.cartX)/2,z:(p.lane/60+h.cartZ)/2});
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));

function parkingPath(start,caller,avoid) {
  const stops=[];
  for(const radius of [1.7,2.45])for(let i=0;i<16;i++) {
    const x=caller.x+radius*Math.cos(i*Math.PI/8),z=caller.z+radius*Math.sin(i*Math.PI/8);
    if(clearAisle(x,z,tandem)&&sight(caller,{x,z}))stops.push({x,z});
  }
  stops.sort((a,b)=>distance(start,a)-distance(start,b));
  for(const stop of stops) {
    const path=route(start,stop,tandem,avoid);
    if(path)return path;
  }
}

export function deliverCart(s,task,dt,driver=false) {
  const p=driver?s:s.partner,h=p.hero,other=position(driver?s.partner:s);
  const caller=driver||task.delivery?task.to:other,start=middle(p,h);
  if(distance(start,caller)<2.52&&sight(start,caller))return 'park';
  if(task.retryAt>s.aisle.time)return;
  if(!task.path||distance(caller,task.from)>.65) {
    task.path=parkingPath(start,caller,[{...other,r:1.19}]);
    task.from=caller;
    if(!task.path){
      task.retryAt=s.aisle.time+.85;
      return 'blocked';
    }
  }
  for(let left=dt;left>1e-8;){
    const d=Math.min(left,1/120),origin=middle(p,h),to=task.path[0];
    left-=d;
    const span=distance(origin,to);
    if(span<.015) {
      task.path.shift();
      if(!task.path.length)return 'park';
      continue;
    }
    const yaw=Math.atan2(to.x-origin.x,to.z-origin.z);
    const delta=turn(yaw-h.cartYaw),angle=h.cartYaw+Math.max(-3.2*d,Math.min(3.2*d,delta));
    const load=1+.13*h.cargo;
    const speed=Math.min((h.brisk||h.cruise?3.5:2.56)/load,Math.sqrt(6*span))*Math.max(0,Math.cos(delta));
    task.speed=(task.speed??0)+(speed-(task.speed??0))*(1-Math.exp(-d*6.5/load));
    const t=Math.min(1,task.speed*d/span);
    const x=origin.x+(to.x-origin.x)*t,z=origin.z+(to.z-origin.z)*t;
    const dx=half*Math.sin(angle),dz=half*Math.cos(angle);
    const feet={x:x-dx,z:z-dz},axle={x:x+dx,z:z+dz};
    if(!clearAisle(feet.x,feet.z)||!clearAisle(axle.x,axle.z,.25)||
      distance(feet,other)<.69||distance(axle,other)<.75) {
      task.path=null;
      task.retryAt=s.aisle.time+.53;
      return 'blocked';
    }
    const step=distance(feet,position(p));
    h.vx=(feet.x-p.player/60)/d;
    h.vz=(feet.z-p.lane/60)/d;
    h.cartVx=(axle.x-h.cartX)/d;
    h.cartVz=(axle.z-h.cartZ)/d;
    h.cartX=axle.x;h.cartZ=axle.z;
    p.player=feet.x*60;p.lane=feet.z*60;
    h.bodyYaw=h.steerYaw=h.cartYaw=angle;
    if(!task.freeLook)h.yaw+=turn(Math.PI-angle-h.yaw)*Math.min(1,8*d);
    p.speed=Math.min(1,step/d/1.78);
    p.distance+=step*60;
    p.cycle+=step*Math.PI/.64;
  }
}
