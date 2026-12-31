import {
  BoxGeometry, BufferGeometry, Color, DataTexture, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh,
  LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import { bays } from './hall.mjs';
import { createDressing } from './dressing.mjs';
import { liveBays } from './loom.mjs';
import { supplyBays } from './lighting-layout.mjs';
import { fabricate, painted, seeded, stencil } from './fabrication.mjs';
import { couplers, lampCenters } from './mill.mjs';
import { gridDown, returnAge, supplyLevel } from './squall.mjs';

const crown = 2.04345;
const railX = .335;
const steel = 0xaab2b5;
const boot = 0x141e26;
const sheath = 0x1c2930;
const ivory = 0xf6f5e9;
const saffron = 0xffbf37;
const stock = [
  { code:'CPU', shell:0xeff1e9, fold:0x99afb7, key:0x28bba6 },
  { code:'NET', shell:0xe1eced, fold:0x386878, key:saffron },
  { code:'CHW', shell:ivory, fold:0x87baba, key:0x168e98 },
];
const onFloor = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

function family(bay) {
  if ([-5,-1,4,8].includes(bay)) return 1;
  if ([-4,2,6,9].includes(bay)) return 2;
  return 0;
}

function bayNumbers() {
  const plate = painted(4096, 128, c => {
    for (const bay of bays) {
      const x = (bay + 6) * 256;
      const {code,key} = stock[family(bay)];
      c.fillStyle = '#152531';
      c.fillRect(x + 33, 4, 190, 120);
      c.fillStyle = '#f9f9eb';
      c.fillRect(x + 151, 9, 70, 110);
      c.font = 'bold 105px ui-monospace, monospace';
      c.fillText('B' + String(bay + 7).padStart(2, '0'), x + 53, 101, 86);
      c.fillStyle = '#152531';
      c.font = 'bold 58px ui-monospace, monospace';
      c.fillText(code, x + 160, 78, 52);
      c.fillStyle = new Color(key).getStyle();
      c.fillRect(x + 159, 89, 54, 16);
      c.fillStyle = bay < 3 ? '#62d4c0' : '#fdba40';
      c.fillRect(x + 39, 17, 6, 94);
      for (const u of [35,216]) for (const v of [12,106]) {
        c.fillStyle = '#899da1';
        c.fillRect(x + u, v, 3, 10);
        c.fillStyle = '#30434b';
        c.fillRect(x + u, v + 4, 3, 2);
      }
    }
  });
  return new MeshStandardMaterial({map:plate, alphaTest:.5, roughness:.44, emissive:0x35434a, emissiveMap:plate});
}

// One folded sheet per family. Coordinates on the stamp are millimetres
// from top left; the gaps reveal the dark liner, not a printed black line.
function trays(group, material, kind) {
  const pitch = 88.9, height = pitch*21;
  const position = [], uv = [], color = [], indices = [];
  const random = seeded(410 + kind);
  const lamps = lampCenters(kind);
  function fit(x, bay, leds) {
    const left = x - .3135;
    function strip(a, b, top, bottom, z0, z1, tone, offset = 0) {
      const n = position.length / 3;
      for (const [t,z] of [[top,z0],[bottom,z1]]) {
        for (const s of [a,b]) {
          position.push(left + s*.001, crown - t*.001, z);
          uv.push(s/627, 1-(t+offset)/height);
          color.push(tone, tone, tone);
        }
      }
      indices.push(n,n+2,n+1, n+1,n+2,n+3);
    }
    for (const a of [0,601]) strip(a,a+26,0,height,.014,.014,1);
    // Keep the original bottom-up lamp order for the seeded blink pattern.
    for (let i = 20; i >= 0; i--) {
      const y = i*pitch;
      const depth = .008 + random()*.003;
      const tone = .87 + random()*.31;
      const lip = depth - .0006 - random()*.0012;
      const fold = y + (kind === 2 ? 73 : 76);
      const hem = kind === 2 ? .018 : lip;
      strip(27,600,y+1,y+4,-.008,lip,.36);
      strip(27,600,y+4,y+7,lip,depth,tone);
      if (kind === 0) {
        // Swap compute cassettes without moving U marks or serial numbers.
        const offset = (Math.floor(random()*21) - i)*pitch;
        strip(27,82,y+7,fold,depth,depth,tone);
        strip(82,510,y+7,fold,depth,depth,tone,offset);
        strip(510,600,y+7,fold,depth,depth,tone);
      } else strip(27,600,y+7,fold,depth,depth,tone);
      strip(27,600,fold,y+80,depth,hem,tone);
      strip(27,600,y+80,y+85,hem,-.008,.31);
      for (const u of lamps) leds.push({x:left+u*.001,y:crown-(y+37.5)*.001,z:depth+.0008,bay});
    }
  }
  function mount() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(position,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new Float32BufferAttribute(color,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry,material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { fit, mount };
}

// Keep the boots dark and let the exposed jacket chalk up unevenly.
// Tint the removable looms once, without splitting their colour batches.
function ageJackets(looms) {
  for (const {geometry,material} of looms.children) {
    const {position,color} = geometry.attributes;
    material.roughness = .4;
    for (let i = 0; i < position.count; i++) {
      const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
      if (Math.max(r,g,b)-Math.min(r,g,b) < .13) continue;
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const rub = .5 + .32*Math.sin(x*36+y*17-z*23) + .18*Math.sin(y*79-z*41);
      const gain = z > 0 && z < .057 ? .48 : .96 - .4*rub;
      const chalk = .088*rub*gain;
      color.setXYZ(i,r*gain+chalk,g*gain+chalk,b*gain+chalk*.82);
    }
  }
}

function plumbing(f, x, index) {
  const random = seeded(index+802);
  for (let j = 0; j < 2; j++) {
    const dir = j ? -1 : 1;
    const x0 = x + dir * .235;
    const color = j ? 0x248a92 : 0xba5035;
    f.pipe([x0,.21,.053],[x0,1.965,.053],.032,color,f.enamel);
    for (let k = 0; k < couplers.length; k++) {
      const y = .39 + k * .333;
      const tail = x+dir*.043, seat = crown-couplers[k]*.001;
      // Keep even the slacker bends behind the fan and valve service faces.
      const low = Math.min(y-.111,seat-.045)-random()*.043, out = .116+random()*.009;
      f.pipe([x0,y,.053],[x0,y,.088],.035,steel);
      f.pipe([x0,y,.088],[x0,y,.096],.028,0xd6aa66);
      f.pipe([x0,y,.096],[x0,y,.103],.021,color,f.enamel);
      f.pipe([tail,seat,.008],[tail,seat,.049],.021,steel);
      f.pipe([tail,seat,.049],[tail,seat,.063],.019,color,f.enamel);
      f.cable([[x0,y,.092],[x0,y-.003,out-.008],[x0-dir*.014,y-.025,out],
        [x0-dir*.052,low+.039,out],[x+dir*.126,low,out-.008],
        [tail+dir*.029,low+.006,out-.014],[tail,seat-.004,.074],[tail,seat,.044]],.0145,sheath,14);
      f.box(x0, y + .064, .05, .091, .032, .088, ivory);
      f.box(x0, y + .064, .095, .054, .019, .007, color);
    }
    f.box(x0,1.93,.076,.08,.08,.052, index % 2 ? 0xf3cc67 : 0xe2e5dc);
  }
}

function cabinet(f, x, kind) {
  const {shell, fold, key} = stock[kind];
  f.box(x,.072,-.54,.777,.144,1.032,boot,f.matte);
  f.body(x,1.15,-.588,.793,2.097,1.065,shell);
  f.box(x,1.10,-.036,.681,1.956,.054,0x080f15,f.matte);
  f.box(x,2.119,-.032,.784,.142,.112,shell,f.matte);
  f.box(x,2.054,.032,.647,.012,.017,fold);
  f.box(x,.133,.006,.784,.086,.072,shell,f.matte);
  f.box(x,.108,.042,.633,.032,.012,key);
  for (const side of [-1,1]) {
    // Fold the reveal back to the insert; leave all 42U and the service face clear.
    f.box(x+side*.359,1.111,-.016,.068,1.87,.096,shell,f.matte);
    f.box(x+side*.321,1.111,.017,.029,1.87,.007,fold,f.enamel,-side*.96);
    if (kind === 2) {
      f.box(x+side*.348,2.143,-.015,.094,.119,.124,saffron);
      f.box(x+side*.348,.134,.009,.094,.087,.083,saffron);
      f.box(x+side*.176,.144,.044,.108,.031,.008,boot,f.matte);
    } else if (kind === 1) {
      f.box(x+side*.25,2.232,-.079,.164,.081,.16,fold);
      // The patch fans pass behind the two open strain fingers, not through the uprights.
      for (const y of [.305,1.896]) {
        f.box(x+side*.351,y,.083,.016,.028,.108,boot,f.matte);
        f.box(x+side*.309,y,.139,.1,.023,.014,key);
      }
    }
  }
  f.box(x-railX,1.071,.029,.022,1.654,.008,boot,f.matte);
  const latch = x+.36;
  f.box(latch,.84,.035,.047,.232,.016,boot,f.matte);
  for (const y of [.755,.925]) f.box(latch,y,.061,.034,.029,.054,steel,f.metal);
  f.box(latch,.84,.087,.026,.171,.022,sheath,f.matte);
  f.box(latch,.756,.096,.026,.024,.011,key);
}

// A removable, vented guard over the fixed looms. The access slot stays
// open to the patch leads, and the end returns stand clear of the hoses.
export function serviceCovers(group) {
  const parts=[];
  for(const bay of bays) {
    if(liveBays.has(bay))continue;
    const x=bay*.8+.4,kind=family(bay),{shell,fold,key}=stock[kind];
    function plate(u,y,z,w,h,d,tint=shell,angle=0) {
      const matrix=new Matrix4().makeRotationX(angle).scale(new Vector3(w,h,d)).setPosition(x+u,y,z);
      parts.push({bay,matrix,tint});
    }
    for(const side of [-1,1]) {
      plate(.302*side,1.108,.114,.025,1.818,.127,fold);
      plate(.274*side,1.108,.18,.084,1.818,.022);
      plate(.234*side,1.108,.19,.008,1.797,.006,boot);
    }
    const slot=kind===1?.69:kind===2?.46:.31;
    const middle=kind===1?1.24:1.09;
    for(const side of [-1,1]) {
      const edge=side>0?2.014:.202,lip=middle+side*slot*.5;
      const solid=lip+side*.253;
      plate(0,(edge+solid)*.5,.176,.47,Math.abs(edge-solid),.021);
      for(let j=0;j<4;j++)plate(0,lip+side*(.037+j*.061),.179,.474,.044,.018,shell,-.48);
      plate(0,lip,.192,.468,.021,.026,fold);
    }
    plate(-.139,1.899,.189,.151,.071,.007,boot);
    plate(-.171,1.899,.194,.063,.034,.006,key);
    plate(.169,1.898,.19,.041,.093,.009,key);
    plate(.278,.96,.196,.05,.23,.024,boot);
    plate(.278,.971,.216,.027,.144,.023,steel);
    plate(.278,.881,.213,.024,.02,.012,key);
  }
  const skin=new MeshStandardMaterial({roughness:.49,metalness:.16});
  const covers=new InstancedMesh(new BoxGeometry(),skin,parts.length);
  covers.receiveShadow=covers.castShadow=true;
  group.add(covers);
  const color=new Color();
  covers.setColorAt(0,color);
  covers.count=0;
  let previous;
  return state=>{
    const jobs=state.sweep||state.hunt||state.echo||state.phase==='listen'?null:state.jobs;
    if(previous===jobs)return;
    previous=jobs;
    covers.count=0;
    if(!jobs)return;
    const open=new Set(jobs.map(([,bay])=>bay));
    for(const {bay,matrix,tint} of parts)if(!open.has(bay)){
      covers.setMatrixAt(covers.count,matrix);
      covers.setColorAt(covers.count++,color.setHex(tint));
    }
    covers.instanceMatrix.needsUpdate=true;
    covers.instanceColor.needsUpdate=true;
    covers.computeBoundingSphere();
  };
}

// The supply and return share a saddle under the basket. Land them on
// the front lip of the crown, clear of the fan deck and the rear looms.
function supplyPair(f, x, compact) {
  f.box(x,2.814,-.598,.524,.054,.132,boot,f.matte);
  for (const side of [-1,1]) {
    // Stagger the knees so the two hoses separate in the view down the aisle.
    const u=x+side*.196, lift=side*.06;
    const key=side<0 ? 0x26bca8 : saffron;
    f.box(u,2.208,-.03,.138,.038,.09,boot,f.matte);
    f.pipe([u,2.224,-.03],[u,2.328,-.03],.052,steel);
    f.pipe([u,2.255,-.03],[u,2.299,-.03],.059,key,f.enamel);
    f.box(u,2.769,-.598,.119,.053,.114,key);
    f.cable([[u,2.307,-.03],[u,2.38+lift,-.03],[u,2.466+lift,-.064],
      [u,2.506+lift,-.14],[u,2.576+lift,-.488],[u,2.616+lift,-.564],
      [u,2.702+lift,-.598],[u,2.774,-.598]],.041,sheath,compact ? 10 : 13);
  }
}

function wireway(f, left, width) {
  const center = left + width / 2;
  for (const z of [-.998,-.595]) {
    for (const y of [2.85,2.995]) f.box(center,y,z,width,.026,.024,steel,f.metal);
    if (left<0 && z===-.595) {
      f.box(center,2.893,z,width,.083,.03,saffron,f.matte);
      f.box(center,2.937,z,width,.012,.034,0xffdc80);
      for (let u=left+.32;u<left+width;u+=.8) f.box(u,2.915,-.579,.047,.165,.018,boot,f.matte);
    } else {
      for (let u = 0; u < width; u += .12) f.box(left+u,2.917,z,.014,.15,.014,0x687884,f.metal);
    }
  }
  const colors = [0xec9e25,0xcc761d,0x244e54,0x65b9b4,0x29789e,0x1a252c,0xb9c7ca,0x147c8a];
  for (let i = 0; i < 8; i++) {
    const z = -.96 + .046 * i;
    f.pipe([left,2.912,z],[left+width,2.912,z],.022,colors[i],f.matte);
    if (i%2) f.pipe([left,2.951,z-.023],[left+width,2.951,z-.023],.017,i<5?0xf3ab27:0x4299a4,f.matte);
  }
  for (const u of [left+.025,left+width-.025]) f.box(u,2.919,-.8,.054,.139,.419,0x354852);
  for (let u = left+.32; u < left+width; u += .8) {
    f.box(u,2.838,-.8,.05,.03,.428,boot);
    f.box(u,2.974,-.8,.031,.018,.385,boot);
  }
  for (let u=left+.1;u<left+width;u+=2.4) {
    f.box(u,2.405,-.938,.042,.91,.05,steel,f.metal);
    f.box(u,2.805,-.8,.068,.046,.5,0x59696e);
  }
}

// Each activity light has a different hold time. Brownouts shed the affected
// branch; a boot ripples out from the switches rather than flashing the hall.
function indicators(group, entries, rand) {
  const cover=new MeshBasicMaterial();
  cover.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 lensCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      lensCoord=vec3(uv*2.-1.,step(.1,length(instanceMatrix[1].xyz)));
    `);
    shader.fragmentShader='varying vec3 lensCoord;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 q=abs(lensCoord.xy);
      float rail=lensCoord.z;
      float r=length(vec2(max(0.,2.*q.x-1.),q.y));
      // Hot amber and red fill the lens; idle blue stays a thin filament.
      float edge=mix(r,q.x*(1.1-.38*smoothstep(.18,1.,outgoingLight.r)),rail);
      float aa=clamp(fwidth(edge),.035,.65);
      float core=1.-smoothstep(.6-aa,.93+aa,edge);
      float diode=.5+.5*cos(lensCoord.y*119.38);
      float ripple=(1.-smoothstep(.009,.065,fwidth(lensCoord.y)))*diode;
      float glare=exp(-9.*dot(lensCoord.xy,lensCoord.xy));
      outgoingLight=outgoingLight*(.12+core*(1.79+1.21*glare+rail*ripple));
      outgoingLight+=vec3(.041,.055,.067)*core*(1.-q.y);
      #include <opaque_fragment>
    `);
  };
  const pixels = new InstancedMesh(new PlaneGeometry(),cover,entries.length);
  const matrix = new Matrix4();
  const color = new Color();
  const white = new Color(0x9ddcff);
  const field=new Uint8Array(16*7*4);
  const light=new DataTexture(field,16,7);
  light.minFilter=light.magFilter=LinearFilter;
  const lamps = entries.map(({x,y,z,bay,section}, i) => {
    const long = section === 'rail';
    matrix.makeScale(long ? .018 : .014, long ? .47 : .007, 1);
    matrix.setPosition(x,y,z);
    pixels.setMatrixAt(i, matrix);
    pixels.setColorAt(i, color.setHex(0x62ffe1));
    return {
      bay, section, y, address:4*(bay+6+16*Math.max(0,Math.min(6,Math.floor((y-.17)/.267)))),
      offset: rand()*20, period: .23+rand()*.91,
      tint: new Color(long ? 0x297fd1 : rand()<.18 ? 0xffaf42 : rand()<.46 ? 0x3595ff : 0x48f59e),
    };
  });
  pixels.instanceColor.setUsage(DynamicDrawUsage);
  pixels.frustumCulled = false;
  group.add(pixels);
  let last = -1, previous;
  function update(state, job, time, restored, circuit) {
    const cut=gridDown(state.plant);
    const key=[state.phase,job.bay,state.step,state.plant?.alert,state.plant?.load,state.plant?.trip,cut,
      state.grid?.event,state.storm?.live.join('')].join('/');
    if (key===previous && time-last<.075 && time>=last && !state.reduced&&!state.replaying&&state.phase!=='clear')return;
    previous=key;
    last = time;
    const fixed = state.aisle?!state.aisle.tickets[job.type]||state.aisle.tickets[job.type].done:
      state.phase === 'clear' || state.phase === 'done' || state.phase === 'hunt';
    const power = job.type === 'power'&&state.phase!=='listen';
    const suppressed = job.type === 'fire' && (state.step || fixed);
    const t = state.reduced ? 0 : time;
    const rising=returnAge(state,time);
    const output=state.plant&&supplyLevel(state.plant);
    field.fill(0);
    lamps.forEach(({bay,offset,period,tint,section,y,address}, i) => {
      const id = bay === job.bay;
      const branch = power && Math.abs(bay-job.bay) < 3;
      const booting = fixed && restored < .23 + Math.abs(bay-job.bay)*.085 + offset*.007;
      const rail = section === 'rail';
      let level = rail ? 1.05 : (t + offset) % period < period*.21 ? .048 : offset<6?.08:1.21+(offset-6)*.22;
      color.copy(tint);
      if (branch && (booting || !fixed && !state.step)) level = .018;
      if (id && !fixed && !circuit) {
        if (!rail && (power || suppressed)) level = .01;
        if (rail) {
          const water=job.type==='coolant';
          const signal=water?0x09d8dc:power?0x638dff:job.type==='thermal'?0xff5114:0xff1c0a;
          color.setHex(state.step ? 0xffae32 : signal);
          // Sequence the three lenses down the wet line and up a hot bank.
          level=state.reduced?1.8:1.6+1.17*Math.sin(5*t+(water?1:-1)*y*3.64);
        }
      }
      if (id && fixed && !booting && restored < 1.4) {
        color.setHex(0x85ffe2);
        level = 1.8;
      }
      if(state.plant) {
        const p=state.plant;
        const n=bay===state.jobs[0][1]?0:bay===state.jobs[1][1]?1:bay===state.jobs[2][1]?2:-1;
        const site=p.sites[n];
        color.copy(tint);
        level=rail?1.05:((t+offset)%period<period*.21?.048:offset<6?.08:1.21+(offset-6)*.22);
        level*=!p.trip&&!p.sites[2].step&&bay>=1&&bay<=4?.09:output;
        if(!p.trip&&rising>=0&&rising<2.9) {
          const age=rising-(bay+6)*.15;
          if(age<.52)level*=age<0?.32:1+1.43*Math.exp(-age*9);
        }
        if(rail&&site&&!p.trip) {
          color.setHex(site.done?0x61e4ae:site.step?0xffba52:0xff4628);
          level=site.done?1.3:1.95+.56*Math.sin(3.4*t+bay);
        }else if(rail&&p.alert){
          color.setHex(p.alert>=3?0xff371c:0xff9619);
          level=.46+.46*p.alert;
        }
      } else if(state.storm) {
        const s=state.storm;
        const bank=bay<-1?0:bay<5?1:2;
        const live=s.live[bank];
        const elapsed=4-s.remaining;
        const wave=state.reduced||s.phase!=='recovery'?0:Math.exp(-Math.abs((bay+6)*.174-elapsed)*7);
        if(rail)color.setHex(!live?0xff5832:s.power<.5?0xffb946:0x6cd4e5);
        level=live?level*(.84+.27*s.power)+wave*3.2:rail?.33:.002;
      } else if(circuit) {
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
      const scale=rail?45:8.2;
      field[address]=Math.min(255,field[address]+Math.round(scale*color.r));
      field[address+1]=Math.min(255,field[address+1]+Math.round(scale*color.g));
      field[address+2]=Math.min(255,field[address+2]+Math.round(scale*color.b));
      if(!rail)field[address+3]=Math.min(255,field[address+3]+Math.round(13*level));
    });
    pixels.instanceColor.needsUpdate = true;
    light.needsUpdate=true;
  }
  return {update,light};
}

export function rackRow(group, worn, compact, inserts) {
  const f = fabricate(group);
  f.enamel.roughnessMap = worn;
  f.metal.roughnessMap = worn;
  const looms = new Group();
  group.add(looms);
  const dressing = createDressing(looms,f,compact,onFloor);
  const sheets = inserts.map((material,kind) => trays(group,material,kind));
  const leds = [];
  for (const bay of bays) {
    const x = .8*bay+.4;
    const kind = family(bay);
    cabinet(f,x,kind);
    sheets[kind].fit(x,bay,leds);
    for (let i = 0; i < 3; i++) leds.push({x:x-railX,y:.496+i*.575,z:.034,bay,section:'rail'});
    dressing.fit(x,bay,kind);
    if (kind === 2) plumbing(f,x,bay);
    if (supplyBays.includes(bay)) supplyPair(f,x,compact);
  }
  const sign = new MeshStandardMaterial({map:stencil('B / 01','#203542','#ecede3',256,108)});
  for (const [left,width] of [[-4.8,7.2],[3.2,4.8]]) {
    wireway(f,left,width);
    const x = left + width + .002;
    f.box(x,1.138,-.553,.018,1.98,.967,ivory,f.matte);
    for (let j=0;j<9;j++) f.box(x+.016,.282+j*.033,-.56,.021,.012,.757,0x34474e);
    f.panel(x+.018,1.7,-.494,.64,.304,sign,Math.PI/2);
    const mid = left + width*.5;
    f.box(mid,.033,.078,width,.066,.096,boot,f.matte);
    f.box(mid,.044,.078,width-.004,.053,.102,saffron,f.matte);
    f.box(mid,.062,.126,width-.006,.013,.01,0xffe38b);
  }
  f.panel(1.6,2.12,.031,12.8,.127,bayNumbers());
  const plate = new MeshStandardMaterial({map:stencil('KEEP CLEAR    //    B','#202e34','#c2c8bf',1024,104)});
  for (const x of [-3.05,.95,4.97]) f.panel(x,.003,2.66,1.23,.148,plate,onFloor);
  f.finish();
  for (const sheet of sheets) sheet.mount();
  const updatePatches = dressing.finish();
  ageJackets(looms);
  const covers=serviceCovers(group);
  const lamps = indicators(group,leds,seeded(450));
  return {
    light:lamps.light,
    returnPower:1,
    update(state, job, time, restored, circuit) {
      const {plant,storm,grid}=state;
      this.returnPower=plant?supplyLevel(plant):storm?storm.power:grid?grid.banks/3:1;
      updatePatches(state.sweep||state.phase==='listen'?null:state.jobs);
      covers(state);
      lamps.update(state,job,time,restored,circuit);
    },
  };
}
