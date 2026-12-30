import { CylinderGeometry, DoubleSide, InstancedMesh, ShaderMaterial, Vector2 } from 'three';
import { nominalFlow } from './instruments.mjs';
import { fittingHeight, tubeRange } from './lighting-layout.mjs';

// Q = A v. Convert the metered flow to m³/s before solving the section
// of the falling stream. The capsule sweep and surface use the same core.
const volume=nominalFlow/(60000*Math.PI);
const horizontal=Math.hypot(.35,1.7);
export function streamRadius(fraction,age) {
  const speed=Math.hypot(horizontal*fraction,.44*fraction-9.81*age);
  return Math.sqrt(volume*fraction/Math.max(.08,speed));
}

// Fifty 1/120 s sections cover the longest flight from the coupling.
// Pressure at *launch* controls each parcel, including the tail that falls
// after the technician shuts the valve.
const count=51,hz=120;
const launchHistory=()=>({head:new Float32Array(count),hz});
function advance(flow,t,pressure,reset) {
  const {head,last,previous,tick}=flow;
  const frame=Math.floor(t*hz);
  if(reset||last==null||t<last||frame-tick>=count)head.fill(pressure);
  else if(frame>tick) {
    const steps=frame-tick;
    head.copyWithin(steps,0,count-steps);
    for(let j=0;j<steps;j++) {
      const mix=((frame-j)/hz-last)/(t-last);
      head[j]=previous+(pressure-previous)*Math.min(1,Math.max(0,mix));
    }
  }
  flow.last=t;flow.tick=frame;flow.previous=pressure;
}

export function createFlow() {
  const live=launchHistory();
  let head=live.head;
  function at(age) {
    const t=Math.min(count-1,Math.max(0,age*hz));
    const i=Math.floor(t);
    return head[i]+(t-i)*((head[i+1]??head[i])-head[i]);
  }
  function update(t,pressure,reset,state,bay) {
    if(state?.replaying) {
      head=state.jetFlows?.[bay]?.head??new Float32Array(count).fill(pressure);
    } else {
      // Meshes are pooled; keep the live integrator with its shift and bay.
      const bays=state && (state.jetFlows??={});
      const flow=bays?(bays[bay]??=launchHistory()):live;
      advance(flow,t,pressure,reset||flow.held);
      flow.held=state?.reduced;
      head=flow.head;
    }
    // Locate the crossing of the film, rather than redirecting the entire
    // jet in the frame the head changes.
    let y=.46;
    for(let i=1;i<count;i++) {
      const age=i/hz;
      const next=.46+age*(.44*head[i]-4.905*age);
      if(next<=0) {
        const end=(i-1+y/(y-next))/hz;
        const speed=at(end);
        return {speed,range:speed*end,age:end};
      }
      y=next;
    }
    return {speed:0,range:0,age:0};
  }
  return {get head(){return head},at,update};
}

const shape=`
  uniform float head[${count}],clock;
  varying vec3 site,n;
  varying float age,fraction,spray;
  vec3 path(int i) {
    float t=float(i)/${hz}.;
    float travel=t*head[i];
    return vec3(-.35*travel+.013*t*sin(72.*(clock-t)),.46+.44*travel-4.905*t*t,.21+1.7*travel);
  }
  void main() {
    int i=int(uv.y*${count-1}.+.5);
    age=float(i)/${hz}.;
    fraction=head[i];
    vec3 tangent=normalize(path(min(${count-1},i+1))-path(max(0,i-1)));
    vec3 across=normalize(cross(tangent,vec3(.98,0.,.2)));
    vec3 normalDir=position.x*across+position.z*cross(across,tangent);
    float speed=length(vec2(${horizontal}*fraction,.44*fraction-9.81*age));
    float phase=clock-age;
    float wave=sin(98.*phase+2.*normalDir.x)+.54*cos(161.*phase+normalDir.y+sin(45.*phase));
    float neck=smoothstep(.05,.34,age);
    float radius=sqrt(${volume}*fraction/max(.08,speed))*(1.+(.059+.26*neck)*wave);
    // The outer sleeve is entrained air. The inner stream still carries
    // the metered volume and shares the collision solver's cross-section.
    spray=float(gl_InstanceID);
    radius*=1.+spray*(.32+1.54*neck+.19*wave);
    site=(modelMatrix*vec4(path(i)+radius*normalDir,1.)).xyz;
    n=normalDir+tangent*(.11+.27*neck)*wave;
    gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
  }
`;

const liquid=`
  uniform sampler2D sceneColor,solid,field,tubes;
  uniform float stopAge,clock;
  uniform vec2 pixel;
  uniform bool composite;
  varying vec3 site,n;
  varying float age,fraction,spray;
  void main() {
    if(site.y<.009||fraction<.028||age>stopAge)discard;
    if(composite&&gl_FragCoord.z>texture2D(solid,gl_FragCoord.xy*pixel).r)discard;
    vec3 eddy=texture2D(field,vec2(.78*(clock-age),.11*n.x+.08*n.y)).rgb-.5;
    vec3 normal=normalize(n+eddy*(.24+age));
    vec3 eye=normalize(cameraPosition-site);
    float cosine=min(1.,dot(normal,eye));
    if(cosine<=.0)discard;
    vec2 uv=gl_FragCoord.xy*pixel;
    vec3 through=vec3(.09,.24,.27);
    if(composite) {
      vec3 ray=refract(-eye,normal,1./1.333);
      vec2 bend=(mat3(viewMatrix)*(ray+eye)).xy;
      vec2 to=clamp(uv+bend*.042,.001,.999);
      if(texture2D(solid,to).r<gl_FragCoord.z)to=uv;
      through=texture2D(sceneColor,to).rgb*vec3(.52,.93,.94);
    }
    vec3 r=reflect(-eye,normal);
    float f=.02+.98*pow(1.-cosine,5.);
    vec2 hit=site.xz+r.xz*(${fittingHeight}-site.y)/max(.025,r.y);
    vec2 cell=clamp(vec2(floor((hit.x+9.6)/3.28),round(hit.y/2.32)),vec2(0.,-2.),vec2(5.,2.));
    vec2 offset=abs(hit-vec2(cell.x*3.28-8.07,cell.y*2.32));
    float lum=smoothstep(.13,.39,r.y)*(1.-smoothstep(.065,.24,offset.y))*(1.-smoothstep(1.47,1.6,offset.x));
    vec3 lamp=texture2D(tubes,(cell+vec2(.5,2.5))/vec2(6.,5.)).rgb*${tubeRange.toFixed(1)};
    vec3 reflected=vec3(.11,.16,.21)+.72*lamp*lum;
    float air=smoothstep(.075,.31,eddy.b+.2*eddy.g+.25*age);
    vec3 c=mix(through,reflected,.12+.84*f);
    c+=vec3(.009,.225,.196)*cosine*fraction;
    c+=vec3(.69,.91,.96)*(.052+.12*f+air*(.21+age)*fraction);
    float cover=composite?.93:.59;
    if(spray>.5) {
      float foam=smoothstep(.015,.345,eddy.b+.63*eddy.g+.28*age);
      c=mix(vec3(.014,.42,.49),vec3(.72,1.04,1.12),foam)+reflected*.21;
      cover=(.06+.58*foam+.38*f)*smoothstep(.025,.62,fraction);
    }
    gl_FragColor=vec4(c,cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createJet(parent,clock,separate,field,tubes) {
  const flow=createFlow();
  const uniforms={
    clock,field:{value:field},tubes:{value:tubes},
    head:{value:flow.head},composite:{value:false},stopAge:{value:1},
    sceneColor:{value:null},solid:{value:null},pixel:{value:new Vector2()},
  };
  const material=new ShaderMaterial({
    uniforms,vertexShader:shape,fragmentShader:liquid,side:DoubleSide,
    depthWrite:false,transparent:true,forceSinglePass:true,
  });
  const jet=new InstancedMesh(new CylinderGeometry(1,1,1,12,count-1,true),material,2);
  jet.frustumCulled=false;
  jet.renderOrder=4;
  if(separate)jet.layers.set(6);
  parent.add(jet);
  function update(t,pressure,state,bay) {
    const landing=flow.update(t,pressure,state.reduced,state,bay);
    uniforms.head.value=flow.head;
    uniforms.stopAge.value=1;
    jet.visible=pressure>.02||landing.speed>.02;
    return landing;
  }
  // Reuse the resolved scene texture. Only fragments covered by the stream
  // are shaded again, without a second draw of the entire hall.
  function composite(renderer,camera,color,depth){
    if(!jet.visible)return;
    const mask=camera.layers.mask,clear=renderer.autoClear;
    uniforms.composite.value=true;
    uniforms.sceneColor.value=color;
    uniforms.solid.value=depth;
    uniforms.pixel.value.set(1/renderer.domElement.width,1/renderer.domElement.height);
    camera.layers.set(6);
    renderer.autoClear=false;
    try { renderer.render(jet,camera); }
    finally {
      camera.layers.mask=mask;
      renderer.autoClear=clear;
      uniforms.composite.value=false;
      uniforms.sceneColor.value=uniforms.solid.value=null;
    }
  }
  return {update,composite,at:flow.at,
    interrupt(age=1){uniforms.stopAge.value=age},
    get stop(){return uniforms.stopAge.value}};
}
