import {
  BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, Vector3,
} from 'three';
import { bays } from './hall.mjs';
import { createInserts } from './inserts.mjs';
import { fabricate, painted, seeded, stencil } from './fabrication.mjs';

const U = .04445;
const steel = 0xaab2b5;
const boot = 0x141e26;
const sheath = 0x17232b;
const onFloor = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);


function bayNumbers() {
  const plate = painted(4096, 128, (c, w, h) => {
    for (const bay of bays) {
      const x = (bay + 6) * 256;
      c.fillStyle = '#16212a';
      c.fillRect(x + 9, 3, 238, 122);
      c.fillStyle = '#f6f6ed';
      c.font = 'bold 91px ui-monospace, monospace';
      c.fillText('B' + String(bay + 7).padStart(2, '0'), x + 69, 95, 75);
      c.fillStyle = '#9fb4bd';
      c.fillRect(x + 69, 104, 75, 3);
      c.fillStyle = bay < 3 ? '#62d4c0' : '#fdba40';
      c.fillRect(x + 208, 20, 8, 86);
    }
  });
  return new MeshStandardMaterial({map:plate, alphaTest:.5, roughness:.44, emissive:0x35434a, emissiveMap:plate});
}

function drops(f, x, index) {
  const colors = [0x21272b, 0x293940, 0x24707b, 0xe69930];
  for (let j = 0; j < 4; j++) {
    const u = x - .112 + j * .072;
    const dz = (index % 3) * .038;
    f.cable([[u,2.17,-.53], [u,2.39,-.53], [u-.065,2.55+dz,-.69],
      [u-.13,2.71+dz,-.8], [u-.13,2.94,-.8]], .022, colors[j]);
    f.pipe([u,2.2,-.53], [u,2.28,-.53], .032, boot);
  }
  f.box(x-.13, 2.765, -.8, .282, .03, .066, 0xc6c4b7);
}

function plumbing(f, x, index) {
  for (let j = 0; j < 2; j++) {
    const dir = j ? -1 : 1;
    const x0 = x + dir * .235;
    const color = j ? 0x248a92 : 0xba5035;
    f.pipe([x0,.21,.045],[x0,1.965,.045],.032,color, f.enamel);
    for (let k = 0; k < 5; k++) {
      const y = .39 + k * .333;
      f.pipe([x0, y, .03],[x0,y,.122],.044,steel);
      f.cable([[x0,y,.11],[x0-dir*.045,y-.065,.137],
        [x+dir*.088,y-.122,.095],[x+dir*.043,y-.07,.014]],.019,sheath);
      f.box(x0, y + .064, .046, .091, .032, .084, 0x8f9da2);
    }
    f.box(x0,1.93,.076,.08,.08,.052, index % 2 ? 0xf3cc67 : 0xe2e5dc);
  }
}

function patched(f, x, rand) {
  const colors = [0x459eb8,0xc5c9b6,0xeda734,0x37927c];
  for (let j = 0; j < 20; j++) {
    const a = j % 2 ? 1 : -1;
    const start = x + a * (.04 + rand() * .18);
    const end = x + a * (.249 + rand() * .031);
    const y = 1.954 - (j % 8) * U * 2;
    const z = .061 + (j % 5) * .012;
    const slack = (.18 + rand() * .52);
    const color = colors[j % 4];
    f.box(start, y, .033, .027, .028, .044, color);
    f.cable([[start,y,.037], [start,y-.037,z], [end,y - slack*.33,z],
      [end,y - slack,z*.7], [end - .065*a,y-slack-.04,.01]], .0065, color);
  }
  for (const a of [-1,1]) for (let j = 0; j < 4; j++) {
    f.box(x+a*.266,1.3+j*.14,.094,.068,.024,.025,0x1e2e37,f.matte);
  }
}

function wireway(f, left, width) {
  const center = left + width / 2;
  for (const z of [-.998,-.595]) {
    for (const y of [2.85,2.995]) f.box(center,y,z,width,.026,.024,steel,f.metal);
    for (let u = 0; u < width; u += .12) f.box(left+u,2.917,z,.014,.15,.014,0x687884,f.metal);
  }
  const colors = [0xec9e25,0xcc761d,0x244e54,0x65b9b4,0x29789e,0x1a252c,0xb9c7ca,0x147c8a];
  for (let i = 0; i < 8; i++) {
    const z = -.96 + .046 * i;
    f.pipe([left,2.912,z],[left+width,2.912,z],.022,colors[i],f.matte);
    const u=left+width;
    const d=i*.042;
    f.cable([[left,2.947,z],[center-1.81,2.961+.008*Math.sin(i),z-.005],
      [center+.44,2.975+.018*Math.cos(i),z+.012],[u-.39,2.954,z],
      [u-.21-d,2.888,z],[u-.17-d,2.71,z+.02],[u-.17-d,2.194,-.612+.021*i]],
      .011,i%3===0?0x5896a5:0xffba30,24);
  }
  for (let u = left+.32; u < left+width; u += .8) {
    f.box(u,2.838,-.8,.05,.03,.428,boot);
    f.box(u,2.938,-.8,.031,.018,.385,boot);
  }
  for (let u=left+.1;u<left+width;u+=2.4) {
    f.box(u,2.405,-.938,.042,.91,.05,steel,f.metal);
    f.box(u,2.805,-.8,.068,.046,.5,0x59696e);
  }
}

// Each activity light has a different hold time. Brownouts shed the affected
// branch; a boot ripples out from the switches rather than flashing the hall.
function indicators(group, entries, rand) {
  const pixels = new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial({toneMapped:false}),entries.length);
  const matrix = new Matrix4();
  const color = new Color();
  const white = new Color(0x9ddcff);
  const lamps = entries.map(({x,y,bay,section}, i) => {
    const long = section === 'rail';
    matrix.makeScale(long ? .012 : .023, long ? .47 : .008, .008);
    matrix.setPosition(x,y,.034);
    pixels.setMatrixAt(i, matrix);
    pixels.setColorAt(i, color.setHex(0x62ffe1));
    return {
      bay, section, offset: rand()*20, period: .23+rand()*.91,
      tint: new Color(long ? 0x57c8cd : rand()<.18 ? 0xebae47 : rand()<.35 ? 0x44b5fc : 0x51f5ae),
    };
  });
  pixels.instanceColor.setUsage(DynamicDrawUsage);
  pixels.frustumCulled = false;
  group.add(pixels);
  let last = -1;
  return (state, job, time, restored, circuit) => {
    if (time - last < .075 && time >= last && !state.reduced && state.phase !== 'clear') return;
    last = time;
    const fixed = state.phase === 'clear' || state.phase === 'done';
    const power = job.type === 'power';
    const suppressed = job.type === 'fire' && (state.step || fixed);
    const t = state.reduced ? 0 : time;
    lamps.forEach(({bay,offset,period,tint,section}, i) => {
      const id = bay === job.bay;
      const branch = power && Math.abs(bay-job.bay) < 3;
      const booting = fixed && restored < .23 + Math.abs(bay-job.bay)*.085 + offset*.007;
      const rail = section === 'rail';
      let level = rail ? 1.54 : (t + offset) % period < period*.21 ? .09 : 1.7+offset*.094;
      color.copy(tint);
      if (branch && (booting || !fixed && !state.step)) level = .018;
      if (id && !fixed && !circuit) {
        if (!rail && (power || suppressed)) level = .01;
        if (rail) {
          color.setHex(state.step ? 0xffae32 : 0xff3221);
          level = 2.4 + .48*Math.sin(5*t);
        }
      }
      if (id && fixed && !booting && restored < 1.4) {
        color.setHex(0x85ffe2);
        level = 1.8;
      }
      if(circuit) {
        const index=bay<-1?0:bay<5?1:2;
        const delay=(bay+6-index*5)*.084;
        const ramp=state.reduced?1:Math.max(0,Math.min(1,(time-circuit.arrivals[index]-delay)*4-offset*.012));
        const active=index<state.grid.banks;
        const healthy=state.grid.phase==='stable';
        if(rail){
          color.setHex(active?0x68fce1:state.grid.phase==='tripped'?0xff4f26:0xffa947);
          level=active ? (.4+1.42*ramp) : .29;
        } else {
          level*=active ? .015+.985*ramp : .005;
          if (healthy && restored<3) {
            color.lerp(white,.55);
            level*=1+3*Math.exp(-Math.abs((bay+6)*.126-restored)*8.);
          }
        }
      }
      pixels.setColorAt(i, color.multiplyScalar(level));
    });
    pixels.instanceColor.needsUpdate = true;
  };
}

export async function rackRow(group, worn, compact) {
  const f = fabricate(group);
  const random = seeded(450);
  f.enamel.roughnessMap = worn;
  f.metal.roughnessMap = worn;
  const inserts = await createInserts({compact});
  const leds = [];
  for (const bay of bays) {
    const x = .8*bay+.4;
    const kind = [-5,-1,4,8].includes(bay) ? 1 : [-4,2,6,9].includes(bay) ? 2 : 0;
    const finish = bay % 4 === 0 ? 0xb0b9ba : bay % 3 === 0 ? 0xdadbd7 : 0xcbd2d2;
    f.box(x,.072,-.54,.777,.144,1.032,0x15232c,f.matte);
    f.body(x,1.15,-.588,.793,2.097,1.065,finish);
    f.box(x,1.10,-.026,.681,1.956,.063,0x0b141c,f.matte);
    f.panel(x,1.11,.008,.627,U*42,inserts[kind]);
    for (const sign of [-1,1]) {
      f.body(x+sign*.356,1.1,-.014,.063,2.11,.093,finish);
      f.box(x+sign*.32,1.10,.021,.009,1.96,.017,0x121b21,f.matte);
      for (const y of [.21,1.08,1.95]) f.box(x+sign*.356,y,.037,.034,.077,.025,steel,f.metal);
    }
    f.box(x,2.119,-.032,.784,.142,.112,finish);
    f.box(x,2.054,.032,.647,.012,.017,0x4b5b62);
    f.body(x,.134,.008,.737,.092,.072,0x223540);
    f.box(x,.11,.045,.718,.013,.01,0x86bebe);
    for (let row = 0; row < 21; row++) {
      const y = .206+row*U*2;
      f.box(x,y-.026,.015,.569,.009,.024,0x111c24,f.matte);
      if (row%5 === 2) f.box(x+.003,y+.041,.024,.53,.009,.027,steel,f.metal);
      for(let i=0; i<3; i++) leds.push({x:x-.25+i*.211,y:y+.022,bay});
    }
    for (let i = 0; i < 3; i++) leds.push({x:x-.332,y:.496+i*.575,bay,section:'rail'});
    f.box(x+.309,1.09,.057,.023,.203,.061,0x4c606b,f.metal);
    for (const y of [.997,1.18]) f.box(x+.309,y,.055,.035,.016,.08,boot);
    f.box(x,2.196,-.54,.59,.025,.358,0x384752);
    for (let i = 0; i < 16; i++) f.box(x-.271+i*.036,2.211,-.54,.014,.006,.31,boot,f.matte);
    f.box(x,2.204,-.159,.695,.014,.159,0x889496);
    for (let j=0;j<12;j++) f.box(x-.286+j*.052,2.215,-.159,.029,.01,.128,0x34454a);
    if (kind === 1) patched(f,x,random);
    if (kind === 2) plumbing(f,x,bay);
    drops(f,x,bay);
  }
  for (const [left,width] of [[-4.8,7.2],[3.2,4.8]]) {
    wireway(f,left,width);
    const x = left + width + .002;
    f.box(x,1.138,-.553,.018,1.98,.967,0xb9c4c4);
    for (let j=0;j<9;j++) f.box(x+.016,.282+j*.033,-.56,.021,.012,.757,0x34474e);
    const sign = new MeshStandardMaterial({map:stencil('B / 01','#203542','#ecede3',256,108)});
    f.panel(x+.018,1.7,-.494,.64,.304,sign,Math.PI/2);
    f.box(left+width*.5,.033,.078,width,.066,.096,0xe6ae40);
  }
  f.panel(1.6,2.12,.031,12.8,.127,bayNumbers());
  const plate = new MeshStandardMaterial({map:stencil('KEEP CLEAR    //    B','#202e34','#c2c8bf',1024,104)});
  for (const x of [-3.05,.95,4.97]) f.panel(x,.003,2.66,1.23,.148,plate,onFloor);
  f.finish();
  return indicators(group,leds,random);
}
