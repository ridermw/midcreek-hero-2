import {
  BoxGeometry, CatmullRomCurve3, Color, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, TubeGeometry, Uint8BufferAttribute, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted } from './fabrication.mjs';

const black = 0x15232c, slate = 0x415460, steel = 0xaab8b9;
const blue = 0x247ab4, aqua = 0x52c2cc, green = 0x248e85, gold = 0xf4ae23, cream = 0xdedfcc;

// Bundle one removable harness per patch cabinet, not one draw per jacket
// colour or termination. Rigid casings still use the row's shared instances.
function harness(material, compact) {
  const parts = [], tint = new Color();
  function add(part, color) {
    const count = part.attributes.position.count;
    const colors = new Uint8BufferAttribute(count * 3, 3, true);
    tint.setHex(color);
    for (let i = 0; i < count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
    part.setAttribute('color', colors);
    part.deleteAttribute('uv');
    parts.push(part);
  }
  function cable(path, r, color, steps) {
    const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
    add(new TubeGeometry(curve, compact ? Math.ceil(steps*.72) : steps, r, compact ? 4 : 5), color);
  }
  function box(x, y, z, w, h, d, color) {
    add(new BoxGeometry(w,h,d).translate(x,y,z), color);
  }
  function mount(group) {
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.length = 0;
    return mesh;
  }
  return { cable, box, mount };
}

function bolt(c, x, y, r) {
  for (const [scale, dx, color] of [[1,0,'#202c31'],[.86,0,'#dce4e0'],[.72,.07,'#8799a2']]) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x+dx*r,y+dx*r,r*scale,0,2*Math.PI);
    c.fill();
  }
  c.fillStyle = '#26353e';
  c.fillRect(x-.52*r,y-.14*r,1.04*r,.28*r);
  c.fillRect(x-.14*r,y-.52*r,.28*r,1.04*r);
}

function hardware() {
  const hinge = painted(80,160,c=>{
    c.fillStyle = '#7b8e98';
    c.fillRect(0,0,80,160);
    c.fillStyle = '#becaca';
    c.fillRect(3,0,6,160);
    for (const y of [26,134]) bolt(c,41,y,19);
    for (let y=55;y<112;y+=17) {
      c.fillStyle='#304550';
      c.fillRect(4,y,72,13);
      c.fillStyle='#acbcbf';
      c.fillRect(6,y,68,7);
    }
  });
  const tape = painted(224,72,c=>{
    c.fillStyle = '#edead8';
    c.fillRect(0,0,224,72);
    c.fillStyle = '#1d3038';
    c.font = 'bold 41px monospace';
    c.fillText('LSZH',8,52);
    for (let i=0;i<16;i++) c.fillRect(118+i*6,11,i%3===1 ? 2 : 5,50);
  });
  const fan = painted(256,256,c=>{
    c.fillStyle='#52646e';
    c.fillRect(0,0,256,256);
    for (const x of [18,238]) for (const y of [18,238]) bolt(c,x,y,10);
    c.translate(128,128);
    c.beginPath();
    c.fillStyle='#111b21';
    c.arc(0,0,117,0,2*Math.PI);
    c.fill();
    c.fillStyle='#3d505b';
    for (let i=0;i<9;i++) {
      c.rotate(Math.PI*2/9);
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(-25,-72,8,-106);
      c.lineTo(52,-91);
      c.quadraticCurveTo(12,-75,0,0);
      c.fill();
    }
    c.lineWidth=5;
    c.strokeStyle='#9babae';
    for (const r of [26,50,74,97,114]) {
      c.beginPath();
      c.arc(0,0,r,0,Math.PI*2);
      c.stroke();
    }
    for (let i=0;i<4;i++) {
      c.rotate(Math.PI/2);
      c.beginPath();
      c.moveTo(18,18);
      c.lineTo(81,81);
      c.stroke();
    }
  });
  return {
    fan:new MeshStandardMaterial({map:fan,roughness:.49,metalness:.42}),
    hinge:new MeshStandardMaterial({map:hinge,roughness:.45,metalness:.55}),
    tape:new MeshStandardMaterial({map:tape,roughness:.83}),
  };
}

function riser(f, loom, tape, x, z, trayX, bend, colors, r) {
  const pitch = r*2.19, w = colors.length*pitch;
  const trayZ = -.768 + (trayX < x ? .046 : -.046);
  // Carry the lane spacing across the diagonal, rather than squeezing the
  // jackets through one another on a tight bend. The cinch uses the same frame.
  const middle = new Vector3((x+trayX)/2,2.53+bend,(z+trayZ)/2);
  const run = new Vector3(trayX-x,.23,trayZ-z);
  const across = new Vector3(run.y,-run.x,0).normalize();
  const up = run.clone().normalize();
  const front = new Vector3().crossVectors(across,up);
  const angle = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across,up,front));
  f.box(x,2.24,z,w+.062,.082,.113,slate);
  f.box(x,2.289,z,w+.023,.022,.075,black,f.matte);
  colors.forEach((color,i)=>{
    const lane = (i-(colors.length-1)*.5)*pitch;
    const u = x+lane, v = trayX+lane;
    const p = middle.clone().addScaledVector(across,lane);
    f.box(u,2.312,z,2*r,.036,2*r,steel,f.metal);
    loom.cable([[u,2.29,z],[u,2.378+bend*.52,z],
      p.clone().addScaledVector(run,-.22).toArray(),p.addScaledVector(run,.22).toArray(),
      [v,2.707+bend,trayZ],[v,2.91,trayZ]], r,color,12);
  });
  f.box(middle.x,middle.y,middle.z,w+.013,.034,r*2+.018,black,f.matte,angle);
  if (tape) {
    const tag = middle.addScaledVector(across,.018).addScaledVector(front,r+.011);
    f.panel(tag.x,tag.y,tag.z,.105,.033,tape,angle);
  }
  f.box(trayX,2.787,trayZ,w+.012,.03,r*2+.014,black,f.matte);
  f.box(trayX,2.857,trayZ,w+.037,.036,.09,steel,f.metal);
}

const patchSide = bay=>(bay+6)%8<4 ? -1 : 1;

function roof(f, loom, marks, onFloor, x, bay, kind, compact) {
  if (kind === 1) {
    const dir = patchSide(bay);
    for (const s of [-1,1]) {
      const side = x+s*.25;
      f.box(side,2.235,-.342,.162,.084,.481,slate);
      f.box(side,2.281,-.269,.134,.015,.282,black,f.matte);
      for (let j=0;j<4;j++) f.box(side,2.293,-.168-j*.064,.126,.012,.024,steel,f.metal);
      riser(f,loom,s===dir && marks.tape,side,-.504,x+s*.091+dir*.033,.038*s*dir,
        s===dir ? [blue,aqua,aqua,green] : [gold,gold,cream,gold], .012);
    }
    f.box(x,2.204,-.326,.294,.022,.305,black);
    f.panel(x,2.217,-.326,.271,.271,marks.fan,onFloor);
  } else if (kind === 2) {
    const dir = bay%4===2 ? -1 : 1;
    f.box(x,2.237,-.301,.671,.084,.366,black);
    const count = compact ? 9 : 14;
    for (let i=0;i<count;i++) f.box(x-.241+i*.482/(count-1),2.287,-.301,.019,.042,.337,steel,f.metal);
    for (const s of [-1,1]) {
      f.box(x+s*.31,2.265,-.302,.089,.117,.393,s<0 ? 0x227983 : 0x9c4b35);
      for (const z of [-.426,-.176]) f.box(x+s*.31,2.323,z,.098,.019,.042,steel,f.metal);
    }
    riser(f,loom,marks.tape,x+dir*.172,-.609,x-dir*.174,.023,[black,green,black],.021);
  } else {
    const dir = (bay+6)%3 === 0 ? -1 : 1;
    const offset = (bay+6)%4;
    f.box(x,2.211,-.281,.706,.032,.352,slate);
    f.panel(x-.172,2.229,-.281,.311,.311,marks.fan,onFloor);
    if (offset%2) f.panel(x+.172,2.229,-.281,.311,.311,marks.fan,onFloor);
    else {
      f.box(x+.172,2.243,-.281,.306,.047,.311,black);
      for (let j=0;j<6;j++) f.box(x+.172,2.269,-.39+j*.044,.282,.018,.023,steel,f.metal);
    }
    f.box(x,2.227,-.098,.704,.026,.029,steel,f.metal);
    riser(f,loom,offset!==3 && marks.tape,x+dir*(.062+.06*offset),-.566,x-dir*(.192-.039*offset),.015*offset,
      offset%2 ? [black,blue,aqua,blue] : [black,slate,gold,gold],.017);
  }
}

function patch(loom, x, bay, compact) {
  const cool = [aqua,blue,green], warm = [gold,0xdc7529,cream];
  const flip = patchSide(bay);
  for (const side of [-1,1]) {
    const rail = x+side*.286;
    loom.box(rail,1.108,.033,.055,1.851,.045,black);
    loom.box(x+side*.316,1.108,.052,.009,1.851,.086,slate);
    for (let i=-1;i<=1;i++) {
      const u = rail+i*.014;
      loom.cable([[u,.191,.066],[u,2.026,.066]],.0064,[slate,side===flip ? blue : green,black][i+1],1);
    }
    for (const y of [.199,2.018]) loom.box(rail,y,.055,.063,.037,.069,slate);
  }

  // The insert has six 75 mm banks; every third row uses duplex fibre.
  const height = row=>2.04345 - row*.0889 - (row%2 ? .0185 : .0615);
  function socket(row, group, k, color) {
    const offset = row%3 ? .0095+k*.018 : .012+(k%2)*.014+Math.floor(k/2)*.035;
    const u = x-.3135+.084+group*.075+offset, y = height(row);
    loom.box(u,y,.022,.015,.018,.029,steel);
    loom.box(u,y,.046,.014,.015,.026,color);
    return u;
  }
  function bank(side, row, group, colors, rise=false) {
    const y = height(row), rail = x+side*.286;
    const n = compact ? 2 : 3;
    const down = rise ? -1 : 1;
    for (let i=0;i<n;i++) {
      const k = side>0 ? i : 3-i, lane = i-(n-1)*.5;
      const u = socket(row,group,k,colors[i]), v = rail+side*lane*.014;
      const sag = down*(.047-lane*.014);
      loom.cable([[u,y,.049],[u,y,.078],[u+(v-u)*.2,y-sag*.64,.111],
        [u+(v-u)*.72,y-sag,.123],[v,y-.085*down,.109],
        [v,y-.135*down,.084],[v,y-.155*down,.075]],.006,colors[i],9);
    }
    const clip = y-.148*down;
    loom.box(rail,clip,.083,.065,.041,.054,slate);
    loom.box(rail+.026*side,clip,.113,.011,.024,.007,steel);
    if (row===5 || row===16) {
      loom.box(rail-.016*side,clip,.114,.069,.029,.005,cream);
      for (let i=-2;i<=2;i++) loom.box(rail-.016*side+.012*i,clip,.118,i===1?.009:.004,.019,.003,black);
    }
  }
  function jumper(row, drop, colors) {
    const y = height(row);
    for (let i=0;i<2;i++) {
      const u = socket(row,1,i,colors[i]), v = socket(row,4,3-i,colors[i]);
      const low = y-drop+i*.022;
      loom.cable([[u,y,.049],[u,y,.091],[u+.019,y-.039,.131],
        [u+.047,low+.024,.151],[x+.034*flip,low,.156],
        [v-.029,low+.046,.143],[v,y,.093],[v,y,.049]],.006,colors[i],13);
    }
  }
  bank(-1,0,1,cool);
  bank(1,1,4,warm);
  bank(-1,3,flip>0 ? 2 : 0,warm);
  bank(1,5,5,cool);
  bank(-1,8,1,cool);
  bank(1,12,3,flip>0 ? warm : cool);
  bank(-1,16,0,warm,true);
  bank(1,20,4,cool,true);
  jumper(2,flip>0 ? .129 : .087,[cream,blue]);
  if (!compact) jumper(16,flip>0 ? .099 : .172,[green,gold]);
}

export function createDressing(group, f, compact, onFloor) {
  const material = new MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.12});
  const drops = harness(material,compact);
  const patches = new Map();
  const marks = hardware();
  function fit(x,bay,kind) {
    roof(f,drops,marks,onFloor,x,bay,kind,compact);
    for (const side of [-1,1]) {
      const rail = x+side*.362;
      for (const y of [.239,1.08,1.953]) {
        f.box(rail,y,.045,.036,.077,.028,steel,f.metal);
        f.panel(rail,y,.060,.036,.077,marks.hinge);
      }
    }
    if (kind!==1) return;
    const loom = harness(material,compact);
    patch(loom,x,bay,compact);
    patches.set(bay,loom.mount(group));
  }
  function finish() {
    drops.mount(group);
    // Keep the whole service envelope free, including completed repairs.
    let previous;
    return jobs=>{
      if (jobs===previous) return;
      previous=jobs;
      for (const [bay,mesh] of patches) mesh.visible=!jobs?.some(([,target])=>target===bay);
    };
  }
  return { fit, finish };
}
