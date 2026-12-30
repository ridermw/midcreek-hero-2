const spacing=.125;
const neighbors=[[1,0],[-1,0],[0,1],[0,-1]];

// Most clicks need just one clear segment. Search the bounded hall only
// for a detour, then keep the bends, not a staircase of grid positions.
export function detour(start,goal,canStep) {
  function clear(a,b) {
    const dx=b.x-a.x,dz=b.z-a.z;
    const steps=Math.ceil(Math.hypot(dx,dz)/.04);
    let x=a.x,z=a.z;
    for(let i=1;i<=steps;i++){
      const u=a.x+dx*i/steps,v=a.z+dz*i/steps;
      if(!canStep(u,v,x,z))return false;
      x=u;
      z=v;
    }
    return true;
  }
  if(clear(start,goal))return [];
  const queue=[{...start,i:0,j:0}],seen=new Set(['0,0']);
  for(let n=0;n<queue.length;n++) {
    const current=queue[n];
    if(Math.hypot(current.x-goal.x,current.z-goal.z)<spacing*1.5&&clear(current,goal)) {
      const bends=[];
      let next=goal;
      for(let p=current;p.parent;p=p.parent) {
        if(clear(p.parent,next))continue;
        next={x:p.x,z:p.z};
        bends.push(next);
      }
      return bends;
    }
    for(const [di,dj] of neighbors) {
      const i=current.i+di,j=current.j+dj,key=i+','+j;
      if(seen.has(key))continue;
      const x=start.x+i*spacing,z=start.z+j*spacing;
      if(!canStep(x,z,current.x,current.z))continue;
      seen.add(key);
      queue.push({x,z,i,j,parent:current});
    }
  }
}
