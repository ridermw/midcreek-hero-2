import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, seeded } from './fabrication.mjs';

const ink = '#101b22', steel = '#99abb0', paper = '#e3e3cc', slate = '#405661';
const mint = '#55bdbd', blue = '#498dc1', amber = '#f1ae3e', copper = '#bc6749';
const width = 336, height = 912, top = 48, pitch = 68;
const jackets=[0xdf983a,0x398fab];

// The far side of the aisle needs relief at grazing angles, but not a
// mesh per socket. Press three reusable doors and one square cooler grille.
function press(c, seed) {
  const rand = seeded(seed);
  function rect(x,y,w,h,color) {
    c.fillStyle=color;
    c.fillRect(x,y,w,h);
  }
  function stamp(x,y,w,h,label,color=ink) {
    rect(x,y,w,h,color);
    c.font='bold '+Math.floor(h*.82)+'px monospace';
    c.fillStyle=color===ink ? paper : ink;
    c.fillText(label,x+4,y+h*.79,w-8);
  }
  function tag(x,y) {
    rect(x,y,28,12,paper);
    for (let i=2;i<26;i+=3) rect(x+i,y+2,rand()<.5 ? 1 : 2,8,ink);
  }
  function vent(x,y,w,h) {
    rect(x,y,w,h,ink);
    for (let i=2;i<h-3;i+=6) {
      rect(x+2,y+i,w-4,3,slate);
      rect(x+2,y+i,w-4,1,steel);
    }
  }
  function bolt(x,y) {
    rect(x-3,y-3,7,7,ink);
    rect(x-2,y-2,5,5,steel);
    rect(x-1,y,3,1,slate);
  }
  function fan(x,y,r) {
    c.save();
    c.translate(x,y);
    c.scale(r/50,r/50);
    function ring(radius,color,weight) {
      c.beginPath();
      c.arc(0,0,radius,0,Math.PI*2);
      if (weight) {
        c.strokeStyle=color;
        c.lineWidth=weight;
        c.stroke();
      } else {
        c.fillStyle=color;
        c.fill();
      }
    }
    ring(50,'#344750');
    ring(49,steel);
    ring(47,'#090f15');
    for (let i=0;i<8;i++) {
      c.rotate(Math.PI/4);
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(-10,-31,8,-43);
      c.lineTo(29,-33);
      c.quadraticCurveTo(12,-25,0,0);
      c.fillStyle='#465358';
      c.fill();
    }
    c.rotate(Math.PI/4);
    for (const size of [16,26,36,44]) ring(size,'#8b9ca1',1.8);
    for (let i=0;i<4;i++) {
      c.rotate(Math.PI/2);
      rect(-1.5,-47,3,33,steel);
    }
    ring(13,ink);
    ring(7,slate);
    ring(3,steel);
    c.restore();
  }
  function lead(x,y,end,drop,color) {
    c.beginPath();
    c.moveTo(x,y);
    c.bezierCurveTo(x,y+drop*.75,end,y+drop*.22,end,y+drop);
    for (const [size,paint] of [[8,'#081017'],[5,color],[2,'#ffffff48']]) {
      c.lineWidth=size;
      c.strokeStyle=paint;
      c.stroke();
    }
    rect(x-4,y-2,8,7,steel);
  }
  function supply(y) {
    for (const side of [-1,1]) {
      const x=168+side*63;
      rect(x-61,y+4,122,57,rand()<.18 ? steel : '#5f7079');
      rect(x-59,y+6,118,53,'#263640');
      for (const dy of [10,54]) bolt(x+side*54,y+dy);
      fan(x-side*31,y+32,24);
      vent(x-15+side*12,y+11,30,31);
      const u=x+side*42;
      rect(u-10,y+12,20,23,ink);
      rect(u-7,y+16,14,15,slate);
      rect(u-5,y+43,10,5,side>0 ? amber : mint);
      if (rand()>.35) tag(x+side*12-14,y+45);
      lead(u,y+26,168+side*138,34+rand()*13,side>0 ? copper : blue);
    }
  }
  function switchBank(y) {
    for (let i=0;i<12;i++) {
      const x=52+i*19.5;
      for (const dy of [9,31]) {
        rect(x,y+dy,17,18,steel);
        rect(x+2,y+dy+3,13,11,ink);
        rect(x+4,y+dy+12,9,2,rand()>.4 ? amber : mint);
      }
    }
    rect(57,y+55,222,3,slate);
    for (const side of [-1,1]) {
      const n=rand()>.4 ? 4 : 2;
      const offset=rand()>.55 ? 0 : 2;
      const warm=rand()>.47;
      for (let k=0;k<n;k++) {
        const u=168+side*(9.75+(k+offset)*19.5);
        const color=(warm ? [amber,copper,paper] : [blue,mint,steel])[k%3];
        lead(u,y+18,168+side*(138+k*3),51-k*9,color);
      }
    }
  }
  function door(type) {
    rect(0,0,width,height,ink);
    for (const side of [-1,1]) {
      const x=168+side*140;
      rect(x-13,top,26,pitch*12,slate);
      for (let k=0;k<4;k++) {
        const u=x-11+6*k;
        rect(u,top,5,pitch*12,[blue,slate,side>0 ? copper : mint,ink][k]);
        rect(u,top,1,pitch*12,steel);
      }
    }
    for (let row=0;row<12;row++) {
      if (type===2 && row%4===1) continue;
      const y=top+pitch*row;
      rect(42,y,252,65,row%3 ? '#364953' : '#4b606b');
      rect(42,y,252,2,steel);
      if (type===2 && row%4===0) {
        rect(42,y+3,252,130,'#334650');
        for (const x of [106,230]) {
          fan(x,y+68,57);
          for (const dx of [-53,53]) for (const dy of [12,119]) bolt(x+dx,y+dy);
        }
      } else if (type===2) {
        vent(49,y+5,238,56);
        if (row%4===2) {
          stamp(199,y+14,80,19,'FILTER',paper);
          lead(73,y+17,21,29,blue);
          lead(87,y+17,34,41,paper);
        }
      } else if (type===1 && row!==5 && row<10) switchBank(y);
      else supply(y);
    }
    for (const x of [1,323]) {
      rect(x,top,11,816,slate);
      for (let j=0;j<24;j++) rect(x+3,top+j*34+8,5,12,ink);
      for (let j=0;j<6;j++) {
        const y=top+pitch*(2*j+1)-7;
        const u=x===1 ? 5 : 289;
        rect(u,y,42,17,ink);
        rect(u+4,y+3,34,3,steel);
        if ((j+type)%3===0) tag(u+7,y+4);
      }
    }
    stamp(23,8,175,31,['PSU  A+B','LEAF  48','AIR  RTN'][type]);
    rect(224,16,59,13,[amber,mint,steel][type]);
    tag(291,16);
    vent(19,872,298,32);
  }
  return {door,fan,rect,tag,vent,stamp,bolt};
}

// The last column holds the chiller grilles and serial plates. Merge stamps
// per visibility group, so neither extra labels nor variants add draw calls.
export function returnPanels() {
  const tiles = new Map();
  const map=painted(4*width,height,(c,w,h)=>{
    function tile(id,x,y,dx,dy) {
      c.setTransform(1,0,0,1,x,y);
      tiles.set(id,[(x+1)/w,1-(y+dy-1)/h,(dx-2)/w,(dy-2)/h]);
    }
    for (let i=0;i<3;i++) {
      tile(i,width*i,0,width,height);
      press(c,182+i).door(i);
    }
    const {fan,rect,tag,vent,stamp,bolt}=press(c,309);
    tile('fan',width*3+8,8,320,320);
    rect(0,0,320,320,'#27343d');
    fan(160,160,147);
    for (let y=10;y<315;y+=11) {
      rect(9,y,302,4,'#15222c');
      rect(9,y,302,1,steel);
    }
    for (const x of [16,304]) for (const y of [16,304]) bolt(x,y);
    tag(268,281);
    tile('vent',width*3+8,336,320,192);
    vent(0,0,320,192);
    for (let i=0;i<24;i++) {
      const exhaust=i<16;
      const n=exhaust ? i+1 : 2+(i-16)*3;
      const id=(exhaust ? 'B' : 'C')+String(n).padStart(2,'0');
      tile(id,width*3+4+(i%2)*168,546+Math.floor(i/2)*30,160,27);
      stamp(0,0,160,27,id+(exhaust ? ' / EXHAUST' : ' / NORTH'));
    }
  });
  const material=new MeshStandardMaterial({map,roughness:.54,metalness:.25});
  const faces=[];
  function face(id,x,y,z,w,h,angle=Math.PI) {
    const [u,v,du,dv]=tiles.get(id);
    const plane=new PlaneGeometry(w,h);
    const uv=plane.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setXY(i,u+du*uv.getX(i),v+dv*uv.getY(i));
    if (typeof angle==='number') plane.rotateY(angle);
    else plane.applyQuaternion(angle);
    faces.push(plane.translate(x,y,z));
  }
  function mount(group) {
    const mesh=new Mesh(mergeGeometries(faces),material);
    mesh.receiveShadow=true;
    group.add(mesh);
    faces.length=0;
  }
  return {face,mount};
}

// Visible bundle exits share the pitch and socket centres on the stamp.
// Local +X points left on these doors, which face down the negative Z axis.
export function wireDoor(f, x, y, z, w, h, type, index, exhaust=false) {
  const side=index%2 ? 1 : -1;
  const rail=x+side*w*.419;
  f.box(rail,y,z-.016,w*.093,h*.89,.041,0x1b303c);
  for (const [i,color] of jackets.entries()) {
    const k=i*2-1;
    const u=rail+k*.014*side;
    f.box(u,y,z-.041,.019,h*.884,.015,color);
    if (!exhaust) continue;
    // The rear take-offs turn into the lid beside the front riser grommets.
    const lid=x+side*(.155+k*.017);
    f.cable([[u,1.898,z-.041],[u,1.986,z-.065],[u,2.134,z-.061],
      [u,2.235,z+.009],[lid,2.317,z+.113],[lid,2.285,z+.212],
      [lid,2.19,z+.249]],.012,color,11);
  }
  if (exhaust) {
    f.box(rail,2.061,z-.062,.078,.036,.051,0x19262f);
    f.box(x+side*.155,2.21,z+.249,.123,.047,.112,0x293d47);
  }
  for (const row of [1,4,7,10]) {
    const v=y+h*(.5-(top+pitch*row+23)/height);
    f.box(rail,v,z-.052,.088,.034,.03,0x19262f);
    f.box(rail+.031*side,v,z-.071,.014,.021,.009,0x9da9aa);
  }
  function branch(row,span) {
    const v=y+h*(.5-(top+pitch*row+(type===1?39:26))/height);
    for (const [i,color] of jackets.entries()) {
      const k=i*2-1;
      const port=x+side*(w*span+k*.021);
      f.box(port,v,z-.023,.037,.037,.049,0x8699a1);
      f.cable([[port,v,z-.04],[port,v-.013,z-.079],
        [port+(rail-port)*.35,v-.063+k*.016,z-.105],
        [rail+side*k*.014,v-.114+k*.022,z-.095],
        [rail+side*k*.014,v-.194,z-.048]],.009,color,8);
    }
    f.box(rail,v-.19,z-.057,.084,.043,.033,0x19262f);
    f.box(rail,v-.19,z-.076,.054,.022,.009,0xd6d7be);
  }
  const row=1+(Math.abs(index)%3)*3;
  branch(row,type===1 ? .174 : .3125);
  if (type===1) branch(row===7 ? 2 : 8,.06);
}
