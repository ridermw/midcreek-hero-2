import {
  CatmullRomCurve3, Color, Group, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, TubeGeometry, Vector3,
} from 'three';
import { boxes, racks, sites } from './aisle-layout.mjs';
import { seeded } from './random.mjs';
import { returnPanels } from './returns.mjs';
import { districtKit, face, finishes, gold, half, milk, rubber, slate, steel } from './district-kit.mjs';
import { buildHall } from './district-plant.mjs';
import { buildStorage } from './district-storage.mjs';

// Original procedural plant based on artwork/cel-shift/{env,rack}. The
// return doors, finish field and tray pitch are shared with Cel Shift's B row.
const plateNames={disk:'HDD',cable:'LINK',fan:'AIR',supply:'PSU',tray:'TRAY',catch:'MOD'};
const fixtures=new Map(Object.values(sites).map(site=>[site.id,site]));
const number=i=>String(i).padStart(2,'0');
const front=side=>side===1?0:Math.PI;
const up=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-half);

// A short, dressed jumper between a socket and the vertical loom. Reuse
// one bend rather than tessellating several hundred individual cables.
function harness(parent,compact) {
  const jumper=new TubeGeometry(new CatmullRomCurve3([
    [0,0,0],[0,-.004,.026],[.023,-.041,.053],[.096,-.103,.056],
    [.171,-.115,.043],[.193,-.094,.031],[.193,-.077,0],
  ].map(p=>new Vector3(...p))),compact?8:12,.006,5);
  const wires=[],lamps=[];
  const phase={value:0};
  const light=new MeshBasicMaterial();
  light.onBeforeCompile=shader=>{
    shader.uniforms.activity=phase;
    shader.vertexShader='uniform float activity;\n'+shader.vertexShader.replace('#include <color_vertex>',`
      #include <color_vertex>
      float id=float(gl_InstanceID);
      float clock=fract(id*.618+activity*(.53+fract(id*.382)*2.9));
      vColor*=.26+1.63*smoothstep(.06,.21,clock);
    `);
  };
  function mount(geometry,material,items) {
    const mesh=new InstancedMesh(geometry,material,items.length);
    const matrix=new Matrix4(),colour=new Color(),scale=new Vector3();
    items.forEach(([x,y,z,side,tint,w,h],i)=>{
      matrix.makeRotationY(front(side)).scale(scale.set(w,h,1)).setPosition(x,y,z);
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,colour.setHex(tint));
    });
    parent.add(mesh);
  }
  return {
    wire(x,y,z,s,tint) {wires.push([x,y,z,s,tint,1,1]);},
    lamp(x,y,z,s,tint) {lamps.push([x,y,z,s,tint,.011,.006]);},
    finish() {
      mount(jumper,new MeshStandardMaterial({roughness:.43}),wires);
      mount(new PlaneGeometry(),light,lamps);
    },
    tick(t) {phase.value=t;},
  };
}

function drawers(f,rack,loom,random,site) {
  const {x,z,style}=rack;
  const cold=style==='dense',empty=style==='quiet';
  const blankStart=4+Math.floor(random()*12);
  for(let slot=0;slot<21;slot++) {
    const y=2.04345-(slot+.5)*.0889;
    const shutter=slot>=blankStart&&slot<blankStart+(cold?1:3);
    const type=empty?slot%4?7:6:shutter?6:slot<2&&cold?4:
      Math.floor(random()*(cold?4:6));
    const depth=z-.015+random()*.003;
    f.print(type,x,y,depth,.598,.086,0,undefined,undefined,.78+.38*random());
    if(site&&y>.56&&y<1.67)continue;
    if(slot%3===0)f.box(x,y+.043,depth,.60,.004,.015,slate);
    if(type<6&&random()>.16) {
      loom.lamp(x-.282,y-.019,depth+.001,1,random()<.24?0x62acff:0x74f4d1);
    }
  }
}

function cabinet(f,trim,panels,loom,rack,b,random) {
  const {x,z,style,id}=rack;
  const old=style==='old',quiet=style==='quiet',legacy=style==='original';
  const {shell,frame,trim:key}=finishes[style];
  const service=fixtures.get(id);
  if(!legacy) {
    const mid=(z+b.z0)/2,depth=z-b.z0;
    f.box(x,.054,mid,.748,.108,depth-.105,rubber);
    f.box(x,1.139,mid,.789,2.088,depth-.094,shell);
    f.box(x,2.19,mid,.778,.034,depth-.026,frame);
    f.box(x,2.211,mid,.571,.014,.57,rubber);
    panels.face('vent',x,2.219,mid,.535,.529,up);
    f.box(x,2.212,z-.146,.643,.019,.058,key);
    for(const s of [-1,1])f.box(x+s*.302,2.217,mid,.028,.023,.618,frame);
  }
  for(const s of [-1,1]) {
    // The original B row owns its front, shell, label and live indicators.
    if(legacy&&s===1)continue;
    const lip=s===1?z:b.z0+.019;
    const p=face(f,x,lip,front(s)),small=face(trim,x,lip,front(s));
    const atSite=service?.side===s;
    const door=quiet&&random()<.73;
    const card=s===-1||old&&!atSite&&random()<.42;
    p.box(0,1.107,-.032,.683,1.921,.019,rubber);
    p.box(0,2.119,-.026,.782,.151,.078,shell);
    p.box(0,.138,-.031,.783,.08,.091,shell);
    p.box(0,.108,.014,.641,.026,.013,key);
    for(const k of [-1,1]) {
      p.box(k*.357,1.109,-.025,.074,1.871,.085,shell);
      p.box(k*.315,1.109,-.007,.017,1.873,.026,frame);
      p.box(k*.299,1.109,-.012,.013,1.861,.015,rubber);
      for(const y of [.219,.578,1.124,1.652,2.001])p.print('bolt',k*.316,y,.008,.015,.015);
    }
    const name=atSite&&plateNames[service.key]|| (s===1?'SOUTH':'NORTH');
    p.print(id,-.091,2.119,.015,.361,.124);
    p.print(name,.189,2.119,.015,.198,.103,'#eceee6','#152430');
    p.box(.189,2.075,.016,.142,.009,.004,key);
    if(door) {
      const edge=random()<.43?1:-1;
      p.box(0,1.105,-.006,.608,1.842,.038,shell);
      p.box(edge*.193,1.394,.015,.16,1.186,.009,0xbacbd3);
      for(let i=0;i<2;i++)p.box(edge*.191,.91+i*.96,.022,.191,.043,.008,0x32759d);
      p.print('seal',-edge*.184,1.922,.016,.145,.046);
      if(random()<.5)panels.face('log',x-s*edge*.153,1.41+random()*.15,lip+s*.017,.17,.217,front(s));
    } else if(quiet||!card) {
      if(s===1)drawers(f,rack,loom,random,atSite);
      else {
        for(let i=0;i<7;i++)p.box(0,.31+i*.266,-.003,.562,.236,.022,slate);
        for(const u of [-.263,.263])p.box(u,1.113,.003,.023,1.853,.018,frame);
      }
    } else {
      const type=old?(random()<.58?2:0):Math.floor(random()*4);
      panels.face(type,x,1.108,lip-s*.014,.613,1.859,front(s));
      for(let i=1;i<6;i++) {
        const y=.278+.2772*i;
        if(!atSite||y<.6||y>1.69)p.box(0,y,-.012,.6,.012,.023,frame);
      }
      if(type===2) {
        p.box(0,.306,.003,.576,.067,.031,frame);
        if(random()<.42)panels.face('log',x+.19*s,.46,lip+.021*s,.16,.2,front(s));
      } else if(!atSite) {
        const y=.65+.277*Math.floor(random()*5);
        p.box(.263,1.109,-.002,.057,1.787,.025,slate);
        for(const j of [-1,0,1]) {
          const u=.07+j*.016,colour=j>0?0xeeb44f:j<0?0x60bade:0x278888;
          p.box(u+.193,1.107,.011,.012,1.757,.012,colour);
          loom.wire(x+s*u,y+j*.005,lip+.003*s,s,colour);
        }
        p.box(.07,y,-.001,.076,.038,.026,steel);
        for(const v of [.382,y-.081,1.907])p.box(.263,v,.016,.069,.029,.016,rubber);
        if(type===0) {
          const cover=y>1?.568:1.676;
          p.box(-.013,cover,.004,.464,.271,.022,slate);
          p.print(5,-.04,cover,.017,.378,.223);
          p.print('seal',.175,cover,.017,.061,.026);
        }
      }
    }
    p.box(.358,1.013,.019,.041,.218,.012,rubber);
    p.box(.358,1.021,.029,.024,.143,.019,frame);
    small.box(.358,.937,.029,.026,.019,.016,key);
    for(const y of [.326,1.273,1.932]) {
      small.box(-.355,y,.019,.035,.081,.011,steel);
      for(const k of [-1,1])p.print('bolt',-.355,y+k*.025,.026,.014,.014);
    }
  }
}

function riser(f,b,x,z) {
  f.box(x,.059,z-.571,.74,.118,1.082,rubber);
  f.box(x,1.166,z-.573,.784,2.123,1.12,slate);
  f.box(x,.039,z+.078,.807,.076,.093,rubber);
  f.box(x,.049,z+.078,.797,.052,.102,gold);
  for(const s of [-1,1]) {
    const p=face(f,x,s===1?z:b.z0+.02,front(s));
    for(const k of [-1,1]) {
      p.box(.186*k,1.109,-.02,.365,1.923,.062,milk);
      p.box(.061*k,.948,.019,.036,.19,.018,rubber);
      for(let i=0;i<8;i++)p.box(.186*k,.315+.026*i,.012,.289,.013,.009,slate);
    }
    p.print('B10   /   RISER',0,2.136,.013,.566,.126);
    p.print('BUS',-.176,1.656,.016,.193,.069,'#ffc356','#2b2419');
  }
}

function bank(f,trim,top,b,panels,loom) {
  const run=racks.filter(r=>r.row===b.row&&r.x>b.x0&&r.x<b.x1);
  const {shell,frame,trim:key}=finishes[b.style];
  const random=seeded(317*b.row.charCodeAt(0)+b.first);
  const z=run[0].z,mid=(b.z0+z)/2;
  const width=b.x1-b.x0,center=(b.x1+b.x0)/2;
  for(const [i,r] of run.entries()) {
    if(i&&r.x-run[i-1].x>1)riser(f,b,(run[i-1].x+r.x)/2,z);
    cabinet(f,trim,panels,loom,r,b,random);
  }
  if(b.style!=='original') {
    for(const side of [-1,1]) {
      const edge=side===1?z+.026:b.z0+.054;
      f.box(center,.039,edge,width,.072,.091,rubber);
      f.box(center,.05,edge+.043*side,width-.018,.037,.01,key);
    }
  }
  const lo=number(b.first),hi=number(b.last);
  const forward=`${b.row}   ${lo} → ${hi}`,back=`${b.row}   ${hi} ← ${lo}`;
  for(const s of [-1,1]) {
    const edge=s<0?b.x0:b.x1;
    const side=face(f,edge,mid,s*half);
    side.box(0,1.126,-.012,1.12,2.092,.036,shell);
    side.box(0,1.67,.015,1.054,.374,.025,rubber);
    side.print(`${b.row}   ${lo} – ${hi}`,0,1.689,.03,.986,.283);
    side.print(s<0?'← NORTH    SOUTH →':'← SOUTH    NORTH →',0,1.366,.011,.904,.121,'#dfe5df','#16313f');
    side.print('seal',s*.319,.897,.011,.207,.062);
    side.box(0,1.489,.029,1.036,.028,.012,key);
    for(const u of [-.503,.503])side.box(u,1.07,.009,.023,1.863,.019,frame);
    panels.face('vent',edge+s*.012,.509,mid,.805,.452,s*half);
    const x=edge-s*.68;
    for(const k of [-1,1]) {
      const edge=mid+k*.625;
      top.box(x,2.432,edge,1.286,.306,.058,rubber);
      for(const j of [-1,1]) {
        top.box(x+.47*j,2.256,edge-k*.052,.043,.182,.143,frame);
        top.box(x+.608*j,2.432,edge,.043,.293,.066,key);
      }
      top.print(k>0?forward:back,x,2.432,edge+k*.032,1.138,.275,front(k));
    }
  }
}

function alarmPost(f,b) {
  const x=(b.x0+b.x1)/2,z=(b.z0+b.z1)/2,w=b.x1-b.x0;
  f.box(x,.052,z,w,.104,b.z1-b.z0,rubber);
  // Leave the cutout at shoulder height open for incidents.remote.
  f.box(x,.487,z-.017,w-.02,.787,.354,0xb43d2d);
  f.box(x,1.207,b.z0+.041,w-.013,.671,.08,0x852b20);
  f.box(x,b.h-.077,z-.04,w-.007,.154,.298,0x972e20);
  f.print(sites.fire.id,x,1.542,z+.112,.29,.102,0,'#16725b','#f4fff6');
  f.box(x,1.454,z-.016,.25,.025,.143,0xffe1ae,f.light);
  f.box(x,.885,z,w,.044,.398,slate);
  f.print('REMOTE',x,.712,b.z1-.036,.24,.058);
  for(let k=0;k<9;k++)f.box(x,.237+.026*k,b.z1-.036,.213,.012,.015,rubber);
  for(const i of [-1,1]) {
    f.box(x+i*.16,.484,b.z1-.028,.034,.758,.045,steel);
    for(const y of [.162,.782])f.box(x+i*.16,y,b.z1-.002,.013,.013,.011,rubber);
    for(let k=0;k<5;k++)f.box(x+i*.179,.269+k*.04,z,.008,.019,.211,rubber);
  }
}

export function createDistricts(parent,worn,compact) {
  const root=new Group(),upper=new Group();
  root.name='Long Aisle';
  upper.name='Overhead';
  root.add(upper);
  parent.add(root);
  const kit=districtKit(worn),panels=returnPanels(worn),loom=harness(root,compact);
  const top=kit(upper,'Run markers');
  const details=[];
  for(const b of boxes) {
    if(b.kind==='riser') {
      const post=kit(root,sites.fire.id,true);
      alarmPost(post,b);
      post.finish();
    }
    if(b.kind!=='bank')continue;
    const name=`${b.row}${number(b.first)} – ${b.row}${number(b.last)}`;
    const body=kit(root,name,true),trim=kit(root,name+' hardware');
    bank(body,trim,top,b,panels,loom);
    body.finish();
    trim.finish();
    panels.mount(body.group);
    details.push({box:b,group:trim.group});
  }
  top.finish();
  loom.finish();
  buildHall(root,upper,kit,panels,compact);
  buildStorage(root,upper,kit,panels);
  return function update(camera,time,state) {
    upper.visible=!state.hero?.command;
    loom.tick(state.reduced?0:time);
    const {x,z}=camera.position;
    for(const {box:b,group} of details) {
      const dx=Math.max(0,b.x0-x,x-b.x1),dz=Math.max(0,b.z0-z,z-b.z1);
      group.visible=dx*dx+dz*dz<(compact?100:225);
    }
  };
}
