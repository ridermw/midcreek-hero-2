import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { bounds, boxes, lightRows, placeAt, racks } from './aisle-layout.mjs';
import { painted, seeded } from './fabrication.mjs';
import { fittingHeight } from './lighting-layout.mjs';
import { face, finishes, gold, half, milk, rubber, slate, steel } from './district-kit.mjs';

const {x0,x1,z0,z1}=bounds;
const banks=boxes.filter(b=>b.kind==='bank').map(b=>({...b,z:racks.find(r=>r.row===b.row).z}));
const feeds=[...new Set(banks.map(b=>b.z))];
const bridge=9.55,deck=5.49,basket=3.55;
const down=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),half);
const teal=0x2d9da0,red=0xa84228;

// A little penumbra beyond the shadow of the plinth. B already has
// its contact term in raisedFloor; no actor or trolley is baked here.
function contact(parent) {
  const pos=[],color=[],indices=[];
  for(const b of boxes) {
    if(b.style==='original')continue;
    const z=b.kind==='bank'?b.z1-.035:b.z1;
    const n=pos.length/3;
    for(const [r,alpha] of [[-.065,.65],[.006,.46],[.077,.19],[.27,0]]) {
      const i=pos.length/3;
      pos.push(b.x0-r,.001,b.z0-r,b.x0-r,.001,z+r,b.x1+r,.001,z+r,b.x1+r,.001,b.z0-r);
      for(let k=0;k<4;k++) {
        color.push(.006,.014,.019,alpha);
        if(i===n)continue;
        const a=i+k,d=i+(k+1)%4;
        indices.push(a-4,a,d,d,d-4,a-4);
      }
    }
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('color',new Float32BufferAttribute(color,4));
  g.setIndex(indices);
  const material=new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  parent.add(new Mesh(g,material));
}

function doors(f,x,z,angle,name) {
  const p=face(f,x,z,angle);
  p.box(0,1.272,.012,2.22,2.544,.043,rubber);
  for(const s of [-1,1]) {
    const u=s*.518;
    p.box(u,1.241,.04,1.023,2.471,.041,0x385766);
    p.box(u,1.679,.065,.444,.892,.031,rubber);
    p.box(u,1.679,.082,.373,.82,.012,0x839eac);
    for(let i=0;i<6;i++)p.box(u,1.434+i*.077,.091,.37,.018,.01,slate);
    p.box(u,.203,.066,.943,.305,.012,steel,f.metal);
    for(const v of [-.372,.372])p.box(u+v,.94,.082,.092,.123,.056,rubber);
    p.box(u,.94,.116,.825,.064,.038,steel,f.metal);
    for(const y of [.26,1.3,2.18])p.box(u+s*.482,y,.073,.065,.132,.044,rubber);
  }
  p.box(0,2.784,.026,1.846,.414,.096,slate);
  p.print(name,0,2.784,.081,1.763,.359);
  p.box(0,2.561,.041,1.44,.024,.031,0xffedce,f.light);
}

function wallCabinet(f,panels,x,z,angle) {
  const p=face(f,x,z,angle);
  const cold=x>0,trim=cold?teal:gold;
  p.box(0,1.295,.013,1.556,2.573,.079,rubber);
  p.box(0,2.966,.039,.479,.813,.088,slate);
  for(const k of [-1,1]) {
    p.box(k*.161,2.966,.083,.066,.795,.03,trim);
    p.box(k*.366,1.278,.042,.71,2.296,.038,cold?0xa2b5bf:0xc1bfae);
    p.box(k*.074,1.076,.066,.056,.252,.018,slate);
    p.box(k*.074,1.084,.081,.024,.148,.021,steel);
    for(const y of [.377,1.495,2.092])p.box(k*.711,y,.063,.058,.132,.024,steel);
    panels.face('vent',x+.064*Math.sin(angle),cold?.523:1.882,z-k*.366*Math.sin(angle),
      .593,cold?.565:.854,angle);
  }
  for(const y of [2.597,3.274])p.box(0,y,.092,.529,.054,.042,steel);
  p.box(0,2.473,.056,1.524,.058,.027,trim);
  p.print('seal',-.529,1.282,.064,.224,.069);
  p.print('MIDCREEK',.358,cold?1.923:.814,.064,.513,.098);
  p.box(.392,1.262,.062,.35,.128,.019,rubber);
  for(let i=0;i<4;i++)p.box(.292+i*.066,1.262,.076,.032,.063,.009,i===1?0x70ddbe:slate,f.light);
}

function walls(f,panels) {
  // Frosted clerestory on the west side; the opposite wall returns air.
  const panes=painted(256,128,(c,w,h)=>{
    const sky=c.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,'#97b8d4');
    sky.addColorStop(.68,'#fef1db');
    sky.addColorStop(1,'#ffd497');
    c.fillStyle=sky;
    c.fillRect(0,0,w,h);
    const rand=seeded(1481);
    for(let i=0;i<400;i++) {
      c.fillStyle=i%2?'#75869e14':'#fff3e517';
      c.fillRect(w*rand(),h*rand(),1+rand(),10+rand()*70);
    }
    for(const y of [5,98,101]) {
      c.fillStyle='#5470884d';
      c.fillRect(0,y,w,2);
    }
  });
  const light=new MeshBasicMaterial({map:panes,color:new Color(1.35,1.31,1.27)});
  for(const s of [-1,1]) {
    for(const side of [true,false]) {
      const w=side?z1-z0:x1-x0;
      const x=side?(s<0?x0:x1):0,z=side?0:(s<0?z0:z1);
      const angle=side?-s*half:s<0?0:Math.PI;
      const p=face(f,x,z,angle),n=Math.round(w/1.2);
      p.box(0,deck/2,-.175,w+.08,deck,.2,slate);
      p.box(0,.092,-.025,w,.184,.062,rubber);
      p.box(0,.172,.005,w,.021,.018,steel);
      p.box(0,.801,.002,w,.099,.009,slate);
      p.box(0,.854,.006,w,.017,.012,steel);
      p.box(0,3.082,-.01,w,.081,.068,slate);
      p.box(0,4.991,-.015,w,.127,.124,slate);
      for(let i=0;i<n;i++) {
        const u=-w/2+(i+.5)*1.2;
        p.box(u,1.6,-.044,1.188,2.898,.084,i%5?0xc1cdd0:0xbdc9cc);
        p.box(u,4.305,-.052,1.19,2.43,.085,0x657987);
        if(i%4===0) {
          p.box(u-.6,deck/2,-.008,.147,deck,.129,slate);
          p.box(u-.6,.384,.018,.177,.768,.089,gold);
          for(const y of [.368,.57])p.box(u-.6,y,.065,.179,.11,.016,rubber);
        }
        if(side&&s===-1) {
          f.panel(x+.003,4.026,-u,1.155,1.615,light,half);
          p.box(u-.587,4.019,.014,.055,1.824,.052,slate);
          p.box(u,4.479,.015,1.2,.045,.049,slate);
        } else if(i%4!==1) {
          p.box(u,4.234,-.007,1.019,.985,.045,rubber);
          panels.face('vent',x+.019*Math.sin(angle)+u*Math.cos(angle),4.23,
            z+.019*Math.cos(angle)-u*Math.sin(angle),.943,.868,angle);
        }
      }
    }
  }
  doors(f,x0,2.206,half,'OLD BANK');
  doors(f,x1,2.206,-half,'NEW BANK');
  for(const [x,angle] of [[x0,half],[x1,-half]]) {
    let last=-Infinity;
    for(const z of feeds) {
      if(Math.abs(z-last)<1.6)continue;
      wallCabinet(f,panels,x,z-.798,angle);
      last=z;
    }
  }
  for(const [z,angle] of [[z0,0],[z1,Math.PI]]) {
    doors(f,3.97,z,angle,'COMMISSIONING');
    const p=face(f,bridge,z,angle);
    p.box(0,2.426,.032,2.04,4.852,.068,0x244354);
    for(const s of [-1,1]) {
      p.box(s*.957,2.426,.081,.096,4.852,.045,gold);
      p.box(s*.433,1.315,.075,.849,2.524,.046,slate);
      p.box(s*.108,1.217,.109,.045,.23,.03,steel);
      p.box(s*.466,2.738,.116,.669,.027,.065,0xffde99,f.light);
    }
    p.print('CABLE BRIDGE',0,3.099,.078,1.64,.393,'#f3b743','#172834');
    for(const x of [-8.1,15.32]) {
      const marker=face(f,x,z,angle);
      marker.box(0,1.679,.019,2.544,.776,.047,rubber);
      marker.print(z<0?'NORTH':'SOUTH',0,1.678,.046,1.769,.549);
      for(const s of [-1,1])marker.box(s*1.217,1.678,.048,.049,.742,.016,gold);
    }
  }
  panels.mount(f.group);
}

function roof(f) {
  const span=x1-x0,depth=z1-z0;
  f.box(0,deck+.06,0,span+.23,.12,depth+.23,0x364a56);
  for(let x=x0+1.2;x<x1;x+=2.4) {
    f.box(x,deck-.149,0,.092,.311,depth,slate);
    f.box(x,deck-.304,0,.237,.028,depth,0x798c96);
  }
  for(let z=z0+1.2;z<z1;z+=2.4) {
    f.box(0,deck-.048,z,span,.096,.091,slate);
    f.box(0,deck-.093,z,span,.024,.168,0x738892);
  }
  const diffuser=painted(256,32,(c,w,h)=>{
    c.fillStyle='#566570';
    c.fillRect(0,0,w,h);
    for(const y of [0,17]) {
      const roll=c.createLinearGradient(0,y,0,y+15);
      roll.addColorStop(0,'#8296a2');
      roll.addColorStop(.28,'#f7ffff');
      roll.addColorStop(.72,'#f7ffff');
      roll.addColorStop(1,'#95a5ab');
      c.fillStyle=roll;
      c.fillRect(1,y,w-2,15);
    }
    for(let x=0;x<w;x+=16) {
      c.fillStyle=x%64?'#67747c99':'#38505d';
      c.fillRect(x,0,1.4,h);
    }
  });
  const lens=new MeshBasicMaterial({map:diffuser});
  for(const z of lightRows) {
    const quiet=Math.abs(z)>10;
    for(let i=0;i<12;i++) {
      const x=x0+1.8+i*3.6,y=fittingHeight;
      if(Math.abs(x-bridge)<1.65)continue;
      const warm=x< -7||z>0&&z<4;
      const tint=new Color(warm?0xffedcf:0xcbe9ff).multiplyScalar((quiet?1.42:2.23)*(.85+.18*Math.cos(i*2+z)));
      f.box(x,y+.072,z,3.231,.136,.384,0x7d8c93);
      f.box(x,y+.004,z,3.19,.037,.351,rubber);
      f.panel(x,y-.016,z,3.142,.315,lens,down,tint);
      for(const s of [-1,1]) {
        const u=x+s*1.348;
        f.box(u,(y+deck)/2,z,.019,deck-y,.038,steel);
        f.box(u,y+.144,z,.104,.064,.23,slate);
      }
    }
  }
  for(const z of [-10.41,2.887,12.135]) {
    f.pipe([x0,4.87,z],[x1,4.87,z],.045,red,f.enamel);
    for(let x=x0+1.2;x<x1;x+=4.8) {
      f.box(x,5.07,z,.035,.46,.041,steel);
      f.pipe([x-.054,4.87,z],[x+.054,4.87,z],.057,slate);
      f.pipe([x,4.785,z],[x,4.87,z],.017,steel);
      f.box(x,4.779,z,.066,.019,.066,milk);
    }
  }
}

function cableBridge(f) {
  const height=4.365;
  for(const s of [-1,1]) {
    const x=bridge+s*.739;
    for(const y of [height-.287,height+.296]) {
      f.box(x,y,0,.101,.103,z1-z0,gold);
      f.box(x,y+.063,0,.066,.027,z1-z0,rubber);
    }
    for(let i=0;i<29;i++) {
      const z=z0+1.2*i,tilt=i%2?1:-1;
      f.pipe([x,height+.271*tilt,z],[x,height-.271*tilt,z+1.2],.028,gold,f.enamel);
      if(i%2===1) {
        f.box(x,4.885,z,.04,1.21,.055,steel);
        f.box(x,4.542,z,.138,.428,.089,slate);
      }
    }
  }
  for(const z of [-10.85,2.067,11.503]) {
    for(const s of [-1,1]) {
      f.box(bridge,4.039,z+s*.836,1.521,.048,.076,slate);
      f.box(bridge,3.819,z+s*.836,.048,.486,.041,steel);
      f.print(placeAt(bridge,z).toUpperCase(),bridge+s*.048,3.465,z,2.073,.359,
        s*half,'#f3b743','#172834');
    }
    f.box(bridge,3.465,z,.088,.414,2.193,rubber);
    f.box(bridge,3.247,z,.083,.022,2.073,0xffda92,f.light);
  }
  for(let z=z0+.1;z<z1;z+=.295)f.box(bridge,4.091,z,1.438,.028,.044,steel);
  const colours=[0x214250,0x42a9be,0xd39338,0x346571,0x21303a,0xb25536,0x208181];
  for(let i=0;i<14;i++) {
    const x=bridge-.614+i*.094;
    f.pipe([x,4.157,z0],[x,4.157,z1],.044,colours[Math.floor(i/2)],f.enamel);
    if(i%2)f.pipe([x-.045,4.235,z0],[x-.045,4.235,z1],.035,slate,f.enamel);
  }
  for(let z=z0+.888;z<z1;z+=2.4)f.box(bridge,4.183,z,1.426,.234,.05,rubber);
}

// Row baskets end at sealed wall penetrations. At the gold bridge the
// jackets turn through a saddle to change levels without clipping a rung.
function feeder(f,z,compact) {
  for(const side of [-1,1]) {
    const x=side<0?x0:x1;
    f.box(x,basket,z,.204,.446,.851,rubber);
    f.box(x-side*.102,basket,z,.093,.289,.617,steel);
    f.box(0,basket-.074,z+side*.234,x1-x0,.036,.023,steel);
    f.box(0,basket+.098,z+side*.234,x1-x0,.031,.022,steel);
    const u=bridge+side*.433;
    for(let i=0;i<3;i++) {
      const a=u+i*.039,v=z+.047*i;
      f.cable([[a,4.19,v-.414],[a,4.143,v-.162],[a,4.04,v-.066],[a,3.776,v],
        [a+side*.068,3.634,v],[a+side*.168,3.592,v],[a+side*.33,3.561,v]],
      .018,i?teal:gold,compact?8:12);
    }
    f.box(u+.035,3.826,z+.03,.163,.042,.149,rubber);
    f.box(u+side*.274,3.574,z+.036,.068,.117,.213,rubber);
  }
  for(let i=0;i<7;i++) {
    const v=z-.177+i*.059;
    f.pipe([x0,basket-.018,v],[x1,basket-.018,v],.028,
      [gold,rubber,slate,teal,steel,0x187085,rubber][i],f.enamel);
  }
  for(let i=0;i<90;i++) {
    const x=x0+.24+i*.48;
    f.box(x,basket-.075,z,.037,.023,.475,slate);
    for(const s of [-1,1])f.box(x,basket,z+s*.234,.019,.168,.016,slate);
    if(i%5===2) {
      f.box(x,basket-.089,z,.101,.053,.625,slate);
      for(const s of [-1,1])f.box(x,(basket+deck)/2,z+s*.294,.019,deck-basket+.18,.022,steel);
    }
  }
}

function canopy(f,b,glass,compact) {
  const {z}=b,x=(b.x0+b.x1)/2,w=b.x1-b.x0;
  const {frame,trim}=finishes[b.style];
  const dense=b.style==='dense',quiet=b.style==='quiet';
  const tray=z-.798;
  if(dense) {
    // Rigid translucent hot return, with a vented lid over the cold lip.
    f.box(x,3.052,z-.46,w,.079,1.68,slate);
    for(const s of [-1,1]) {
      const lip=z-.554+s*.614;
      f.panel(x,2.625,lip,w-.036,.805,glass,s<0?Math.PI:0);
      f.box(x,3.005,lip,w,.086,.081,frame);
      f.box(x,2.247,lip,w,.055,.069,frame);
      f.box(x,3.05,lip+s*.05,w,.032,.028,trim);
      for(let u=b.x0+.025;u<=b.x1;u+=1.6)f.box(u,2.634,lip,.044,.778,.039,frame);
    }
    f.box(x,2.997,z+.361,w,.067,.045,rubber);
    f.box(x,2.951,z+.338,w-.26,.018,.05,0xa4e4e7,f.light);
    for(let u=b.x0+.091;u<b.x1;u+=.8)f.box(u,3.088,z-.46,.034,.037,1.645,steel);
  } else if(b.style==='old') {
    f.box(x,2.763,z-.35,w-.025,.392,.569,0x81959f);
    f.box(x,2.561,z-.348,w,.043,.633,steel);
    f.box(x,2.952,z-.348,w,.048,.648,steel);
    for(let u=b.x0+.11;u<b.x1;u+=1.6)f.box(u,2.763,z-.35,.039,.442,.608,slate);
    for(let i=0;i<5;i++)f.box(x,2.654+.048*i,z-.062,w-.081,.021,.041,slate);
    f.box(x,4.19,z-.324,.831,2.615,.471,0x9baaae);
    for(const y of [3,3.917,5.283])f.box(x,y,z-.324,.907,.063,.517,steel);
  } else if(quiet) {
    for(const s of [-1,1])f.box(x,2.293,tray+s*.177,w,.063,.043,frame);
  } else {
    const row=racks.filter(r=>r.row===b.row);
    const i=row.findIndex((r,j)=>j&&r.x-row[j-1].x>1);
    const shaft=(row[i].x+row[i-1].x)/2;
    f.box(shaft,2.91,tray,.829,.247,.466,slate);
    f.box(shaft,2.562,tray,.395,.716,.388,frame);
    f.box(shaft,3.234,tray,.347,.451,.316,slate);
    f.box(shaft,2.91,tray+.238,.778,.092,.018,gold);
    return;
  }
  const divisions=Math.ceil(w/(quiet?4.8:2.4));
  for(let i=0;i<divisions;i++) {
    const u=b.x0+(i+.5)*w/divisions;
    f.box(u,2.242,tray,.464,.081,.269,rubber);
    f.box(u,3.449,tray,.368,.099,.259,slate);
    if(dense)f.box(u+.075,3.091,tray-.018,.338,.062,.201,rubber);
    for(let j=0;j<(quiet?1:3);j++) {
      const a=u+(j-1)*.071;
      f.cable([[a,3.438,tray],[a,3.238,tray],[a+.079,3.098,tray-.023],
        [a+.122,2.874,tray-.091],[a+.085,2.661,tray-.127],
        [a,2.468,tray-.051],[a,2.263,tray]],.028,j===1?trim:rubber,compact?8:12);
    }
    f.box(u,3.326,tray,.256,.044,.101,rubber);
    f.box(u+.067,2.628,tray-.117,.262,.04,.119,slate);
  }
}

export function buildHall(parent,upper,kit,panels,compact) {
  contact(parent);
  const wall=kit(parent,'Wall returns');
  walls(wall,panels);
  wall.finish();
  const ceiling=kit(upper,'Deck and lighting');
  roof(ceiling);
  ceiling.finish();
  const bridgeKit=kit(upper,'Cable bridge');
  cableBridge(bridgeKit);
  bridgeKit.finish();
  const glass=new MeshStandardMaterial({color:0x608295,roughness:.19,metalness:.22,
    transparent:true,depthWrite:false,opacity:.43,side:DoubleSide,forceSinglePass:true});
  for(const row of feeds) {
    const supply=kit(upper,'Trays and containment');
    feeder(supply,row-.798,compact);
    for(const b of banks)if(b.z===row)canopy(supply,b,glass,compact);
    supply.finish();
  }
}
