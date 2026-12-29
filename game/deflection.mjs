import { Matrix4, Vector3, Vector4 } from 'three';
import { beadCount, drainTime, shield } from './eyewear.mjs';
import { streamRadius } from './jet.mjs';

// Capsule centres measured in the individual rig parts, in metres.
const shapes={
  Shin:[[0,-.018,.008,0,-.337,.004,.074]],
  Boot:[[0,.062,-.01,0,.049,.145,.061],[0,.063,0,0,.121,0,.058]],
  Glove:[[0,.002,0,0,-.097,0,.04]],
  'Long sleeve':[[0,.016,0,0,-.19,0,.049]],
  'Rolled sleeve':[[0,.021,0,0,-.18,0,.039]],
  'Valve key':[[0,0,0,0,0,-.089,.025],[-.153,0,-.092,.153,0,-.092,.017]],
  'Service case':[[0,-.113,-.112,0,-.113,.112,.099],[0,-.249,-.112,0,-.249,.112,.099]],
};
const gravity=9.81, rate=36, fineRate=82;

export function jetContacts(scene) {
  const cloth=[],colliders=[],lenses=[];
  const from=new Vector3();
  const pose=new Matrix4(),inverse=new Matrix4(),point=new Vector3(),normal=new Vector3();
  for(const name of ['Technician','Relay lead'])scene.parent?.getObjectByName(name)?.traverse(node=>{
    if(node.name==='Safety glasses')lenses.push(shield(node,name==='Relay lead'));
    const parts=shapes[node.name];
    if(!parts||!node.isMesh)return;
    const id=cloth.length;
    // One shared shader, but a different local stain on each item.
    const coat=node.material.clone();
    coat.onBeforeCompile=node.material.onBeforeCompile;
    const damp=coat.userData.damp=new Vector4(0,0,0,0);
    node.material=coat;
    cloth.push({node,damp});
    for(const shape of parts)colliders.push({id,node,shape,remote:name==='Relay lead',start:new Vector3(),axis:new Vector3()});
  });

  function prepare(state,x) {
    scene.updateWorldMatrix(true,false);
    inverse.copy(scene.matrixWorld).invert();
    let near=false;
    for(const part of colliders) {
      const {node,start,axis,shape}=part;
      part.active=false;
      if(!node.visible||(part.remote&&!state.partner))continue;
      node.updateWorldMatrix(true,false);
      pose.multiplyMatrices(inverse,node.matrixWorld);
      start.fromArray(shape).applyMatrix4(pose);
      axis.fromArray(shape,3).applyMatrix4(pose);
      if(Math.min(start.y,axis.y)>1.15||Math.min(start.z,axis.z)>1.43||
        Math.max(start.z,axis.z)<.06||Math.max(start.x,axis.x)<x-.57||Math.min(start.x,axis.x)>x+.53)continue;
      part.radius=shape[6]*pose.getMaxScaleOnAxis();
      axis.sub(start);
      part.inv=1/Math.max(1e-9,axis.lengthSq());
      part.active=near=true;
    }
    if(near)for(const lens of lenses)if(!lens.lead||state.partner)lens.update(scene.matrixWorld);
    return near;
  }

  function touching(size) {
    for(const {id,start,axis,active,radius,inv} of colliders) {
      if(!active)continue;
      normal.subVectors(point,start);
      normal.addScaledVector(axis,-Math.max(0,Math.min(1,normal.dot(axis)*inv)));
      if(normal.lengthSq()<=(radius+size)**2)return id;
    }
    return -1;
  }

  function stain(id,time,strength) {
    const node=cloth[id].node;
    const local=node.worldToLocal(point.clone().applyMatrix4(scene.matrixWorld));
    return {id,time,strength,kind:node.name,local:Object.freeze(local.toArray())};
  }

  function intercept(t,x,jet,ground) {
    // Same launch history, gravity and perturbation as the GPU ribbon.
    // The first crossing wins, not the boot nearest the final puddle.
    for(let i=1;i/240<ground.age;i++) {
      const age=i/240, speed=jet.at(age);
      if(speed<.04)continue;
      const travel=speed*age;
      point.set(x-.35*travel+.013*age*Math.sin(72*(t-age)),.46+.44*travel-4.905*age*age,.21+1.7*travel);
      const id=touching(streamRadius(speed,age));
      if(id>=0) {
        normal.normalize();
        return Object.freeze({...stain(id,t,1),age,speed,x:point.x,y:point.y,z:point.z,
          nx:normal.x,ny:normal.y,nz:normal.z});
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
    if(state.replaying||prior?.bay===bay&&prior.time===t) {
      if(prior?.bay===bay)jet.interrupt(prior.strike?.age);
      return;
    }
    const near=(ground.speed>.02||jet.at(0)>.02||prior?.mist.length)&&prepare(state,x);
    const hit=near?intercept(t,x,jet,ground):null;
    jet.interrupt(hit?.age);
    if(!hit&&!prior?.strike&&!prior?.drops.length&&!prior?.mist.length&&!prior?.glass?.length&&
        (!near||!dt||jet.at(0)<.25))return;
    const marks={...prior?.marks};
    const glass=prior?.glass?.filter(d=>t-d.time<drainTime)??[];
    let drops=prior?.drops??[];
    if(drops.length)drops=drops.filter(d=>t-d.born<d.flight+dt);
    const tick=Math.floor(t*rate);
    if(hit) {
      marks[hit.id]=hit;
      if(!prior?.strike||prior.tick<tick) {
        const first=prior?.strike?Math.max(tick-3,prior.tick+1):tick;
        drops=drops.slice();
        for(let i=first;i<=tick;i++)drops.push(runoff(hit,i));
      }
    }
    // The fine fan breaks away at the damaged union. Use launch speed,
    // then sweep individual beads up to the current contact or floor.
    const mist=[];
    function fly(drop) {
      const {born,u,v,w,flight}=drop;
      const end=Math.min(flight,t-born);
      if(near)for(let age=Math.max(0,t-born-dt);age<end;) {
        const high=drop.high&&age<.35;
        if(high)from.set(drop.x+u*age,drop.y+age*(v-.5*gravity*age),drop.z+w*age);
        age=Math.min(end,age+1/120);
        point.set(drop.x+u*age,drop.y+age*(v-.5*gravity*age),drop.z+w*age);
        if(high&&point.y>.79)for(const lens of lenses) {
          if(lens.lead&&!state.partner)continue;
          const hit=lens.catchDrop(from,point,born+age);
          if(!hit)continue;
          if(glass.length<beadCount)glass.push(hit);
          return;
        }
        const id=touching(.0016);
        if(id<0)continue;
        const last=marks[id];
        const wet=last?Math.max(0,last.strength-(t-last.time)/18):0;
        if(wet<.67)marks[id]=Object.freeze(stain(id,t,Math.min(.76,wet+.19)));
        return;
      }
      if(t-born<flight+dt)mist.push(drop);
    }
    if(prior?.bay===bay)for(const drop of prior.mist)fly(drop);
    const end=Math.floor(t*fineRate);
    if(near&&dt>0)for(let i=Math.max(end-8,Math.floor((t-dt)*fineRate)+1);i<=end;i++) {
      const born=i/fineRate,speed=jet.at(t-born);
      if(speed<.25)continue;
      const angle=2.39996*i;
      // A fine spray from the high lip clears the fitting. A low head or
      // an intervening glove can stop it short of a kneeling technician.
      const high=i%4===0;
      const v=high?speed*(4.49+.49*Math.sin(angle*2.71)):speed*(2.11+.34*Math.sin(angle*.74));
      const u=high?v*(.37+.13*Math.cos(angle)):1.46*speed*Math.cos(angle);
      const w=high?v*(.348+.117*Math.sin(angle)):speed*(1.75+.49*Math.sin(angle));
      const flight=(v+Math.sqrt(v*v+2*gravity*.451))/gravity;
      fly(Object.freeze({x:high?x+.023:x,y:.46,z:high?.226:.21,u,v,w,flight,born,high}));
    }
    const event=(prior?.event??0)+Number(!!hit&&prior?.strike?.id!==hit.id);
    state.wash=Object.freeze({bay,strike:hit,marks:Object.freeze(marks),drops:Object.freeze(drops),
      mist:Object.freeze(mist),glass:Object.freeze(glass),time:t,tick,event});
  }

  function show(state,t,dt,drops,disturb) {
    const wash=state.wash;
    for(const lens of lenses)lens.settle(!state.reduced&&wash?.glass,t);
    for(const [id,{damp}] of cloth.entries()) {
      const hit=wash?.marks[id];
      if(!hit||state.reduced)damp.w=0;
      else damp.set(...hit.local,Math.max(0,hit.strength-(t-hit.time)/18));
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
    for(const spray of [wash.drops,wash.mist])for(const {x,y,z,u,v,w,born,flight} of spray) {
      const age=t-born;
      const fine=spray===wash.mist;
      if(age<0)continue;
      if(age>=flight) {
        if(!state.replaying&&age-dt<flight)disturb(x+u*flight,z+w*flight,fine?.09:.39);
        continue;
      }
      drops.emit(x+u*age,y+age*(v-.5*gravity*age),z+w*age,fine?.0013:.005,
        u*.003,(v-gravity*age)*.003,w*.003,0,[.48,.84,.99],fine?.47:.95);
    }
  }
  return {collect,show};
}
