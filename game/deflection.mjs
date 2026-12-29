import { Matrix4, Vector3, Vector4 } from 'three';

// Capsule centres measured in the individual rig parts, in metres.
const shapes={
  Shin:[[0,-.018,.008,0,-.337,.004,.074]],
  Boot:[[0,.062,-.01,0,.049,.145,.061],[0,.063,0,0,.121,0,.058]],
  Glove:[[0,.002,0,0,-.097,0,.04]],
  'Service case':[[0,-.113,-.112,0,-.113,.112,.099],[0,-.249,-.112,0,-.249,.112,.099]],
};
const gravity=9.81, rate=36;

export function jetContacts(scene) {
  const cloth=[],colliders=[];
  const pose=new Matrix4(),inverse=new Matrix4(),point=new Vector3(),normal=new Vector3();
  const rig=scene.parent?.getObjectByName('Technician');
  rig?.traverse(node=>{
    const parts=shapes[node.name];
    if(!parts||!node.isMesh)return;
    const id=cloth.length;
    // One shared shader, but a different local stain on each item.
    const coat=node.material.clone();
    coat.onBeforeCompile=node.material.onBeforeCompile;
    const damp=coat.userData.damp=new Vector4(0,0,0,0);
    node.material=coat;
    cloth.push({node,damp});
    for(const shape of parts)colliders.push({id,node,shape,start:new Vector3(),axis:new Vector3()});
  });

  function intercept(t,x,jet,ground) {
    scene.updateWorldMatrix(true,false);
    inverse.copy(scene.matrixWorld).invert();
    let near=false;
    for(const part of colliders) {
      const {node,start,axis,shape}=part;
      part.active=false;
      if(!node.visible)continue;
      node.updateWorldMatrix(true,false);
      pose.multiplyMatrices(inverse,node.matrixWorld);
      start.fromArray(shape).applyMatrix4(pose);
      axis.fromArray(shape,3).applyMatrix4(pose);
      if(Math.min(start.y,axis.y)>.62||Math.min(start.z,axis.z)>1.43||
        Math.max(start.z,axis.z)<.06||Math.max(start.x,axis.x)<x-.44||Math.min(start.x,axis.x)>x+.19)continue;
      part.radius=shape[6]*pose.getMaxScaleOnAxis()+.009;
      axis.sub(start);
      part.inv=1/Math.max(1e-9,axis.lengthSq());
      part.active=near=true;
    }
    if(!near)return null;
    // Same launch history, gravity and perturbation as the GPU ribbon.
    // The first crossing wins, not the boot nearest the final puddle.
    for(let i=1;i/240<ground.age;i++) {
      const age=i/240, speed=jet.at(age);
      if(speed<.04)continue;
      const travel=speed*age;
      point.set(x-.35*travel+.013*age*Math.sin(72*(t-age)),.46+.44*travel-4.905*age*age,.21+1.7*travel);
      for(const {id,start,axis,active,radius,inv} of colliders) {
        if(!active)continue;
        normal.subVectors(point,start);
        normal.addScaledVector(axis,-Math.max(0,Math.min(1,normal.dot(axis)*inv)));
        if(normal.lengthSq()>radius*radius)continue;
        normal.normalize();
        const node=cloth[id].node;
        const local=node.worldToLocal(point.clone().applyMatrix4(scene.matrixWorld));
        return Object.freeze({id,kind:node.name,age,speed,time:t,x:point.x,y:point.y,z:point.z,
          nx:normal.x,ny:normal.y,nz:normal.z,local:Object.freeze(local.toArray())});
      }
    }
    return null;
  }

  function runoff(hit,tick) {
    const {x,y,z,nx,ny,nz,speed}=hit;
    const angle=2.39996*tick;
    const vy=.44*speed-gravity*hit.age;
    const bounce=1.31*Math.max(0,.35*speed*nx-vy*ny-1.7*speed*nz);
    const u=.37*(-.35*speed+bounce*nx)+.29*Math.sin(angle);
    const v=.21*(vy+bounce*ny)+.32*Math.cos(angle*.76);
    const w=.37*(1.7*speed+bounce*nz)+.24*Math.cos(angle);
    const flight=(v+Math.sqrt(v*v+2*gravity*Math.max(.001,y-.009)))/gravity;
    return Object.freeze({x,y,z,u,v,w,born:tick/rate,flight});
  }

  function collect(state,t,dt,bay,x,jet,ground) {
    const prior=state.wash;
    const hit=state.replaying?(prior?.bay===bay?prior.strike:null):
      ground.speed>.02||jet.at(0)>.02?intercept(t,x,jet,ground):null;
    jet.interrupt(hit?.age);
    if(state.replaying||!hit&&!prior?.strike&&!prior?.drops.length)return;
    let marks=prior?.marks??{};
    let drops=prior?.drops??[];
    if(drops.length)drops=drops.filter(d=>t-d.born<d.flight+dt);
    const tick=Math.floor(t*rate);
    if(hit) {
      marks=Object.freeze({...marks,[hit.id]:hit});
      if(!prior?.strike||prior.tick<tick) {
        const first=prior?.strike?Math.max(tick-3,prior.tick+1):tick;
        drops=drops.slice();
        for(let i=first;i<=tick;i++)drops.push(runoff(hit,i));
      }
    }
    const event=(prior?.event??0)+Number(!!hit&&prior?.strike?.id!==hit.id);
    state.wash=Object.freeze({bay,strike:hit,marks,drops:Object.freeze(drops),tick,event});
  }

  function show(state,t,dt,drops,disturb) {
    const wash=state.wash;
    for(const [id,{damp}] of cloth.entries()) {
      const hit=wash?.marks[id];
      if(!hit||state.reduced)damp.w=0;
      else damp.set(...hit.local,Math.max(0,1-(t-hit.time)/18));
    }
    if(!wash||state.reduced)return;
    const hit=wash.strike;
    if(hit) {
      for(let i=0;i<18;i++) {
        const angle=i*2.39996,age=(t+i*.017)%(.068+i*.002);
        const a=.4*Math.sin(angle)+.59*hit.nx;
        const b=.44*Math.cos(angle*2)+.78*hit.ny;
        const c=.36*Math.cos(angle)+.52*hit.nz;
        drops.emit(hit.x+a*age,hit.y+age*(b-.5*gravity*age),hit.z+c*age,.002+.0015*(i%3),
          .004*a,.004*(b-gravity*age),.004*c,0,[.46,.79,.86],.89-6.5*age);
      }
    }
    for(const {x,y,z,u,v,w,born,flight} of wash.drops) {
      const age=t-born;
      if(age<0)continue;
      if(age>=flight) {
        if(!state.replaying&&age-dt<flight)disturb(x+u*flight,z+w*flight,.39);
        continue;
      }
      drops.emit(x+u*age,y+age*(v-.5*gravity*age),z+w*age,.005,
        u*.006,(v-gravity*age)*.006,w*.006,0,[.48,.84,.99],.95);
    }
  }
  return {collect,show};
}
