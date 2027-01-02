import {
  BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { bays } from './hall.mjs';

// Gauge order, plus the independent release line to the exit console.
export const tones = `
  const vec3 bus=vec3(1.35,.59,.037), water=vec3(.025,1.05,.79);
  const vec3 air=vec3(1.2,.23,.044), fibre=vec3(.047,.42,1.29);
  const vec3 alarm=vec3(1.46,.063,.035), mint=vec3(.19,1.29,.8);
  vec3 hue(float service) {
    return service<.5?bus:service<1.5?water:service<2.5?air:service<3.5?fibre:alarm;
  }
  float band(float d,float r,float aa) {
    return 1.-smoothstep(r-aa,r+aa,abs(d));
  }
`;

const glass = `
  uniform vec4 focus;
  uniform vec3 grip;
  float opening(vec2 p) {
    // Two 600 mm tiles, registered to the raised floor, not the rack pitch.
    float edge=abs(p.x-round(focus.x/.6)*.6)-.6;
    if(focus.z>3.5)edge=min(edge,abs(p.x-round(grip.x/.6)*.6)-.6);
    float deck=min(abs(p.y-1.8)-.6,max(edge,abs(p.y-.6)-.6));
    return max(deck,abs(p.x-.9)-7.485);
  }
`;

const bed = `
  varying vec2 p;
  uniform float gain;
  ${tones}
  ${glass}
  void main() {
    vec2 tile=abs(mod(p+.3,.6)-.3);
    float d=opening(p), aa=clamp(fwidth(d),.001,.024);
    float seam=min(tile.x,tile.y);
    float cut=1.-smoothstep(-aa,aa,d);
    float sill=band(d+.018,.013,aa);
    float steel=band(d+.038,.006,aa)+.5*band(d+.006,.005,aa);
    float clampX=band(tile.x,.034,aa);
    float crossbar=mix(clampX,band(tile.y,.03,aa),step(p.y,1.19));
    float bolt=length(tile-.034);
    float studs=band(bolt,.019,aa);
    float hatch=band(mod(p.x+p.y,.074)-.037,.018,aa);
    float rib=band(mod(p.x,.048)-.024,.006,aa);
    float well=smoothstep(.01,.17,-d);
    vec3 c=vec3(.004,.013,.023)+well*vec3(.003,.014,.021);
    float slot=band(tile.x-.17,.086,aa)*band(mod(p.y,.072)-.036,.014,aa);
    c+=vec3(.042,.068,.073)*(crossbar+.14*rib+.17*slot);
    c+=vec3(.092,.128,.137)*(sill+steel)+.14*bus*sill*hatch;
    c+=vec3(.33,.45,.46)*studs*(1.-band(bolt,.008,aa));
    c+=vec3(.32,.78,.79)*band(d-.005,.0035,aa);
    float tick=band(mod(p.x+.05,.1)-.05,.004,aa);
    float scale=band(abs(p.y-1.8)-.638,mix(.012,.024,clampX),aa)*tick;
    c+=water*scale;
    float dial=band(seam,.003,aa)*band(max(tile.x,tile.y),.052,aa);
    c+=.53*water*dial;
    float opacity=max(.94*cut,max(.63*dial,1.-smoothstep(.003,.019,d)));
    opacity=max(opacity,scale);
    gl_FragColor=vec4(c,opacity*gain);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Sweep the filter at its highest stop so the bounds also cover reverse travel.
const filterTop=1.25;

// A tube's station is signed arc length in metres. The projected depth of
// buried stock is that of the glass, not that of the pipe: the view still
// has real parallax, but shoes, the cart and the controls win the depth test.
const project = `
  attribute vec4 stock;
  uniform vec3 grip;
  varying vec4 tube;
  varying vec3 site, n;
  void main() {
    tube=stock;
    vec3 point=position;
    if(stock.w>2.5) {
      // Only the final elbow moves. The air return has negative station.
      float lift=grip.y-${filterTop};
      point.y+=lift;
      tube.x-=lift;
      tube.w=1.;
    }
    n=mat3(modelMatrix)*normal;
    site=(modelMatrix*vec4(point,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
    // Preserve clip w for perspective-correct station and normal interpolation.
    gl_Position.z+=projectionMatrix[3].z*max(0.,.004-site.y)/(cameraPosition.y-.004);
  }
`;

const jacket = `
  varying vec4 tube;
  varying vec3 site, n;
  uniform float gain, clock;
  uniform vec4 flow, supply;
  ${tones}
  ${glass}
  void main() {
    float s=tube.x, a=tube.y, id=tube.z;
    bool primary=abs(focus.z-id)<.1;
    bool branch=tube.w>.5, secondary=tube.w>1.5;
    vec4 state=branch&&!secondary?flow:supply;
    float live=id<.5?state.x:id<1.5?state.y:id<2.5?state.z:id<3.5?state.w:float(focus.w<1.5);
    if(secondary&&abs(site.x-focus.x)<.4)live=0.;
    if(id>3.5&&focus.w<.5)s=-s;
    float service=primary?(branch?1.16:.77):branch?.34:.42;
    vec3 tint=hue(id);
    if(id>3.5)tint=focus.w<.5?alarm:focus.w<1.5?bus:mint;
    if(primary&&focus.w>1.5)tint=mix(tint,mint,.65);
    float t=clock*(id<.5||id>2.5?1.:id>1.5?live:step(.01,live));
    float aa=clamp(fwidth(s),.001,.024);
    float packet, core;
    if(id<.5) {
      // Rigid bars: paired charge fronts and insulating separators.
      float j=mod(s-t*1.67+.026*abs(sin(a)),.81);
      packet=band(j-.14,.048,aa)+.6*band(j-.26,.023,aa);
      core=.54+.34*band(mod(s,.105)-.052,.034,aa);
    } else if(id<1.5) {
      // A returning meniscus and a long, translucent wake.
      float j=mod(s-t*.76+.018*sin(3.*a+11.*s),.67);
      packet=band(j-.46,.026,aa)+.65*smoothstep(.07,.46,j)*(1.-smoothstep(.46,.51,j));
      core=.59+.12*sin(4.*a+s*34.-t*11.)+.21*sin(3.*a+s*14.+t*5.);
    } else if(id<2.5) {
      float j=mod(s-t*.96+.038*cos(2.*a),.61);
      packet=band(j-.17,.021,aa)+.66*band(j-.28,.04,aa);
      core=.66+.29*cos(5.*a+6.*s-3.*t);
    } else {
      // Packet groups, separated by a guard interval.
      float j=mod(s-t*1.34,.73);
      packet=band(j-.14,.068,aa)+band(j-.29,.022,aa)+.72*band(j-.41,.019,aa);
      core=.49+.34*cos(3.*a+s*23.);
    }

    vec3 normal=normalize(n), eye=normalize(cameraPosition-site);
    float face=abs(dot(eye,normal));
    float key=max(0.,dot(normal,normalize(eye+vec3(-.37,.85,.49))));
    float sheen=pow(key,29.);
    float joint=abs(mod(abs(s)+.15,1.2)-.6);
    if(branch)joint=min(joint,abs(abs(s)-.068));
    float cuff=band(joint,.066,aa);
    float rib=band(joint-.044,.011,aa);
    float edge=band(joint-.051,.0035,aa)+band(joint-.062,.003,aa);
    vec3 metal=vec3(.098,.136,.156)*(.24+.78*key+2.8*sheen);
    metal=mix(metal,vec3(.009,.022,.028),rib)+.38*edge;
    float lens=.13+.74*face*face;
    float pulse=live*service*packet;
    float stripe=band(cos(a*3.),.119,.072);
    float energy=live>0.&&!branch?.28+.72*live:live;
    vec3 c=tint*service*(.023+energy*(.046+core*lens+.08*stripe));
    c+=pulse*(tint*2.54+vec3(.63))*lens;
    c+=tint*service*live*.23*pow(1.-face,4.);
    c+=.084*sheen+vec3(.02,.028,.021)*key;
    c=mix(c,metal,cuff)+tint*live*.55*band(joint,.006,aa);
    if(live<.01&&focus.w<1.5) {
      c+=alarm*band(joint-.073,.008,aa);
      if(primary)c+=tint*.37*band(mod(s,.12)-.06,.032,aa)*lens;
    }
    float opacity=.965;
    if(secondary)opacity=.32*(1.-smoothstep(.85,2.35,abs(site.x-focus.x)))*step(.4,abs(site.x-focus.x));
    if(site.y<0.) {
      vec2 pane=mix(cameraPosition,site,(cameraPosition.y-.004)/(cameraPosition.y-site.y)).xz;
      float cover=smoothstep(-.007,.017,opening(pane));
      opacity*=1.-.91*cover;
      vec2 tile=abs(mod(pane+.3,.6)-.3);
      float strap=branch?tile.y:tile.x;
      float width=clamp(fwidth(strap),.001,.02);
      float support=band(strap,.022,width);
      vec3 chrome=vec3(.027,.045,.061)+.19*band(strap-.012,.004,width);
      c=mix(c,chrome,.86*support);
      c*=1.-.41*band(min(tile.x,tile.y),.004,width);
    }
    gl_FragColor=vec4(c,opacity*gain);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Sweep the round stock in a single indexed batch. Only the bends need
// intermediate sections; the straight portions can span the entire row.
function loom() {
  const positions=[], normals=[], stock=[], indices=[];
  const sides=10;
  function run(id,radius,points,kind=1,direction=1,elbowKind=kind) {
    const ends=points.map(p=>new Vector3(...p));
    const path=[ends[0]];
    let elbow=Infinity;
    for(let j=1;j<ends.length-1;j++) {
      elbow=path.length;
      const [a,b,c]=[ends[j-1],ends[j],ends[j+1]];
      const bend=Math.min(.149,b.distanceTo(a)*.46,b.distanceTo(c)*.46);
      const start=b.clone().lerp(a,bend/b.distanceTo(a));
      const end=b.clone().lerp(c,bend/b.distanceTo(c));
      for(let i=0;i<=5;i++) {
        const k=i/5;
        path.push(start.clone().multiplyScalar((1-k)**2).addScaledVector(b,2*k*(1-k)).addScaledVector(end,k*k));
      }
    }
    path.push(ends.at(-1));
    const axis=new Vector3(), side=new Vector3(), up=new Vector3(), n=new Vector3();
    let distance=0;
    for(let j=0;j<path.length;j++) {
      const p=path[j];
      const previous=path[j-1];
      if(previous)distance+=p.distanceTo(previous);
      axis.subVectors(path[j+1]??p,previous??p).normalize();
      if(!j)up.set(0,1,0);
      if(Math.abs(axis.dot(up))>.99)up.set(1,0,0);
      side.crossVectors(up,axis).normalize();
      up.crossVectors(axis,side).normalize();
      const section=j>=elbow?elbowKind:kind;
      for(let i=0;i<=sides;i++) {
        const angle=i*Math.PI*2/sides;
        n.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
        const k=positions.length/3;
        positions.push(p.x+radius*n.x,p.y+radius*n.y,p.z+radius*n.z);
        normals.push(n.x,n.y,n.z);
        stock.push(distance*direction,angle,id,section);
        if(j&&i)indices.push(k-sides-2,k-sides-1,k-1,k-1,k-sides-1,k);
      }
    }
  }
  function geometry() {
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('normal',new Float32BufferAttribute(normals,3));
    g.setAttribute('stock',new Float32BufferAttribute(stock,4));
    g.setIndex(indices);
    return g;
  }
  return {run,geometry};
}

function distribution() {
  const main=loom();
  for(const [id,r,z,dir] of [
    [0,.037,1.337,1],[0,.037,1.445,1],[1,.073,1.608,1],[1,.066,1.789,-1],
    [2,.067,1.97,-1],[3,.026,2.111,1],[3,.026,2.187,-1],[3,.026,2.263,1],
  ])main.run(id,r,[[-6.6,-.134,z],[8.4,-.134,z]],0,dir);
  for(const bay of bays) {
    const x=bay*.8+.4;
    for(const sign of [-1,1]) {
      main.run(1,.018,[[x+sign*.265,-.101,1.69+sign*.1],[x+sign*.265,-.101,.116],
        [x+sign*.265,.212,.049]],2,-sign);
    }
  }
  return main.geometry();
}

function takeoff(x,grip,circuit,filter) {
  const tap=loom();
  if(circuit===4) {
    for(const side of [-1,1]) {
      const z=side<0?1.45:1.277;
      const box=grip.x+side*.099;
      const rack=x+side*.19;
      const y=side<0?.703:1.999;
      tap.run(side<0?0:4,.033,[[grip.x,grip.y,.438],[box,grip.y,.438],[box,.072,.416],[box,-.069,.56],
        [box,-.069,z],[rack,-.069,z],[rack,-.069,.129],[rack,.167,.075],
        [rack,y,.067],[rack,y,side<0?.134:.242]],1,side);
    }
  } else for(const [id,r,dx,z,dir] of [
    [0,.028,-.264,1.386,1],[1,.043,-.126,1.608,1],[1,.034,.005,1.789,-1],
    [2,.039,.127,1.97,-1],[3,.024,.25,2.187,1],
  ]) {
    const at=x+dx;
    const end=x+(id===0?-.289:id===3?.286:dx);
    const feed=Math.round(x/.6)*.6+dx;
    const stem=[[feed,-.134,z],[feed,-.061,z-.15],[feed,-.061,.695],
      [at,-.061,.409],[at,-.061,.15],[at,.155,.082],[end,.26,.065]];
    if(id===circuit) {
      const y=filter?filterTop:grip.y;
      // Keep the sliding riser vertical so lift equals the change in length.
      const depth=filter?stem.at(-1)[2]:.064;
      stem.push([end,y,depth],[grip.x,y,Math.min(.135,grip.z-.115)]);
    } else stem.push([end,.276,-.043]);
    tap.run(id,r,stem,1,dir,filter&&id===circuit?3:1);
  }
  return tap.geometry();
}

export function serviceRuns(root,uniforms) {
  function mount(geometry,vertexShader,fragmentShader,order) {
    const mesh=new Mesh(geometry,new ShaderMaterial({
      transparent:true,depthWrite:false,uniforms,vertexShader,fragmentShader,
    }));
    mesh.layers.set(1);
    mesh.renderOrder=order;
    root.add(mesh);
    return mesh;
  }
  mount(new PlaneGeometry(15,2.52).rotateX(-Math.PI/2).translate(.9,.002,1.26),`
    varying vec2 p;
    void main() {
      p=position.xz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `,bed,-3);
  const main=mount(distribution(),project,jacket,-2);
  const tap=new Mesh(new BufferGeometry(),main.material);
  tap.layers.set(1);
  tap.renderOrder=-1;
  root.add(tap);
  let route;
  return (job,grip)=>{
    const filter=job.solution==='Change filter';
    const key=job.bay+'/'+job.type+'/'+(filter?job.solution:grip.y)+'/'+grip.x;
    if(route===key)return;
    route=key;
    tap.geometry.dispose();
    tap.geometry=takeoff(uniforms.focus.value.x,grip,uniforms.focus.value.z,filter);
  };
}
