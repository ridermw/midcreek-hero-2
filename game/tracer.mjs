import {
  Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PlaneGeometry, ShaderMaterial,
  Vector3, Vector4,
} from 'three';
import { bays } from './hall.mjs';
import { readings } from './shift.mjs';
import { loopFlow, pumpSpeed } from './cascade.mjs';
import { supplyLevel } from './squall.mjs';
import { controlPoint } from './visor.mjs';
import { painted } from './fabrication.mjs';
import { serviceRuns, tones } from './service-runs.mjs';

// 21 two-unit trays, measured from the same sill as the stamped rack faces.
const rack = `
  ${tones}
  varying vec2 p;
  varying vec4 levels;
  varying float offset;
  uniform float gain, clock;
  uniform vec4 focus, flow, supply;

  void main() {
    const float pitch=.0889;
    float u=p.x, y=p.y-.17655, mid=.5*3.*pitch;
    float aa=clamp(.54*length(fwidth(p)),.0007,.027);
    float local=1.-step(.2,abs(offset));
    float nearRack=1.-smoothstep(.1,2.65,abs(offset));
    float fault=local*(1.-step(1.5,focus.w));
    float closed=step(.5,focus.w)*(1.-step(1.5,focus.w));
    float centre=focus.y-.17655;
    float high=y-centre;
    float strain=max(0.,.90-levels.z);
    float loss=max(max(.9-levels.z,1.-levels.w),1.-min(levels.x,levels.y));
    float heat=clamp((.08+.81*loss+.84*strain)*(1.-.27*closed*local),0.,1.);
    float v=high-.12;
    float curl=.022*sin(9.*v-clock*2.1)+.027*cos(6.*v+clock);
    vec2 q=vec2((u-curl)*1.48,v*.76);
    float pressure=heat*exp(-2.84*dot(q,q));
    float contours=pressure*7.;
    float contour=band(fract(contours)-.5,.037,clamp(.57*fwidth(contours),.002,.23));
    float rim=contour*smoothstep(.095,.32,pressure);
    vec3 hot=mix(air,vec3(1.58,.033,.008),smoothstep(.48,1.,pressure));
    vec3 thermal=mix(vec3(.008,.13,.225),hot,smoothstep(.17,.57,pressure));
    vec3 colour=thermal*(.09+.54*pressure)+rim*vec3(.65,.3,.12);
    float alpha=(.061+.41*pressure+.53*rim)*nearRack;

    // A pair of headers and a six-unit exchanger per rack section. The
    // heated return is faster on the high side of a loaded bank.
    float line=abs(u)-.256;
    float side=sign(u);
    float header=band(line,.007,aa);
    float edge=band(abs(line)-.014,.002,aa);
    float row=mod(y,3.*pitch)-mid;
    float socket=length(vec2(line,row));
    float joint=band(socket-.014,.004,aa);
    float travel=mix(supply.y,flow.y,local);
    float speed=step(.01,travel)*(.57+.13*step(0.,u));
    float bead=mod(side*y+clock*speed+.067*offset,.43);
    float head=band(bead-.19,.05,aa)*travel;
    float tube=header*(.42+head)+.49*edge+.81*joint;
    float across=clamp(u/.512+.5,0.,1.);
    float sweep=sin(across*3.14159);
    float vent=row-sweep*(.024*sin(9.*y+3.*across+offset)+.02);
    float width=.046*sweep;
    float duct=band(abs(vent)-width,.0029,aa)+.63*band(vent,.003,aa);
    float packet=mod(u-clock*.48*step(.01,travel)+floor(y/(3.*pitch))*.153,.66);
    float wave=smoothstep(.22,.48,packet)*(1.-smoothstep(.48,.51,packet));
    duct*=.61+1.16*travel*wave;
    duct*=1.-smoothstep(.226,.26,abs(u));
    float circulation=tube+duct;
    vec3 stream=mix(water,mix(fibre,air,.14+.78*pressure),smoothstep(.25,.94,across));
    float strength=(.14+.67*nearRack+.25*local)*(.46+.54*travel);
    colour+=stream*circulation*strength+.66*head*header*strength;
    alpha+=clamp(circulation*strength,0.,.93);

    // Rack-unit witness marks and twin gauges. Far faces stay quiet.
    float x=abs(u);
    float tick=band(mod(y+pitch*.25,pitch*.5)-pitch*.25,.0015,aa);
    float major=band(mod(y+mid,2.*mid)-mid,.0029,aa);
    float gauge=band(x-.347,.0045,aa)*step(y/(21.*pitch),u<0.?levels.y:levels.x);
    float scale=band(x-.334,mix(.007,.019,major),aa)*max(tick,major);
    vec3 marker=u<0.?water:bus;
    float ink=.78*scale+gauge;
    colour+=ink*mix(marker,vec3(.77,.96,1.),scale);
    alpha+=ink*(.13+.33*nearRack+.34*local);

    // The active system has its own flow signature, not a mask over the grip.
    float axial=focus.z<.5?flow.x:focus.z<1.5?flow.y:focus.z<2.5?flow.z:focus.z<3.5?flow.w:fault;
    float rail=abs(u)-.296;
    float path=band(rail,.009,aa);
    float tracer=mod(y-side*clock*step(.01,axial)*.8,.414);
    float pulse=band(tracer-.14,.038,aa)+.62*band(tracer-.068,.01,aa);
    if(focus.z>1.5&&focus.z<2.5) {
      float drift=.087*sin(5.*u+3.*y-clock*axial)*sin(2.1*y);
      path+=band(abs(u)-.158-drift,.005,aa)+band(abs(u)-.107-drift,.003,aa);
      pulse=band(mod(y-clock*axial*.68,.39)-.18,.14,aa);
    }
    vec3 status=focus.w>1.5?mint:focus.w>.5?bus:alarm;
    float indicator=path*(.38+axial*(.54+.91*pulse))*local;
    if(axial<.01)indicator+=.71*local*path*band(mod(y,.087)-.044,.024,aa);
    colour+=(focus.w>1.5?mint:hue(focus.z))*indicator;
    alpha+=indicator;
    float h=focus.z<.5?.315:focus.z<1.5?.284:focus.z<2.5?.346:focus.z<3.5?.153:.406;
    float end=abs(high)-h;
    float corner=max(band(x-.322,.006,aa)*band(end+.046,.051,aa),
        band(end,.005,aa)*band(x-.269,.058,aa))*local;
    colour=mix(colour,status*1.57,corner);
    alpha+=corner;
    alpha+=.17*fault*band(min(abs(end),abs(x-.326)),.032,aa)*step(x,.33);
    gl_FragColor=vec4(colour,gain*min(.98,alpha));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function cabinets(root,uniforms) {
  const panels=new PlaneGeometry(.734,1.8669);
  const samples=new InstancedBufferAttribute(new Float32Array(bays.length*4),4);
  panels.setAttribute('sensors',samples);
  const sheet=new InstancedMesh(panels,new ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec4 sensors;
      varying vec2 p;
      varying vec4 levels;
      varying float offset;
      uniform vec4 focus;
      void main() {
        vec4 point=instanceMatrix*vec4(position,1.);
        p=vec2(position.x,point.y);
        levels=sensors;
        offset=point.x-position.x-focus.x;
        gl_Position=projectionMatrix*modelViewMatrix*point;
      }
    `,fragmentShader:rack,
  }),bays.length);
  const pose=new Matrix4();
  bays.forEach((bay,i)=>sheet.setMatrixAt(i,pose.makeTranslation(bay*.8+.4,1.11,.091)));
  sheet.layers.set(1);
  sheet.renderOrder=3;
  root.add(sheet);
  let previous;
  return (state,job)=>{
    const sites=state.plant?.sites;
    const key=[job.bay,job.type,job.alternate,uniforms.focus.value.w,Math.round(state.pressure*20),
      sites?.map(site=>site.done?2:site.step)].join('/');
    if(previous===key)return;
    previous=key;
    bays.forEach((bay,i)=>{
      const index=sites?state.jobs.findIndex(([,n])=>n===bay):-1;
      const local=index>=0&&index!==state.index?
        {...state,index,step:sites[index].step,phase:sites[index].done?'clear':state.phase}:state;
      const [a,b,c,d]=readings(local,bay);
      samples.setXYZW(i,a*.01,b*.01,c*.01,d*.01);
    });
    samples.needsUpdate=true;
  };
}

// A small projected sample plate, above the valve and selector, below
// the air intake. Values are taken from the instrument, not the HUD %.
function instrument(root,uniforms) {
  if(typeof document==='undefined')return;
  const map=painted(560,192,()=>{});
  const plate=new Mesh(new PlaneGeometry(.578,.198),new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{gain:uniforms.gain,dial:{value:map}},
    vertexShader:`
      varying vec2 at;
      void main() {
        at=uv;
        vec3 delta=cameraPosition-modelMatrix[3].xyz;
        vec3 eye=normalize(delta);
        float size=clamp(length(delta)*.277,1.,1.34);
        vec3 rail=normalize(vec3(1.,0.,clamp(-eye.x*.83,-.71,.71)));
        vec3 site=modelMatrix[3].xyz+size*(rail*position.x+vec3(0.,position.y,-.35*position.y*eye.y));
        site.z+=.23*abs(rail.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
      }
    `,
    fragmentShader:`
      varying vec2 at;
      uniform sampler2D dial;
      uniform float gain;
      void main() {
        vec4 ink=texture2D(dial,at);
        gl_FragColor=vec4(ink.rgb*1.28,ink.a*gain);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  plate.renderOrder=5;
  plate.layers.set(1);
  root.add(plate);
  const c=map.image.getContext('2d');
  let previous;
  return (job,phase,grip,trip,occupied=false)=>{
    const {type,sample}=job;
    const key=job.rack+'/'+sample.caption+'/'+phase+'/'+trip+'/'+occupied;
    if(key===previous)return;
    previous=key;
    const stable=phase===2;
    const closed=type==='coolant'&&(phase!==0||trip);
    const value=closed?'0 bar':sample.reading;
    const link=type==='power'&&phase===1;
    const caption=stable?{coolant:'Loop',thermal:'Air',power:'Link',fire:'Zone'}[type]:closed?'Loop':sample.channel;
    const deflection=closed?0:sample.deflection;
    const tint=stable?'#7bffd4':link?'#78ceff':type==='thermal'?'#ff9f4c':type==='coolant'?'#32ffdc':type==='fire'?'#ff744f':'#ffcc35';
    const status=stable?'#79ffbd':phase?'#ffb92d':'#ff4928';
    const y={coolant:1.206,thermal:.886,power:1.775,fire:1.5};
    plate.position.set(type==='fire'?grip.x-.214:job.bay*.8+.37,occupied?1.89:y[type],type==='fire'?.448:.351);
    c.clearRect(0,0,560,192);
    c.fillStyle='#071822fa';
    c.beginPath();
    c.moveTo(0,0);c.lineTo(534,0);c.lineTo(560,26);c.lineTo(560,192);c.lineTo(0,192);c.closePath();c.fill();
    c.fillStyle=status;c.fillRect(0,0,10,192);
    c.fillStyle=tint;c.fillRect(193,78,343,3);
    c.fillStyle='#eafdff';
    c.font='bold 45px ui-monospace, monospace';
    c.fillText(job.rack,193,59);
    c.textAlign='right';c.fillStyle=tint;
    c.fillText(link?sample.reference:caption.toUpperCase(),531,59,227);
    c.textAlign='left';
    c.fillStyle='#f4fffb';
    c.font='bold 78px ui-monospace, monospace';
    c.fillText(stable?(type==='fire'?'CLEAR':'ONLINE'):value,191,160,344);
    c.save();
    c.translate(101,98);
    if(stable) {
      c.strokeStyle=tint;c.lineWidth=13;
      c.beginPath();c.arc(0,0,61,0,Math.PI*2);c.stroke();
      c.beginPath();c.moveTo(-35,1);c.lineTo(-9,26);c.lineTo(36,-26);c.stroke();
      c.restore();map.needsUpdate=true;return;
    }
    c.strokeStyle='#2a5264';c.lineWidth=10;
    c.beginPath();c.arc(0,0,58,2.48,7);c.stroke();
    for(let i=0;i<=24;i++) {
      const a=2.48+i*4.52/24;
      c.save();c.rotate(a);
      c.fillStyle=i<=24*deflection?tint:'#688699';
      c.fillRect(64,-2,i%4?6:13,i%4?3:6);
      c.restore();
    }
    c.strokeStyle=tint;c.beginPath();c.arc(0,0,58,2.48,2.48+4.52*deflection);c.stroke();
    c.rotate(2.48+4.52*deflection);
    c.fillStyle='#ffffff';c.beginPath();c.moveTo(58,0);c.lineTo(-11,9);c.lineTo(-11,-9);c.fill();
    c.restore();
    map.needsUpdate=true;
  };
}

export function createTracer(scene) {
  const root=new Group();
  root.visible=false;
  scene.add(root);
  const grip=new Vector3(),focus=new Vector4(),flow=new Vector4(),supply=new Vector4();
  const uniforms={
    gain:{value:0},clock:{value:0},focus:{value:focus},flow:{value:flow},grip:{value:grip},supply:{value:supply},
  };
  const taps=serviceRuns(root,uniforms);
  const panels=cabinets(root,uniforms);
  const meter=instrument(root,uniforms);
  return (state,job,time,dt)=>{
    const ticket=state.aisle?.tickets[job.type];
    const hidden=state.sweep||state.phase==='hunt'||state.phase==='listen'||state.grid||state.storm||state.aisle&&!ticket;
    const scanning=Boolean(state.scan&&state.station==null&&!hidden);
    if(!state.replaying) {
      if(state.traceOn!==scanning) {
        state.traceOn=scanning;
        state.traceOrigin=time;
      }
      state.traceGain=!scanning?0:state.reduced?1:1-(1-(state.traceGain??0))*Math.exp(-dt*10);
    }
    const gain=scanning?state.traceGain??1:0;
    root.visible=gain>.01;
    if(!root.visible)return 0;
    uniforms.gain.value=gain;
    uniforms.clock.value=state.reduced||state.replaying||state.frozen?0:time;
    const {plant}=state;
    const phase=state.phase==='clear'||state.phase==='done'||plant?.sites[state.index].done||ticket?.done?2:state.step;
    const {type}=job;
    controlPoint(grip,state,job);
    const circuit=type==='fire'?4:type==='power'?(phase?3:0):type==='thermal'?2:1;
    focus.set(job.bay*.8+.4,type==='fire'?.703:grip.y,circuit,phase);
    const load=plant?supplyLevel(plant):1;
    supply.set(load,1,1,load);
    if(plant) {
      const fan=plant.sites[1];
      supply.y=loopFlow(plant);
      supply.z=fan.done?1:fan.step?.43:.12;
    } else if(type==='coolant'&&phase<2)supply.y=phase?.68:.4-.21*state.pressure;
    flow.copy(supply);
    if(type==='coolant')flow.y=phase===2?pumpSpeed(plant):phase?0:
      Math.sqrt(job.sample.target/2.8)*(plant?pumpSpeed(plant):1+.17*state.pressure);
    if(type==='thermal')flow.z=phase===2?1:phase?0:.12;
    if(type==='power') {
      flow.x=phase?load:0;
      flow.w=phase===2?load:0;
    }
    if(type==='fire'&&phase)flow.x=0;
    if(plant?.trip){supply.setScalar(0);flow.setScalar(0)}
    taps(job,grip);
    panels(state,job);
    if(ticket&&type==='coolant'&&phase===0) {
      const bar=job.sample.target*(1-ticket.progress)**2;
      const reading=bar.toFixed(1)+' bar';
      flow.y=Math.sqrt(bar/2.8);
      meter?.({...job,sample:{...job.sample,reading,caption:reading,deflection:bar/6}},phase,grip,null,ticket.owner==='partner');
    }else meter?.(job,phase,grip,plant?.trip,ticket?.owner==='partner');
    return gain;
  };
}
