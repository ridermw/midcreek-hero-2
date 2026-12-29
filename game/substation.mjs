import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial,
  Vector3,
} from 'three';
import { fabricate, stencil } from './fabrication.mjs';

const rails=[0xffa949,0x6ce9cb,0x7ebdff];
const up=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.PI/2);
const black=0x16272d,grey=0x61727a;

function trench(group) {
  const f=fabricate(group);
  const steel=f.metal;
  f.box(0,-.584,1.81,11.91,.075,1.67,0x42505b);
  for(const z of [1.037,2.573]) {
    f.box(0,-.306,z,12.12,.612,.081,black);
    f.box(0,.03,z,12.1,.048,.051,0x768990,steel);
  }
  for(const x of [-5.9,5.9])f.box(x,-.322,1.8,.065,.647,1.6,black);
  for(let j=-7;j<=7;j++) {
    const x=j*.8;
    f.box(x,-.452,1.81,.071,.074,1.54,grey,steel);
    for(const z of [1.142,2.468]) {
      f.box(x,-.221,z,.07,.463,.069,grey);
      f.box(x,-.022,z,.134,.044,.112,0x9bafba);
    }
    if((j+1)%3===0) f.box(x,-.132,1.8,.04,.041,1.52,grey,steel);
  }
  for(let i=0;i<3;i++){
    const z=1.346+.45*i;
    const tint=[0xb46d21,0x168d86,0x235e9c][i];
    for(const dz of [-.133,0,.133]){
      f.pipe([-5.895,-.329,z+dz],[5.895,-.329,z+dz],.058,dz===0?tint:black,f.enamel);
    }
    for(let j=-3;j<=3;j++){
      const x=j*1.6;
      f.box(x,-.325,z,.082,.172,.416,grey,steel);
      f.box(x,-.227,z,.036,.019,.354,0x364750);
    }
    for(const end of [-1,1]){
      const x=5.47*end;
      f.body(x,-.269,z,.682,.356,.396,0x40515a);
      f.box(x,-.081,z,.609,.028,.328,0x13252b);
      f.panel(x,-.06,z,.371,.224,new MeshStandardMaterial({
        map:stencil('ABC'[i],'#142433',['#ffb356','#65edd9','#86c9ff'][i],128,112),
      }),up);
      for(const dir of [-1,1]) f.box(x+.23*dir,-.061,z,.029,.008,.235,tint);
    }
  }
  f.finish();
}

function pulses(group) {
  const timing={value:0},voltage={value:0},chosen={value:new Vector3()},echoes={value:new Vector3()};
  const flow=new Mesh(new PlaneGeometry(10.8,1.35),new ShaderMaterial({
    transparent:true,depthWrite:false,blending:AdditiveBlending,
    uniforms:{clock:timing,volts:voltage,paths:chosen,echoes},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      uniform float clock, volts;
      uniform vec3 paths,echoes;
      void main() {
        float conduit=(1.-coord.y)*3.;
        float i=clamp(floor(conduit),0.,2.);
        float line=abs(fract(conduit)-.5);
        float x=coord.x;
        float activeLine=i<.5?paths.x:i<1.5?paths.y:paths.z;
        vec3 hue=i<.5?vec3(1.,.38,.057):i<1.5?vec3(.081,.89,.64):vec3(.094,.48,1.);
        float signal=fract(clock*.43);
        float head=signal*2.;
        float echo=2.-head;
        float forward=exp(-36.*abs(head-x));
        float returns=i<.5?echoes.x:i<1.5?echoes.y:echoes.z;
        float reflected=step(.5,returns)*exp(-36.*abs(echo-x));
        float duplicate=step(1.5,returns)*exp(-36.*abs(echo-x+.123));
        float probe=.21+min(1.,forward+reflected+duplicate);
        float live=.42+.92*pow(fract(x*6.-clock*1.58),6.);
        float beam=mix(probe,live,volts);
        float core=exp(-line*line*105.);
        float halo=exp(-line*line*13.);
        gl_FragColor=vec4(hue*beam*activeLine*(core*2.6+halo*.49),1.);
        #include <colorspace_fragment>
      }`,
  }));
  flow.position.set(0,-.182,1.795);
  flow.rotation.x=-Math.PI/2;
  group.add(flow);
  return (g,t,storm)=>{
    timing.value=t;
    if(storm) {
      voltage.value=.54+.46*storm.power;
      echoes.value.setScalar(1);
      chosen.value.fromArray(storm.live);
    } else {
      voltage.value=g.voltage/480;
      echoes.value.fromArray(g.echoes);
      chosen.value.set(...g.isolated.map(isolated=>isolated?.035:1));
    }
  };
}

function bridge(group) {
  const f=fabricate(group);
  f.box(-5.78,.073,1.875,.612,.14,1.788,black);
  f.box(-5.78,.146,1.875,.612,.016,1.79,grey);
  for(let i=0;i<12;i++) f.box(-5.78,.166,1.102+i*.14,.54,.02,.029,black);
  for(const z of [1.006,2.754]) {
    f.box(-5.78,.173,z,.631,.033,.069,0xd69b30);
  }
  f.finish();
}

function consoleDesk(group) {
  const f=fabricate(group);
  const x=-5.94, z=.29;
  f.body(x,.046,z,.72,.091,.532,0x283840);
  f.box(x,.542,z,.344,1.043,.242,0x859699);
  f.body(x,1.19,z,.853,.606,.349,0x566770);
  f.body(x,1.18,z+.184,.81,.542,.059,black);
  f.box(x,1.421,z+.223,.724,.026,.023,0xcfcab0);
  const plate=stencil('ISLAND   /   MANUAL','#10202b','#efeac7',896,160);
  const watch=stencil('COAST    COOL    SHED','#10202b','#d0fff3',896,160);
  const legend=new MeshStandardMaterial({map:plate,emissive:0x454644,emissiveMap:plate});
  f.panel(x,1.329,z+.218,.681,.104,legend);
  for(let i=-1;i<=1;i++){
    f.box(x+i*.218,1.153,z+.227,.173,.174,.044,grey);
    f.box(x+i*.218,1.153,z+.25,.112,.132,.016,black);
    f.box(x+i*.218,1.153,z+.258,.054,.113,.016,0x687985);
  }
  for(const s of [-1,1]) {
    f.pipe([x+s*.372,.978,z+.23],[x+s*.372,1.339,z+.23],.012,0x90a2a6);
    f.cable([[x+s*.19,.925,z],[x+s*.16,.715,z+.055],[x+s*.143,.32,z],[x+s*.131,.01,z]],.021,black);
  }
  f.finish();
  const levers=[];
  for(let i=0;i<3;i++) {
    const lever=new Mesh(new BoxGeometry(.132,.045,.067),new MeshStandardMaterial({color:rails[i]}));
    const led=new Mesh(new BoxGeometry(.117,.027,.018),new MeshBasicMaterial());
    led.position.set(x+(i-1)*.218,1.012,z+.224);
    lever.position.set(led.position.x,1.152,z+.278);
    group.add(lever,led);
    levers.push({lever,led});
  }
  return (g,press,storm) => {
    legend.map=legend.emissiveMap=storm?watch:plate;
    levers.forEach(({lever,led},i)=>{
      const connected=storm ? storm.phase==='outage'&&g.focus===i : g.spin==null?!g.isolated[i]:g.ties[i];
      lever.position.y=1.15+(connected?.044:-.044);
      lever.position.z=.568-(g.focus===i?.034*press:0);
      led.material.color.setHex(storm?storm.live[i]?rails[i]:0x332222:
        g.phase==='locked'||g.phase==='tripped'?0xf45633:connected?0x67ffd5:0x472d29);
    });
  };
}

// This is a section through the service plenum, not a literal floor opening.
// A luminous glass edge cuts across the insulation as the generator starts.
export function createSubstation(scene) {
  const root=new Group();
  scene.add(root);
  root.visible=false;
  const cables=new Group();
  root.add(cables);
  trench(cables);
  bridge(root);
  const desk=consoleDesk(root);
  const lines=pulses(cables);
  const slab=new Mesh(new PlaneGeometry(11.82,1.46),new MeshStandardMaterial({
    color:0x86cdd9,metalness:.25,roughness:.13,transparent:true,opacity:.093,depthWrite:false,
  }));
  slab.rotation.x=-Math.PI/2;
  slab.position.set(0,.025,1.81);
  root.add(slab);
  const indicator=new InstancedMesh(new CylinderGeometry(.045,.048,.028,12),
    new MeshBasicMaterial({toneMapped:false}),36);
  const matrix=new Matrix4(), color=new Color();
  for(let i=0;i<36;i++){
    indicator.setMatrixAt(i,matrix.makeTranslation(-5.41+i%18*.636,.071,i<18?1.024:2.596));
    indicator.setColorAt(i,color.setHex(0xa4cef7));
  }
  root.add(indicator);
  return (state,time,dt)=>{
    const {storm,reduced}=state;
    const grid=state.grid;
    root.visible=Boolean(grid||storm);
    if(!root.visible)return;
    const control=grid||state;
    if(storm) {
      const pulse=reduced||control.actionAt==null?0:Math.max(0,Math.min(1,(time-control.actionAt)/.57));
      const t=storm.time,loss=storm.phase==='outage',trip=storm.phase==='lost';
      const level=.18+.82*storm.power;
      desk(control,Math.sin(pulse*Math.PI)**2,storm);
      lines(null,reduced?0:t,storm);
      for(let i=0;i<36;i++) {
        const column=i%18,index=Math.floor(column/6);
        const bright=storm.live[index]&&(i<18||!loss);
        const peak=reduced||!bright?0:Math.pow(.5+.5*Math.cos(t*5.27-column*.87),6);
        color.setHex(trip?0xff492b:loss?storm.flywheel>0?0xffaf34:0x7bbfff:0x62ffe1);
        indicator.setColorAt(i,color.multiplyScalar(bright?1.16+peak*2.6:.086));
      }
      indicator.instanceColor.needsUpdate=true;
      slab.material.opacity=.073+.047*level;
      return {pulse,energy:level,storm};
    }
    if(!state.replaying) {
      const previous=state.litBanks??0;
      if (grid.banks>previous) {
        const edges=state.bankArrivals?.slice()??[-100,-100,-100];
        for(let i=previous;i<grid.banks;i++)edges[i]=time+.32*(i-previous);
        state.bankArrivals=Object.freeze(edges);
      }
      state.litBanks=grid.banks;
      const level=state.busLight??0;
      state.busLight=level+(grid.power-level)*(reduced?1:1-Math.exp(-dt*5));
    }
    const arrivals=state.bankArrivals??[-100,-100,-100];
    const energy=state.busLight??grid.power;
    lines(grid,time);
    const pulse=reduced||grid.actionAt==null?0:Math.min(1,Math.max(0,(time-grid.actionAt)/.57));
    const pressing=Math.sin(pulse*Math.PI)**2;
    desk(grid,pressing);
    for(let i=0;i<36;i++) {
      const bay=i%18;
      const index=Math.floor(bay/6);
      const wave=reduced?0:Math.exp(-Math.abs(time-arrivals[index]-(bay%6)*.08)*9);
      const trip=grid.phase==='tripped'||grid.phase==='locked';
      const online=index<grid.banks;
      color.setHex(trip?0xff492b:online?0x74fddf:rails[index]);
      indicator.setColorAt(i,color.multiplyScalar((trip?1.6:online?1.16:.21)+wave*4.5));
    }
    indicator.instanceColor.needsUpdate=true;
    slab.material.opacity=.082+.036*energy;
    return {arrivals,energy,pressing,pulse};
  };
}
