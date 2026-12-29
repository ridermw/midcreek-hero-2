import {
  AdditiveBlending, BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group,
  Line, LineBasicMaterial, Mesh, PlaneGeometry, Points, PointsMaterial,
  ShaderMaterial, TubeGeometry, Vector3,
} from 'three';
import { bays } from './hall.mjs';
import { readings } from './shift.mjs';

function path(points) {
  return new CatmullRomCurve3(points.map(p=>new Vector3(...p)));
}

function channel(parent,route,accent,speed) {
  const geometry=new TubeGeometry(route,84,.024,6,false);
  const material=new ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    uniforms:{tone:{value:new Color(accent)},elapsed:{value:0},strength:{value:0}},
    vertexShader:`
      varying vec2 link;
      void main(){
        link=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 link;
      uniform vec3 tone;
      uniform float elapsed;
      uniform float strength;
      void main(){
        float s=fract(link.x*8.-elapsed);
        float tail=pow(s,8.);
        float core=smoothstep(.89,1.,s);
        gl_FragColor=vec4(mix(tone,vec3(.9,1.,1.),core),(.24+.5*tail+.26*core)*strength);
        #include <colorspace_fragment>
      }`,
  });
  const line=new Mesh(geometry,material);
  line.renderOrder=9;
  parent.add(line);
  return (seconds,brightness) => {
    material.uniforms.elapsed.value=seconds*speed;
    material.uniforms.strength.value=brightness;
  };
}

function spectrum() {
  const material = new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{ alpha:{value:0}, clock:{value:0}, level:{value:0}, spot:{value:0} },
    vertexShader:`
      varying vec2 positionUV;
      void main(){
        positionUV=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float alpha,clock,level,spot;
      varying vec2 positionUV;
      void main(){
        vec2 v=positionUV*vec2(1.,2.7);
        vec2 p=floor(v*68.)/68.;
        float vent=.5+.5*cos(p.y*49.);
        float field=level*exp(-3.7*length((p-vec2(.55+.057*sin(8.*p.y+clock),spot))*vec2(1.,.63)));
        float intensity=field*(.91+.09*vent)+vent*.07+.02*sin(8.*p.x+clock);
        vec3 cold=mix(vec3(.024,.13,.31),vec3(.06,.77,.68),smoothstep(.035,.22,intensity));
        vec3 warm=mix(vec3(1.,.32,.08),vec3(1.,.95,.6),smoothstep(.53,.81,intensity));
        vec3 sensor=mix(cold,warm,smoothstep(.26,.45,intensity));
        float contour=(1.-smoothstep(.02,.06,abs(fract(intensity*8.)-.5)))*.35;
        gl_FragColor=vec4(sensor+contour,.62*alpha);
        #include <colorspace_fragment>
      }`,
  });
  return material;
}

export function createTracer(scene) {
  const root=new Group();
  scene.add(root);
  const faces=bays.map(bay=>{
    const material=spectrum();
    const panel=new Mesh(new PlaneGeometry(.66,1.91),material);
    panel.position.set(bay*.8+.4,1.105,.044);
    panel.renderOrder=7;
    root.add(panel);
    return {bay,values:material.uniforms};
  });
  const pulses=[];
  const drops=[];
  for(const [i,color] of [0x56ffd6,0xffba44,0x59bbff].entries()){
    const start=3.53-i*.096;
    const base=-.09-i*.036;
    pulses.push(channel(root,path([[-7,base,start],[-2,base,start],[3,base,start],[8,base,start]]),color,i===0?1.36:-1.1));
    const branch=new Group();
    root.add(branch);
    const feed=path([[0,base,start],[.002,base,.59],[0,base,.21],[0,.092,.096],[0,.85,.096],[.009,2.08,.096]]);
    pulses.push(channel(branch,feed,color,i===2?-.8:1.8));
    drops.push(branch);
  }
  const samples=[];
  for(const bay of bays) {
    for (let i=0;i<=21;i++) samples.push(bay*.8+.4,-.08,.1+i*.16);
  }
  const taps=new Points(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(samples,3)),
    new PointsMaterial({size:.024,transparent:true,color:0x8df2ff,depthTest:false,depthWrite:false}));
  taps.renderOrder=8;
  root.add(taps);
  const ring=new Line(new BufferGeometry().setFromPoints(Array.from({length:145},(_,i)=>
    new Vector3(Math.sin(i*Math.PI/72),0,Math.cos(i*Math.PI/72)))),
    new LineBasicMaterial({color:0x93e9f8,transparent:true,blending:AdditiveBlending,depthWrite:false}));
  root.add(ring);
  return (state,job,time,dt) => {
    const scanning=state.scan&&state.station==null;
    if(!state.replaying) {
      if(state.traceOn!==scanning) {
        state.traceOn=scanning;
        state.traceOrigin=time;
      }
      const from=state.traceGain??0;
      state.traceGain=from+(Number(scanning)-from)*(state.reduced?1:1-Math.exp(-dt*10));
    }
    const brightness=state.traceGain??Number(scanning);
    const origin=state.traceOrigin??time;
    root.visible=brightness>.01;
    if(!root.visible)return 0;
    const elapsed=state.reduced?0:time;
    const x=job.bay*.8+.4;
    const reach=((time-origin)*.54)%1;
    ring.visible=!state.reduced;
    ring.position.set(x,.023,.27);
    ring.scale.setScalar(reach*6);
    ring.material.opacity=brightness*(1-reach);
    taps.material.opacity=brightness*.48;
    for(const {bay,values} of faces) {
      const n=readings(state,bay);
      values.alpha.value=brightness;
      values.clock.value=elapsed;
      values.level.value=Math.max(0,1-Math.min(...n)/100);
      values.spot.value=job.type==='coolant'?.62:job.type==='thermal'?2:1.25;
    }
    drops.forEach((d,i)=>{d.position.x=x+.083*(i-1)});
    for(const update of pulses)update(elapsed,brightness);
    return brightness;
  };
}
