import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './fabrication.mjs';
import { finishes, pressureAngle, stampUV } from './faceplates.mjs';
import { instrumentGlass } from './crystal.mjs';
import { createPlume, fireOutput } from './plume.mjs';
import { bank, createRippleReader, createRipples } from './ripples.mjs';
import { createJet } from './jet.mjs';
import { jetContacts } from './deflection.mjs';
import { pumpSpeed, sites } from './cascade.mjs';
import { collarStroke, valveStroke, valveSweep } from './drive.mjs';
import { poolRadius, shoreline, ticketRadius } from './spill.mjs';

const tau = Math.PI * 2;
const { sin, cos, sqrt } = Math;
const ramp = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const steel = 0xc7d1d3, nickel = 0x91a2ab, copper = 0xdf9f54, black = 0x101b20;
const enamel = 0x49606e, rubber = 0x25323a, white = 0xe6eae0, blue = 0x0aafac;
const yellow = 0xffb51a, red = 0xf0391c, good = 0x50ffcd, bad = 0xff3215;

function mount(parent, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

// Each mechanically rigid assembly stays one draw, including its trim and ink.
class Assembly {
  pieces = [];

  add(geometry, paint, x, y, z, tile) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    const color = new THREE.Color(paint);
    const tint = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < tint.count; i++) tint.setXYZ(i, color.r, color.g, color.b);
    if (!g.attributes.uv1) {
      const metal = paint === steel || paint === nickel || paint === copper;
      const finish = paint === steel ? 4 : metal ? 2 : paint === 0xffffff ? 3 :
        paint === rubber || paint === black ? 0 : 1;
      stampUV(g, tile ?? (metal ? 'alloy' : 'paint'), finish);
    }
    g.setAttribute('color', tint);
    this.pieces.push(g);
  }

  box(color, x, y, z, w, h, d, bevel = 0, roll = 0, tile) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d);
    this.add(g.rotateZ(roll), color, x, y, z, tile);
  }

  label(name, x, y, z, w, h) {
    this.add(new THREE.PlaneGeometry(w, h), 0xffffff, x, y, z, name);
  }

  cylinder(color, x, y, z, r, d, sides = 24, upright = false) {
    const g = new THREE.CylinderGeometry(r, r, d, sides);
    this.add(upright ? g : g.rotateX(tau / 4), color, x, y, z);
  }

  turned(color, x, y, z, profile, sides = 32) {
    const points = profile.map(([radius, depth]) => new THREE.Vector2(radius, depth));
    this.add(new THREE.LatheGeometry(points, sides).rotateX(tau/4), color, x, y, z);
  }

  disc(tile, x, y, z, r, sides, roll = 0) {
    this.add(new THREE.CircleGeometry(r, sides).rotateZ(roll), 0xffffff, x, y, z, tile);
  }

  ring(color, x, y, z, r, section, sides = 40, segments = 6) {
    this.add(new THREE.TorusGeometry(r, section, segments, sides), color, x, y, z);
  }

  hose(color, radius, points, sides = 8) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(path, points.length * 3, radius, sides), color, 0, 0, 0);
  }

  bolt(x, y, z, r = .015) {
    this.turned(black,x,y,z,[[r*1.16,-r*.22],[r*.72,r*.16]],12);
    this.turned(steel,x,y,z,[[r*.83,r*.1],[r*.83,r*.26],[r*.7,r*.4]],12);
    this.disc('screw',x,y,z+r*.4,r*.705,12, x*4+y*11);
  }

  bolts(w, h, z, y = 0, r) {
    for (const x of [-w,w]) for (const dy of [-h,h]) this.bolt(x, y+dy, z, r);
  }

  build(parent, material, ...position) {
    const mesh = new THREE.Mesh(mergeGeometries(this.pieces), material);
    mesh.receiveShadow = true;
    return mount(parent, mesh, ...position);
  }
}

function lamp(parent, kit, x, y, z, width, height) {
  const material = new THREE.MeshBasicMaterial({ toneMapped:false, map:kit.finish.map });
  const lens = new THREE.BoxGeometry(width, height, .006);
  stampUV(lens,'lens',3);
  mount(parent, new THREE.Mesh(lens, material), x, y, z);
  return material.color;
}

// Bake the final pose once when a bay enters history. Animated parts such as
// the rotor are added after this snapshot and remain live in the background.
function parkable(parent, finish) {
  const parts = parent.children.slice();
  let parked;
  return archive => {
    if (archive && !parked) {
      const batch = new Assembly();
      for (const mesh of parts) {
        mesh.updateMatrix();
        const g = mesh.geometry.clone().applyMatrix4(mesh.matrix);
        if (mesh.material === finish) batch.pieces.push(g);
        else batch.add(g, mesh.material.color.clone().multiplyScalar(2), 0, 0, 0);
      }
      parked = batch.build(parent, finish);
    }
    if (parked) {
      parked.visible = archive;
      for (const mesh of parts) mesh.visible = !archive;
    }
  };
}

// Tileable, prefiltered turbulence. R/G are independent flows, B is finer
// breakup and A is grit. No random numbers or texture uploads during playback.
function turbulence() {
  const random = seeded(9231);
  const n = 128;
  const bytes = new Uint8Array(n * n * 4);
  const noise = new Float32Array(n * n);
  for (let i = 0; i < noise.length; i++) noise[i] = random();
  function octave(x, y, scale) {
    const u = x / scale, v = y / scale, m = n / scale - 1;
    const i = Math.floor(u), j = Math.floor(v);
    const dx = ramp(0, 1, u - i), dy = ramp(0, 1, v - j);
    const row = (j & m) * n, next = ((j + 1) & m) * n, k = (i + 1) & m;
    return (noise[row + i] * (1 - dx) + noise[row + k] * dx) * (1 - dy)
      + (noise[next + i] * (1 - dx) + noise[next + k] * dx) * dy;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const fine = .58 * octave(x, y, 4) + .28 * octave(x, y, 2) + .14 * random();
    bytes[i] = 255 * (.52 * octave(x, y, 16) + .27 * octave(x, y, 8) + .21 * fine);
    bytes[i + 1] = 255 * (.53 * octave(y, n - x, 16) + .28 * octave(y, n - x, 8) + .19 * fine);
    bytes[i + 2] = 255 * fine;
    bytes[i + 3] = 255 * random();
  }
  const map = new THREE.DataTexture(bytes, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const output = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function film(parent, kit, w, h, x, y, z, fragmentShader, floor = false) {
  const material = new THREE.ShaderMaterial({
    depthWrite: false, transparent: true,
    uniforms: { ...kit.flow, strength: { value: 1 }, wear: { value: 0 } },
    vertexShader: `
      varying vec2 p;
      varying vec3 world;
      void main(){
        p = uv * 2. - 1.;
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec3 world;
      uniform sampler2D field;
      uniform float clock, strength, wear;
    ` + fragmentShader + output,
  });
  const mesh = mount(parent, new THREE.Mesh(new THREE.PlaneGeometry(w, h), material), x, y, z);
  if (floor) mesh.rotation.x = -tau / 4;
  mesh.renderOrder = 1;
  return mesh;
}

// Projected velocity trails and rolling debris are instanced by family.
function particles(parent, flow, capacity, vertex, fragment, order, additive = false) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.attributes.position);
  function stream(name) {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geometry.setAttribute(name, attr.setUsage(THREE.DynamicDrawUsage));
    return attr;
  }
  const center = stream('center'), shape = stream('shape'), paint = stream('paint');
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: flow,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `
      attribute vec4 center, shape, paint;
      uniform float clock;
      varying vec2 p;
      varying vec4 tint;
      varying float seed;
      void main() {
        p = position.xy;
        seed = shape.w;
        tint = paint;
        vec4 point = modelViewMatrix * vec4(center.xyz, 1.);
        ${vertex}
        gl_Position = projectionMatrix * point;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec4 tint;
      varying float seed;
      uniform sampler2D field;
      uniform float clock;
    ` + fragment + output,
  });
  const mesh = mount(parent, new THREE.Mesh(geometry, material));
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  let count = 0;
  return {
    emit(x, y, z, radius, a, b, c, seed, color, alpha) {
      if (count >= capacity || alpha <= 0 || radius <= 0) return;
      center.setXYZW(count, x, y, z, radius);
      shape.setXYZW(count, a, b, c, seed);
      paint.setXYZW(count, color[0], color[1], color[2], alpha);
      count++;
    },
    flush() {
      mesh.visible = count > 0;
      geometry.instanceCount = count;
      if (count) center.needsUpdate = shape.needsUpdate = paint.needsUpdate = true;
      count = 0;
    },
  };
}

const trail = `
  vec2 motion = (modelViewMatrix * vec4(shape.xyz, 0.)).xy;
  float d = length(motion);
  vec2 axis = d > .00001 ? motion / d : vec2(0., 1.);
  point.xy += vec2(axis.y, -axis.x) * center.w * p.x + axis * (d + center.w) * p.y;
`;

// A camera-facing confirmation light would cut across the hub at visor range.
const tracer = `
  if (seed < 0.) {
    point.xyz += mat3(modelViewMatrix) * vec3(p * center.w, 0.);
    tint.a *= .31;
  } else { ${trail} }
`;

const tumble = `
  float s = sin(shape.y), c = cos(shape.y);
  point.xy += mat2(c,s,-s,c) * vec2(p.x,p.y * shape.x) * center.w;
  tint.rgb *= .46 + .78*shape.z;
`;

const flake = `
  void main() {
    vec3 grain=texture2D(field,p*vec2(.09,.18)+seed).rgb;
    vec2 bent=vec2(p.x,p.y+(p.x*p.x-.29)*(seed-.5));
    float edge=length(bent*vec2(.84,1.04))+.71*(grain.b-.5);
    float aa=clamp(fwidth(edge),.07,.66);
    float cover=1.-smoothstep(.67-aa,.81+aa,edge);
    gl_FragColor=vec4(tint.rgb*(.41+1.16*grain.g+.39*p.y),cover*tint.a);
`;

const spark = `
  void main() {
    float r = max(0., 1. - dot(p,p));
    gl_FragColor = vec4(tint.rgb, tint.a * r * r);
`;

const drop = `
  void main() {
    float r = dot(p,p);
    float z=sqrt(max(0.,1.-r));
    float light=dot(vec3(p,z),vec3(-.36,.54,.76));
    float fresnel=.0204+.9796*pow(1.-z,5.);
    float glint=smoothstep(.923,.997,light);
    float lower=exp(-14.*dot(p-vec2(.14,-.56),p-vec2(.14,-.56)));
    vec3 water=tint.rgb*(.28+.41*lower+.23*z)+vec3(1.44,1.66,1.84)*(glint+.31*lower+.51*fresnel);
    float aa=clamp(fwidth(r),.025,.74);
    gl_FragColor=vec4(water,tint.a*(.48+.42*glint+.38*fresnel)*(1.-smoothstep(1.-aa,1.,r)));
`;

const spill = `
  uniform sampler2D ripples;
  #ifdef FLOOR_REFLECTION
    uniform mat4 mirrorPose;
    uniform sampler2D mirrorImage;
  #endif
  // Match tileMap's 11 x 4 rounded slots in the rack-side 600 mm panel.
  float drainGap(vec2 pos) {
    vec2 tile = mod(pos,vec2(1.2,4.8));
    vec2 pitch = vec2(.05,.136);
    vec2 offset = tile-vec2(.05,.096);
    vec2 slot = pitch*clamp(floor(offset/pitch+.5),vec2(0.),vec2(10.,3.));
    return length(max(abs(offset-slot)-vec2(.005,.051),vec2(0.)))-.005;
  }
  void main() {
    vec2 q = p * vec2(1.08,-.7);
    vec4 n = texture2D(field, q * .72 + .42);
    vec2 d = q + (n.rg - .5) * .34;
    float bank = min(length(d * vec2(.75,1.)), length((d+vec2(.45,-.02))*vec2(.66,1.))+.20);
    bank = min(bank, length((d-vec2(.5,.08))*vec2(.85,1.))+.21);
    bank += .083 * (n.b-.5) + .008 * n.a;
    vec2 cell = q * 8.5;
    vec4 jitter = textureLod(field, (floor(cell)*17.+.5)/128., 0.);
    vec2 seed = fract(cell) - .5 + (jitter.rg-.5)*.78;
    float bead = .021 * smoothstep(.65,1.,jitter.a) - length(seed)/8.5;
    float edge = .46 - bank - .13*wear;
    if (bank < .82 && jitter.a > .69) edge = max(edge, bead);
    float aa = clamp(fwidth(bank),.0015,.015);
    float mask = smoothstep(-aa,aa,edge);
    mask *= 1.-smoothstep(.86,.99,max(abs(p.x),abs(p.y)));
    vec3 eye = normalize(cameraPosition-world);
    // Project the 7 mm film back to the floor so the cuts stay registered
    // with the plate even in the low, oblique aisle view.
    float gap = drainGap(world.xz-eye.xz*world.y/max(.04,eye.y));
    float lip = clamp(.6*fwidth(gap),.001,.009);
    mask *= smoothstep(-lip,lip,gap-.001);
    vec2 rimNormal = vec2(dFdx(edge),dFdy(edge));
    vec2 wind = texture2D(field,q*1.15+vec2(clock*.044,0.)).rg-.5;
    if (mask < .001) discard;
    vec2 surface = (texture2D(ripples,.5+q/vec2(2.16,1.4)).rg*255.-128.)/512.;
    vec2 slope = surface + wind * (.008+.017*strength);
    float rim = 1. - smoothstep(.0005,.005+aa,abs(edge-.005));
    float meniscus = rim * smoothstep(.36,.74,n.g+.24*(n.b-.5));
    slope += .088*meniscus*normalize(q+vec2(.001));
    vec3 normal = normalize(vec3(slope.x, 1., slope.y));
    // Air / coolant, IOR 1.33. Separate absorption in the film from the
    // reflected hall: a nearly vertical view should see the tile underneath.
    float fresnel = .0204+.9796*pow(1.-clamp(dot(normal,eye),0.,1.),5.);
    vec3 reflection;
    #ifdef FLOOR_REFLECTION
      vec2 offset = world.xz + .46*slope;
      vec4 projected = mirrorPose * vec4(offset.x,-offset.y,0.,1.);
      vec2 uv = projected.xy / max(.001,projected.w);
      vec3 hall = textureLod(mirrorImage,clamp(uv,.001,.999),.13+length(slope)*2.).rgb;
      reflection = hall*vec3(.85,.965,1.);
    #else
      vec3 reflected = reflect(-eye, normal);
      float panel = pow(abs(cos(reflected.x*7. + reflected.z*4.)), 92.);
      reflection = vec3(.14,.19,.22)*(panel+fresnel);
    #endif
    float crest = smoothstep(.013,.074,length(surface));
    float sheen = crest*(.31+.69*smoothstep(-.026,.043,dot(surface,vec2(-.45,.89))));
    float glint = meniscus * smoothstep(-.4,.88,rimNormal.y/max(.0001,length(rimNormal)));
    float depth = smoothstep(.0,.26,edge)*(.72+.28*n.r);
    float opacity = mix(.37+.17*depth+.16*rim+.15*crest,1.,fresnel);
    float drained = smoothstep(.14,1.29,wear);
    vec3 coolant = mix(vec3(.016,.125,.151),vec3(.006,.394,.358),depth);
    coolant=mix(coolant,vec3(.038,.066,.077),drained);
    vec3 liquid = mix(coolant,reflection,fresnel/opacity);
    liquid *= .54+.46*smoothstep(0.,aa+.01,edge);
    liquid += vec3(.68,.97,1.)*(glint*.74+sheen*.55+rim*mix(.26,.05,drained));
    gl_FragColor = vec4(liquid,mask*(1.-clamp(wear,0.,1.)*.5)*min(.94,opacity));
`;

const cyan = [.061,.58,.61], foam = [.54,.89,1.03];
const gravity = 9.81;
const flight = (h, vy) => (vy + sqrt(vy * vy + 2 * gravity * h)) / gravity;

// The two pivot lugs of each boot touch down separately as the sole rolls.
// Follow the rubber, not the pelvis or the wetness carried out of the spill.
function wetSteps(scene) {
  const crew = scene.parent?.getObjectByName('Technician') ?? scene;
  const partner=scene.parent?.getObjectByName('Relay lead');
  const lugs = [crew,partner].flatMap(actor=>(actor?.getObjectsByProperty('name','Boot')??[]).flatMap(boot =>
    [-.063,.189].map(offset => ({ boot, offset, point:new THREE.Vector3(), remote:actor===partner }))));
  const local = new THREE.Matrix4(), contacts = [];
  let lastStep;
  return (state, dt, reset) => {
    contacts.length = 0;
    if (state.reduced || state.frozen || state.inspect != null || state.station != null) {
      for (const lug of lugs) lug.down = undefined;
      lastStep = undefined;
      return contacts;
    }
    if (!reset && !dt) return contacts;
    scene.updateWorldMatrix(true,false);
    local.copy(scene.matrixWorld).invert();
    for (const lug of lugs) {
      if(lug.remote&&!state.partner){lug.down=undefined;continue}
      const {boot,offset,point,down} = lug;
      const {x,y,z} = point;
      boot.localToWorld(point.set(0,0,offset)).applyMatrix4(local);
      lug.down = Math.abs(point.y) < (down ? .018 : .011);
      if (reset || down == null || !down && !lug.down) continue;
      const dx = point.x-x, dz = point.z-z, distance = Math.hypot(dx,dz);
      if (distance > .42) continue; // A cut, not a scrape.
      const speed = distance/dt;
      const plant = !down;
      if (!plant && speed < .015) continue;
      // Clip the sweep to the submerged section of a landing or lift.
      const submerged = .011-Math.min(Math.abs(y),Math.abs(point.y));
      const slide = down && lug.down ? 1 : THREE.MathUtils.clamp(submerged/Math.abs(point.y-y),0,1);
      const fling = Math.min(.24,.53/Math.max(.01,speed))/dt;
      const plantForce = .59+Math.min(1.16,1.27*Math.abs(y-point.y)/dt+.13*speed);
      const release = !lug.down && speed>.12 ? Math.min(.47,.38*speed) : 0;
      contacts.push({
        x:lug.down ? point.x : x+dx*slide, z:lug.down ? point.z : z+dz*slide,
        dx:dx*slide, dz:dz*slide, vx:dx*fling, vz:dz*fling,
        amount:plant ? plantForce : release,
      });
    }
    const p=state.patrol, step=p?Math.floor(p.distance/.68):-1;
    if (!reset && p && step>0 && step!==lastStep && p.speed>.1) {
      const side=step%2?.11:-.11;
      contacts.push({x:p.x+side*cos(p.yaw)+.15*p.vx,z:p.z+side*sin(p.yaw)+.15*p.vz,
        amount:.92,vx:.2*p.vx,vz:.2*p.vz});
    }
    lastStep=step;
    return contacts;
  };
}

function splash(kit, hit, t, previous, strike) {
  const age = t-hit.time;
  const force = sqrt(hit.amount);
  const count = Math.min(18,Math.ceil(14*hit.amount));
  for (let i=0; i<count; i++) {
    const { a, b, c, d } = kit.seeds[i];
    const vy = (.38+.66*c)*force, flight = 2*vy/gravity;
    const landed = age >= flight;
    if (landed && (!strike || c<.72 || previous-hit.time>=flight)) continue;
    const ux = cos(a*tau), uz = sin(a*tau);
    const speed = (.19+.57*b)*force;
    const vx = hit.vx+speed*ux, vz = hit.vz+speed*uz;
    const dt = Math.min(age,flight), radius = .04+.034*d;
    const x = hit.x+ux*radius+vx*dt, z = hit.z+uz*radius+vz*dt;
    // The larger beads kick the film once, where their arcs actually end.
    if (landed) strike(x,z,.19*force);
    else kit.drops.emit(x,.009+age*(vy-.5*gravity*age),z,(.0025+.004*c)*force,
      .005*vx,.005*(vy-gravity*age),.005*vz,0,foam,.76*force);
  }
}

function spray(drops, x, t, impact, seeds, landing, jet) {
  for (let i = 44; i < seeds.length; i++) {
    const { a, b, c, d } = seeds[i];
    const rebound = i >= 160;
    let vx, vy, vz, age, size, sx = x, y = .46, z = .21;
    let pressure=impact.speed;
    if (rebound) {
      if(jet.stop<impact.age)continue;
      sx += landing.x;
      z = landing.y;
      y = .009;
      vx = cos(tau * a) * (.28 + b);
      vz = sin(tau * a) * (.28 + b);
      vy = .35 + .93 * c;
      age = (t * gravity / (2 * vy) + d) % 1 * 2 * vy / gravity;
      size = .002 + b * .004;
    } else {
      const spread = .22 + .52 * d;
      age = (t * (2.56 + a * .6) + d) % 1 * impact.age;
      pressure=jet.at(age);
      vx = (-.35 + spread * (a - .5)) * pressure;
      vy = (.44 + spread * (b - .5)) * pressure;
      vz = (1.7 + spread * (c - .5)) * pressure;
      size = .0014 + .0045 * c;
    }
    if(pressure<.04||!rebound&&age>jet.stop)continue;
    const drag = .0035 * b;
    const sway = .019 * age * sin(72 * (t - age));
    drops.emit(sx + vx * age + sway, y + age * (vy - gravity * .5 * age), z + vz * age,
      size * sqrt(pressure), vx * drag, (vy - gravity * age) * drag, vz * drag, 0,
      rebound || b > .73 ? foam : cyan, Math.min(.9,pressure * .71));
  }
}

function coolant(parent, kit) {
  const valve = mount(parent, new THREE.Group(), 0, .63);
  const body = new Assembly();
  body.box(white, 0, 0, .071, .565, .504, .146, .019);
  body.box(0x354e5a, 0, 0, .145, .531, .476, .016, .008);
  body.bolts(.242, .211, .155);
  body.label('CHW', -.093, .196, .154, .207, .047);
  body.label('vent', .121, .205, .154, .169, .035);
  body.cylinder(nickel, -.206, .09, .155, .044, .017, 16);
  body.hose(blue, .034, [[-.206,.09,.096],[-.206,.09,.16],[-.206,.065,.19],[-.167,0,.185],[0,0,.185]]);
  body.hose(blue, .036, [[0,0,.181],[0,-.182,.181],[0,-.30,.166],[0,-.32,-.015]]);
  // The float reads the leak at the union, not the sample held on the wrist.
  const sight=-.192;
  body.box(nickel,sight,-.111,.158,.092,.187,.019,.006);
  body.box(black,sight,-.111,.17,.078,.175,.01,.004);
  body.cylinder(0x187882,sight,-.111,.179,.021,.149,16,true);
  body.box(0x85eee2,sight-.009,-.111,.199,.004,.149,.002);
  for(const y of [-.19,-.032])body.cylinder(copper,sight,y,.179,.03,.016,8,true);
  for(let n=0;n<=4;n++)for(const side of [-1,1])
    body.box(white,sight+.031*side,-.177+n*.033,.177,.012,.004,.003);
  const shuttle=new Assembly();
  shuttle.cylinder(yellow,0,0,0,.025,.016,16,true);
  shuttle.cylinder(black,0,0,0,.026,.004,16,true);
  const float=shuttle.build(valve,kit.finish,sight,-.177,.179);
  float.name='Flow float';
  body.cylinder(rubber, 0, 0, .159, .086, .02, 16);
  body.cylinder(copper, 0, 0, .184, .081, .042, 8);
  body.cylinder(copper, 0, 0, .207, .062, .012, 16);
  body.cylinder(steel, 0, 0, .208, .042, .049, 6);
  const nut = [
    [.036,-.024],[.047,-.024],[.051,-.022],[.052,-.018],
    [.052,.018],[.051,.022],[.047,.024],[.036,.024],
  ].map(([r,y]) => new THREE.Vector2(r,y));
  for (const dy of [-.125, -.214]) {
    const flats = new THREE.LatheGeometry(nut,8).rotateY(tau/16);
    const { position, uv } = flats.attributes;
    for (let i=0; i<position.count; i++) {
      uv.setXY(i,.5+position.getX(i)/.104,.5+position.getY(i)/.048);
    }
    if (dy<-.17) flats.rotateY(tau/2);
    body.add(flats, steel, 0, dy, .181, 'union');
  }
  body.cylinder(black, 0, -.17, .181, .045, .042, 16, true);
  for (const y of [-.153,-.187]) {
    body.add(new THREE.TorusGeometry(.045,.0024,5,24).rotateX(tau/4),0x56706c,0,y,.181);
  }
  for (const [x,y,r] of [[-.014,-.201,.0017],[-.011,-.207,.0027],[.015,-.222,.0015],[.009,-.204,.0011]]) {
    const bead = new THREE.SphereGeometry(r,8,5).scale(1,1.38,.77);
    stampUV(bead,'alloy',4);
    body.add(bead,0x93cbd0,x,y,.229);
  }
  body.cylinder(rubber, .182, .101, .157, .081, .012, 32);
  body.turned(nickel, .182, .101, .18, [[.076,-.02],[.076,.018]],44);
  body.turned(steel, .182, .101, .19, [
    [.076,.005],[.078,.008],[.0786,.011],[.0781,.014],[.0766,.017],[.0745,.019],
    [.072,.0197],[.070,.0194],[.068,.018],[.067,.016],[.067,.013],
  ],44);
  body.turned(black, .182, .101, .19, [
    [.068,.015],[.066,.016],[.065,.015],[.065,.006],[.064,.005],
  ],44);
  body.disc('dial', .182, .101, .197, .066, 44);
  const needle = new Assembly();
  const tip = new RoundedBoxGeometry(.06,.009,.0015,1,.0006);
  const p = tip.attributes.position;
  for (let i=0; i<p.count; i++) if (p.getX(i)>0) p.setY(i,p.getY(i)*.23);
  needle.add(tip, red, .03, 0, 0);
  needle.box(black, -.009, 0, 0, .014, .007, .002);
  needle.turned(black, 0, 0, 0, [[.007,-.003],[.007,.001],[.0065,.0025],[.005,.003],[.003,.003]],24);
  needle.cylinder(steel, 0, 0, .003, .0037, .002, 20);
  const gauge = needle.build(valve, kit.finish, .182, .101, .201);
  body.box(nickel, .17, -.098, .156, .151, .059, .009, .004);
  body.box(black, .17, -.098, .161, .134, .044, .008);
  const status = lamp(valve, kit, .17, -.098, .167, .114, .026);
  body.build(valve, kit.finish).castShadow = true;

  const grip = new Assembly();
  const arc = tau/48;
  grip.add(new THREE.TorusGeometry(.109,.016,10,51,46*arc).rotateZ(13*arc), red, 0, 0, 0, 'wheel');
  grip.add(new THREE.TorusGeometry(.109,.016,10,3,2*arc).rotateZ(11*arc), white, 0, 0, 0);
  for (let i = 0; i < 5; i++) {
    const a = tau * i / 5;
    const spoke = new RoundedBoxGeometry(.024,.087,.018,1,.004);
    const v = spoke.attributes.position;
    for (let j=0; j<v.count; ++j) v.setX(j,v.getX(j)*(1-v.getY(j)*6));
    grip.add(spoke.rotateZ(a),red,-.064*sin(a),.064*cos(a),0);
  }
  grip.turned(red, 0, 0, 0, [
    [.038,-.017],[.038,.011],[.037,.014],[.035,.016],[.032,.017],[.027,.017],
  ]);
  grip.cylinder(black, 0, 0, .017, .028, .004, 16);
  grip.cylinder(steel, 0, 0, .021, .024, .009, 6);
  grip.cylinder(rubber, 0, 0, .026, .011, .002, 6);
  const wheel = grip.build(valve, kit.finish, 0, 0, .241);
  const collar = new Assembly();
  collar.cylinder(blue, 0, 0, 0, .058, .072, 16, true);
  for (const sign of [-1, 1]) {
    collar.cylinder(nickel, 0, .03 * sign, 0, .06, .011, 16, true);
    collar.cylinder(steel, .063 * sign, 0, .021, .013, .029, 6);
  }
  collar.box(steel, 0, 0, 0, .155, .046, .021, .005);
  collar.box(yellow,.029,0,.057,.012,.049,.006,.002);
  collar.box(black,.029,0,.061,.012,.007,.002);
  const seal = collar.build(valve, kit.finish, 0, -.17, .181);
  seal.name='Repair collar';
  const housing=new THREE.Quaternion();
  const park = parkable(valve, kit.finish);
  // The transparent cover must not be flattened into the parked opaque batch.
  const { geometry, material } = kit.crystal ??= instrumentGlass();
  mount(valve, new THREE.Mesh(geometry,material), .182, .101, .204);
  const slick = film(parent, kit, 2.16, 1.4, -.115, .007, .715, spill, true);
  const water = slick.material.uniforms;
  const reflection = kit.reflection;
  slick.layers.set(1);
  if (reflection) {
    slick.material.defines.FLOOR_REFLECTION = 1;
    water.mirrorPose = { value:reflection.matrix };
    water.mirrorImage = { value:reflection.texture };
    slick.onBeforeRender = renderer => {
      water.mirrorImage.value = renderer.getRenderTarget()?.texture === reflection.texture ? null : reflection.texture;
    };
  }
  const landing = new THREE.Vector2();
  const jet=createJet(parent,kit.flow.clock,Boolean(reflection),kit.flow.field.value,kit.tubes);
  const ripples = createRipples(), read = createRippleReader();
  const drags = [];
  water.ripples = {value:ripples.map};
  let center, previous=-1, drip=-1, shore, hits=Object.freeze([]);
  function strike(x,z,amount,tap=false,vx=0,vz=0,time=previous) {
    const u=x-center,v=z-slick.position.z;
    if (!(bank(u,v)<shore && amount>0 && Number.isFinite(amount))) return false;
    ripples.strike(u,v,amount);
    if (tap) {
      const hit = Object.freeze({x,z,time,vx,vz,amount:Math.min(2,amount)});
      hits = Object.freeze([...hits.slice(-3),hit]);
    }
    return true;
  }
  function animate({ state, bay, a, b, t, dt, x, errors, archive, alternate, bar = alternate ? 4.6 : 2.8, pressure: strain, reset }) {
    const recorded=state.rippleFrames?.[bay];
    if(!state.replaying && (!recorded||reset||center!==x+slick.position.x||t<previous)) {
      center=x+slick.position.x;
      ripples.reset();
      previous=drip=-1;
      hits=Object.freeze([]);
    }
    const ticket=state.aisle?.tickets.coolant;
    const close=ticket?ticket.step||ticket.done?1:ticket.progress:valveStroke(a,archive?null:(state.partner??state).ratchet).closed;
    const {fit,z,angle}=collarStroke(b,alternate);
    wheel.rotation.z = .49 - valveSweep*close;
    const head=bar*pumpSpeed(state.plant)**2;
    gauge.rotation.z = pressureAngle(head * (1-close)**2);
    const carried=!alternate&&b>0&&b<.16&&kit.spanner?.visible;
    if(carried) {
      // Bring the replacement in the jaws, then leave it on the union
      // when the spanner is withdrawn. Never move an installed clamp.
      valve.worldToLocal(kit.spanner.getWorldPosition(seal.position));
      kit.spanner.getWorldQuaternion(seal.quaternion);
      seal.quaternion.premultiply(valve.getWorldQuaternion(housing).invert());
      seal.rotateY(Math.PI);
    } else {
      seal.position.set(0,-.17,z);
      seal.rotation.set(0,alternate?-.59*(1-fit):angle*(1-ramp(.62,.74,b)),alternate?-.18*(1-fit):0);
    }
    const pressure = (1-close) * (state.plant||ticket?1:1 + .17 * strain) * sqrt(head/2.8);
    if(ticket&&!ticket.done&&!state.reduced&&ticket.rejectedAt!=null){
      const dt=state.aisle.time-ticket.rejectedAt;
      if(dt<.62){
        seal.rotation.z+=.11*Math.sin(dt*38)*(1-dt/.62);
        if(dt<.27)kit.drops.emit(x,.46-4.905*dt*dt,.245+.32*dt,.009,0,-.03,.1,0,foam,.93);
      }
    }
    float.position.y=-.177+.132*Math.min(1,pressure/1.35);
    const impact=jet.update(t,pressure,state,bay);
    if(!state.reduced&&((!archive&&(pressure>.02||impact.speed>.02))||state.wash?.bay===bay))
      kit.wash.collect(state,t,dt,bay,x,jet,impact);
    const {range}=impact;
    landing.set(-.35 * range, .21 + 1.7 * range);
    water.strength.value = jet.stop<impact.age?0:impact.speed;
    const extent=state.plant?shoreline(state.plant):ticket?ticketRadius(ticket):poolRadius(b,errors);
    water.wear.value=(.46-extent)/.13;
    if (a >= .83 && (fit<.64||ticket?.done&&state.aisle.time-ticket.finished<3.6) && impact.speed<.02) {
      const age = Math.max(0,t%1.14-.18);
      const fall = flight(.45,0);
      if (age < fall) kit.drops.emit(x-age*.121, .46-.5*gravity*age*age, .23+age*.52,
        .003+.007*ramp(0,.18,t%1.14), 0, -.004-.029*age, .001, 0, foam, .91);
      else if(!state.replaying && dt>0 && drip!==Math.floor(t/1.14)) {
        drip=Math.floor(t/1.14);
        ripples.strike(-fall*.121-slick.position.x,.23+fall*.52-slick.position.z,.42);
      }
    }
    if (state.replaying) {
      water.ripples.value=read(recorded?.normal);
      for (const hit of recorded?.hits ?? []) splash(kit,hit,t);
    } else {
      shore=extent;
      drags.length=0;
      for (const contact of kit.contacts) {
        const {x,z,amount,vx,vz,dx,dz}=contact;
        if (amount) strike(x,z,amount,true,vx,vz,t);
        const u=x-center, v=z-slick.position.z;
        if ((dx || dz) && bank(u,v)<shore) drags.push({x:u,z:v,dx,dz});
      }
      for (const hit of hits) splash(kit,hit,t,previous,strike);
      if (hits.length && t-hits[0].time>.31) hits=Object.freeze(hits.filter(hit=>t-hit.time<=.31));
      ripples.update(dt,landing.x-slick.position.x,landing.y-slick.position.z,
        jet.stop<impact.age?0:impact.speed,drags);
      previous=t;
      water.ripples.value=ripples.map;
      const normal=ripples.frame;
      if (recorded?.normal!==normal || recorded?.hits!==hits) {
        state.rippleFrames=Object.freeze({...state.rippleFrames,[bay]:Object.freeze({normal,hits})});
      }
    }
    status.setHex(fit > .9 ? good : close > .85 ? yellow : bad);
    if (pressure>0||impact.speed>0) {
      kit.jet=jet;
      spray(kit.drops, x, t, impact, kit.seeds, landing, jet);
    }
    park(archive);
    seal.visible = !archive && (alternate || b>=.16 || !!carried);
  }
  animate.strike=strike;
  return animate;
}

function impeller(fan, field) {
  // One sector per vane, from the trailing hem over the crown and rolled
  // leading edge. The margins meet behind the blade to carry the shutter.
  const pitch = tau/7, spans = 28, parts = [];
  const profile = [[null,.173],[1,.179],[.97,.182],[.9,.184],[.55,.194],
    [0,.204],[-.5,.21],[-.86,.211],[-.94,.21],[-.98,.208],[-1,.201],[null,.173]];
  for (let i=-3; i<=3; i++) {
    const vane = new THREE.PlaneGeometry(1,1,spans,profile.length-1);
    const { position, uv } = vane.attributes;
    for (let j=0; j<position.count; j++) {
      const s = uv.getX(j), r = .055+.182*s;
      const [u, z] = profile[Math.floor(j/(spans+1))];
      const chord = .14+.12*sin(2.84*s)+.07*sqrt(1-s**12);
      const angle = i*pitch + (u === null ? (uv.getY(j)-.5)*pitch : u*chord);
      const bend = .08+s*(1.06-s*(.69+.56*s));
      position.setXYZ(j,r*cos(angle+bend),r*sin(angle+bend),z);
      uv.setXY(j,angle,chord);
    }
    vane.computeVertexNormals();
    parts.push(vane);
  }
  const shutter = { value:0 };
  const material = new THREE.MeshStandardMaterial({ roughness:.48, metalness:.16 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { shutter, field });
    const varyings = 'uniform float shutter; varying vec2 disc, blade; varying vec3 swept; varying float blur;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      disc=position.xy/.238;
      blade=uv;
      swept=normalMatrix*vec3(-.22*disc.y,.22*disc.x,1.);
      blur=smoothstep(.018,.23,shutter);
      transformed.z=mix(position.z,.194,blur);
    `);
    shader.fragmentShader = varyings + 'uniform sampler2D field;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        const float pitch=6.2831853/7.;
        float r=length(disc);
        float angle=blade.x, chord=blade.y;
        float vane=mod(angle+.5*pitch,pitch)-.5*pitch;
        float aperture=min(.41,shutter+length(fwidth(disc))/max(.18,r));
        float sector=1.-smoothstep(-aperture,aperture,abs(vane)-chord);
        float next=1.-smoothstep(-aperture,aperture,pitch-abs(vane)-chord);
        float coverage=sector+next;
        float indexVane=1.-smoothstep(-aperture,aperture,abs(angle)-chord);
        vec3 enamel=mix(vec3(.31,.428,.46),vec3(.003,.343,.354),indexVane/max(.001,coverage));
        vec3 grain=texture2D(field,disc*1.74).rgb-.5;
        float lip=1.-smoothstep(.005,.022+aperture,abs(vane+.9*chord));
        float polish=1.+(.26*grain.b+.12*grain.r+.54*lip+.33*cos(7.*vane+.82))*(1.-blur)/(1.+14.*shutter);
        diffuseColor.rgb=enamel*polish*(1.-.48*smoothstep(.83,1.,r));
      `).replace('#include <normal_fragment_maps>', `
        normal=normalize(mix(normal,swept,blur));
      `).replace('#include <opaque_fragment>', `
        if(coverage<.001)discard;
        outgoingLight=mix(vec3(.003,.006,.008),outgoingLight,coverage);
        #include <opaque_fragment>
      `);
  };
  const wheel = mount(fan, new THREE.Mesh(mergeGeometries(parts), material));
  wheel.receiveShadow = true;
  return (angle, speed, spin) => {
    shutter.value = speed * (.008 + .018*spin);
    wheel.rotation.z = angle + .5*shutter.value;
  };
}

const lint = `
  void main() {
    vec4 n = texture2D(field, p * .51);
    float radius = length(p);
    vec4 grit = texture2D(field, p * vec2(1.16,2.7) + .18*n.r);
    float dirt = n.r + n.g*.35 + .42*n.b + .18*radius - p.x*.095 - p.y*.22;
    float mat = dirt - strength*(.74 + .79*n.r) + .29*(grit.b-.5);
    float fibre = smoothstep(.55,.83,grit.a+.51*(grit.r-.5));
    float clump = smoothstep(.81,1.13,mat+.19*(fibre-.39));
    vec3 dust = vec3(.54,.392,.244) * (.095 + .51*fibre + n.b*grit.g);
    gl_FragColor = vec4(dust,clump*(1.-smoothstep(.91,.97,radius)));
`;

const specks = `
  void main() {
    vec4 n = texture2D(field,p*.54);
    float debris = smoothstep(.68,.77,n.b)*n.a + smoothstep(.55,.83,n.r)*.37;
    float edge = 1.-smoothstep(.44,.99,length(p));
    gl_FragColor = vec4(vec3(.054,.032,.02), edge * debris * strength * (1.+.23*wear));
`;

const dirt = [.16,.09,.043], straw = [.78,.53,.286], lintGrey = [.52,.436,.382];
const warm = [.84,.46,.13], draft = [.32,.68,.78];
const sweeps = 12, flakes = 16, motes = 40;

function brushDust(kit, state, bay, x, t, progress) {
  // Only crossings belong to the stroke. Flight continues on the scene clock
  // through a regrip. Replace the short list so recorded frames keep their own.
  let times = state.brushDust?.bay === bay ? state.brushDust.times : [];
  const count = Math.min(sweeps, Math.floor((progress-.18)*20)+1);
  if (!state.replaying && progress < 1 && count > times.length) {
    times = times.concat(Array(count-times.length).fill(t));
    state.brushDust = { bay, times };
  }
  for (let k=0; k<times.length; k++) {
    const age = t-times[k];
    if (age<0 || age>2.12) continue;
    const fade = 1-ramp(1.48,2.12,age);
    const stroke = .18+.05*k;
    const dx = .11*cos(stroke*tau*2), dy = .12*sin(stroke*tau*3);
    const sweep = -sin(stroke*tau*2), lift = cos(stroke*tau*3);
    for (let i=0; i<flakes; i++) {
      const {a,b,c,d} = kit.seeds[flakes*k+i];
      const drag = .83+3.24*b*b;
      const origin = 1.48+dy+.106*(c-.5);
      const speed = .53*lift+.99*(d-.24);
      // Rational drag gives a terminal speed and a quadratic tile contact.
      const landing = flight(origin-.006,speed+drag*(origin-.006));
      const air = Math.min(age,landing);
      const glide = air/(1+drag*air);
      const height = origin+(speed-.5*gravity*air)*glide;
      const landed = age>=landing;
      const roll = a*tau+air*(6+17*d);
      const flutter = b*.046*sin(roll)*glide;
      const horizontal = dx+.204*(a-.5)+(.52*sweep+1.94*(a-.5))*glide+flutter;
      const z = .242+(.17+.57*c)*glide;
      const thin = Math.abs(cos(roll));
      kit.debris.emit(x+horizontal,height,z,(.0015+.0056*d*d)*(1-.31*b),
        landed ? .23 : .21+.66*thin,landed ? 0 : roll,landed ? .31 : thin,c,
        i%3===0 ? dirt : i%3===1 ? straw : lintGrey,fade*.93);
    }
  }
}

function airflow(kit, x, t, spin, heat, after) {
  const gain = 1-ramp(.53,1.25,after);
  for (let i=0; i<motes; ++i) {
    const {a,b,c,d} = kit.seeds[sweeps*flakes+i];
    const u = (t*(.53+.37*a)+c)%1;
    const w = 7.2*u+tau*b+1.31*t;
    const lift = 1-(1-u)**2;
    const dx = (i%2 ? .21 : -.21)+.039*sin(w)+.099*(a-.5);
    const y = .12+.64*lift+.026*cos(w);
    const z = .242+.034*cos(w)+.11*u;
    const pull = .21*u+.79*u*u*u;
    const radius = .274+.119*b-(.197+.066*b)*pull;
    const turn = a*tau-1.42*pull;
    const ca = cos(turn), sa = sin(turn);
    const px = x+dx+spin*(radius*ca-dx);
    const py = 1.48+y+spin*(radius*sa-y);
    const pz = z+spin*(.485+.092*d-(.27+.092*d)*pull-z);
    const fade = gain*ramp(0,.19,u)*(1-ramp(.83,1,u));
    const cool = spin>.21+.64*d;
    kit.debris.emit(px,py,pz,.0016+.0021*d,.31+.32*b,w,.62+.31*sin(w),d,
      cool?lintGrey:straw,fade*.88);
    if (i%2===0) {
      const length = spin*(.001+.015*u*u);
      kit.sparks.emit(px,py,pz,.0017+.0017*d,length*(sa-.47*ca),
        .004*(1-spin)*(1-u)-length*(ca+.47*sa),-length,0,cool?draft:warm,fade*heat*.54);
    }
  }
}

const ratedSpeed = 11;

// The intake's four banks share one linkage. Back pressure kicks the amber
// faces out into the aisle; suction folds them behind the fixed steel lips.
function reliefShutters(body, finish) {
  const hinges = [], pitch = .068;
  function bank(x, top, width, rows) {
    body.box(black, x, top-rows*pitch/2, .106, width, rows*pitch, .116);
    for (let i=0; i<=rows; ++i) {
      const y = top-pitch*i;
      if (x===0 || i>0 && i<rows) body.box(enamel, x, y, .18, width, .011, .042);
      if (i<rows) hinges.push({x,y,width});
    }
  }
  bank(0, .516, .712, 3);
  bank(0, -.368, .712, 4);
  for (const dir of [-1,1]) {
    bank(dir*.33, .312, .052, 10);
    body.box(nickel, dir*.363, -.062, .134, .014, 1.17, .134);
    for (const y of [.516,-.64]) body.cylinder(steel, dir*.349, y, .204, .011, .011, 6);
  }
  const blade = new Assembly();
  blade.box(0xff5019, 0, -.032, 0, 1, .058, .007);
  blade.box(0xffbc27, 0, -.05, .004, 1, .021, .003, 0, 0, 'lens');
  const mesh = new THREE.InstancedMesh(mergeGeometries(blade.pieces), finish, hinges.length);
  mesh.name = 'Relief shutters';
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pose = new THREE.Matrix4();
  let previous;
  function update(speed, pressure) {
    const angle = THREE.MathUtils.lerp(-.74-.12*pressure, tau/4, speed/ratedSpeed);
    if (angle===previous) return;
    previous = angle;
    mesh.visible = speed<ratedSpeed;
    if (!mesh.visible) return;
    pose.makeRotationX(angle);
    for (let i=0; i<hinges.length; ++i) {
      const {x,y,width} = hinges[i];
      pose.elements[0] = width;
      mesh.setMatrixAt(i, pose.setPosition(x,y,.19));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {mesh,update};
}

function thermal(parent, kit) {
  const fan = mount(parent, new THREE.Group(), 0, 1.48);
  const body = new Assembly();
  body.box(enamel, 0, 0, .074, .608, .607, .156, .022);
  body.box(nickel, 0, 0, .153, .585, .585, .015, .007);
  body.cylinder(black, 0, 0, .164, .273, .014, 48);
  body.ring(rubber, 0, 0, .181, .262, .021, 56);
  body.ring(steel, 0, 0, .203, .26, .009, 56, 7);
  for (const [r,n] of [[.089,32],[.132,36],[.176,44],[.218,48],[.25,52]]) {
    body.ring(nickel, 0, 0, .219, r, .0037, n, 5);
  }
  for (const dir of [-1,1]) {
    body.box(nickel, 0, 0, .225, .016, .719, .008, 0, dir*tau/8);
    body.box(steel, 0, 0, .229, .004, .676, .002, 0, dir*tau/8);
    for (const side of [-1,1]) body.cylinder(enamel, .248*side, .248*dir, .19, .018, .062, 8);
  }
  body.bolts(.248, .248, .229);
  body.cylinder(rubber, 0, 0, .226, .066, .022, 32);
  body.turned(steel, 0, 0, .232, [[.062,0],[.061,.005],[.058,.009],[.051,.008]]);
  body.disc('hub', 0, 0, .2405, .052, 32);
  for (const x of [-.036,.036]) body.bolt(x,0,.241,.0055);
  body.cylinder(nickel, 0, 0, .243, .026, .007, 20);
  body.cylinder(black, 0, 0, .248, .021, .008, 6);
  body.cylinder(nickel, 0, 0, .252, .014, .0015, 6);
  body.box(black, 0, -.32, .098, .477, .073, .134, .011);
  body.label('AIR', -.127, -.327, .166, .161, .042);
  body.box(nickel, .115, -.319, .165, .193, .032, .005);
  const shutters = reliefShutters(body, kit.finish);
  body.build(fan, kit.finish).castShadow = true;
  const status = lamp(fan, kit, .115, -.319, .168, .18, .02);
  const park = parkable(fan, kit.finish);
  fan.add(shutters.mesh);
  const rotate = impeller(fan, kit.flow.field);
  const filter = film(fan, kit, .51, .51, 0, 0, .216, lint);
  const cartridge = new Assembly();
  for (const s of [-1,1]) {
    cartridge.box(nickel, s*.258, 0, 0, .021, .5, .024);
    cartridge.box(steel, 0, s*.256, 0, .538, .023, .024);
  }
  const paper = new THREE.PlaneGeometry(.497,.49,34,1);
  const folds = paper.attributes.position;
  for (let i=0; i<folds.count; ++i) folds.setZ(i,(i%35)%2 ? .008 : -.006);
  const pleats = paper.toNonIndexed();
  pleats.computeVertexNormals();
  cartridge.add(pleats,0xb59c79,0,0,0);
  for (const s of [-1,1]) cartridge.box(nickel,0,s*.102,.011,.505,.006,.005);
  cartridge.bolts(.256,.253,.012,0,.009);
  cartridge.box(yellow,0,-.23,.025,.163,.036,.033,.006);
  cartridge.box(rubber,0,-.23,.042,.115,.021,.004,0,0,'grip');
  const drawer = cartridge.build(fan,kit.finish,0,0,.263);
  const residue = film(parent, kit, 1.05, .59, 0, .006, .451, specks, true);
  return ({ state, bay, a, b, t, dt, x, errors, reduced, archive, alternate, pressure, after }) => {
    const clear = ramp(.17, .8, a), spin = ramp(.23, .84, b);
    const speed = (1 - clear) * (1.54 + 1.12*sin(6*t)) + spin * ratedSpeed;
    // The mesh is pooled by fault type; the unwrapped angle belongs to the bay.
    if (!state.replaying) {
      const fans = state.rackFans ??= {};
      fans[bay] = (fans[bay] ?? 0) - dt * speed;
    }
    rotate(state.rackFans?.[bay] ?? 0, reduced ? 0 : speed, spin);
    shutters.update(speed, pressure);
    // Keep the cartridge under the fingertips until they release the lip.
    drawer.visible = alternate && a<.88;
    drawer.position.y = -.39*clear;
    drawer.position.z = .263+.095*clear;
    drawer.rotation.x = -.26*clear;
    filter.visible = !alternate && clear < 1;
    filter.material.uniforms.strength.value = clear;
    residue.visible = clear > 0;
    residue.material.uniforms.strength.value = .68 * clear;
    residue.material.uniforms.wear.value = errors;
    status.setHex(spin > .68 ? good : clear > .92 ? yellow : bad);
    park(archive);
    if (!archive && !reduced && after < 1.25) {
      airflow(kit,x,t,spin,1+.46*pressure,after);
      if (!alternate && clear>0) brushDust(kit,state,bay,x,t,a);
    }
  };
}

function transferBus(panel, box, finish) {
  const pivot = .421, reach = .348, seat = .54;
  const contact = pivot + reach*cos(seat);
  const lenses = new Assembly();
  box.box(enamel, 0, .609, .091, .62, .454, .158);
  box.box(black, 0, .61, .173, .59, .423, .012);
  box.label('voltage', 0, .654, .18, .155, .224);
  box.box(rubber, 0, .797, .186, .484, .052, .02);
  for (const dir of [-1,1]) {
    const x = dir*reach*sin(seat);
    box.box(copper, x, .612, .182, .066, .392, .014);
    box.box(rubber, x, contact, .191, .133, .117, .021);
    box.box(steel, x, contact, .202, .106, .086, .01);
    box.cylinder(copper, x, contact, .209, .034, .012, 12);
    box.cylinder(black, x, contact, .216, .019, .004, 8);
    box.box(nickel, dir*.264, .609, .183, .046, .293, .016);
    lenses.box(white, dir*.264, .609, .193, .034, .269, .01, 0, 0, 'lens');
    for (const y of [.428,.79]) box.cylinder(steel, dir*.264, y, .182, .018, .016, 6);
  }
  box.cylinder(nickel, 0, pivot, .198, .068, .048, 16);
  const arm = new Assembly();
  arm.box(black, 0, reach/2, 0, .122, reach, .023);
  arm.box(yellow, 0, reach/2, .013, .107, reach, .007);
  for (let i=0; i<4; ++i) arm.box(black, 0, .069+.07*i, .018, .102, .034, .004, 0, -.46);
  arm.cylinder(copper, 0, 0, -.013, .048, .02, 12);
  arm.cylinder(copper, 0, reach, 0, .055, .048, 12);
  arm.cylinder(red, 0, reach, .025, .042, .009, 12);
  for (const y of [0,reach]) arm.cylinder(steel, 0, y, .031, .022, .014, 6);
  arm.cylinder(rubber, 0, 0, .013, .065, .024, 20);
  const knife = arm.build(panel, finish, 0, pivot, .239);
  knife.name = 'Transfer knife';

  lenses.box(white, 0, .797, .198, .466, .038, .007, 0, 0, 'lens');
  lenses.box(white, .174, .109, .179, .071, .061, .006, 0, 0, 'lens');
  const feed = lenses.build(panel, new THREE.MeshBasicMaterial({toneMapped:false,map:finish.map}));
  return (transfer, alternate) => {
    // Lift clear of the tripped jaw, then seat before the load lamps change.
    const swing = ramp(.12, .72, transfer);
    knife.rotation.x = .16*sin(Math.PI*swing);
    knife.rotation.z = (alternate?-1:1) * THREE.MathUtils.lerp(1.19, -seat, swing);
    feed.material.color.setHex(transfer < .72 ? bad : good);
  };
}

function power(parent, kit) {
  const panel = mount(parent, new THREE.Group(), 0, 1.16);
  const box = new Assembly();
  box.box(enamel, 0, 0, .076, .571, .555, .158, .02);
  box.box(white, 0, .073, .156, .55, .374, .029, .014);
  box.bolts(.244,.157,.17,.073);
  box.box(rubber, 0, .049, .174, .238, .273, .023, .01);
  for (const dir of [-1,1]) {
    box.box(nickel, .068*dir, .049, .187, .033, .236, .01);
    box.box(black, .068*dir, .049, .192, .023, .202, .006);
    for (const side of [-1,1]) {
      box.disc('screw', .068*dir, .049+.11*side, .1925, .0064, 8);
      box.box(0xb2c2c9, .011*side, .049+.08*dir, .186, .029, .005, .002, 0, -.58*dir*side);
    }
    box.box(black, .055*dir, .258, .165, .074, .022, .01);
    box.hose(dir < 0 ? rubber : 0xbf581e, .022, [
      [.148*dir,.24,.09],[.148*dir,.336,.09],[.198*dir,.396,.052],[.198*dir,.4,-.012],
    ]);
    box.cylinder(nickel, .148*dir, .286, .09, .035, .034, 8, true);
    box.cylinder(rubber, .148*dir, .305, .09, .028, .011, 12, true);
  }
  box.label('ATS', -.18, .164, .172, .101, .043);
  box.label('feeds', 0, .211, .172, .205, .043);
  box.box(black, .174, -.022, .172, .083, .12, .005);
  box.label('voltage', .174, -.022, .175, .083, .12);
  box.box(nickel, .174, .109, .172, .102, .096, .005);
  box.box(black, .174, .109, .174, .093, .087, .008);
  box.label('vent', -.182, -.051, .172, .098, .029);
  const bus = transferBus(panel, box, kit.finish);
  const pilotA=lamp(panel,kit,-.055,.26,.172,.062,.012);
  const pilotB=lamp(panel,kit,.055,.26,.172,.062,.012);
  const lever = new Assembly();
  for (const sign of [-1,1]) {
    lever.box(steel, sign*.068, 0, .033, .023, .027, .083, .004);
    lever.box(rubber, 0, sign*.026, .072, .143, .003, .024, 0, 0, 'grip');
    lever.disc('screw', sign*.084, 0, .096, .007, 10);
  }
  lever.box(yellow, 0, 0, .072, .205, .053, .047, .009);
  for (let i = -3; i <= 3; i++) lever.box(rubber, i*.021, 0, .095, .01, .034, .005, 0, 0, 'grip');
  const handle = lever.build(panel, kit.finish, 0, .05, .181);

  box.box(0x293945, 0, -.19, .162, .548, .134, .057, .009);
  box.box(black, -.065, -.156, .191, .354, .023, .004);
  box.label('LINK', .186, -.145, .191, .089, .027);
  for (let i=0; i<8; i++) {
    const x = -.219 + .044*i;
    box.box(nickel, x, -.204, .191, .041, .045, .009);
    box.box(black, x, -.205, .196, .034, .032, .007);
    box.label('jack', x, -.205, .2, .034, .028);
    if (i % 3 !== 1) continue;
    const cable = i === 4 ? yellow : blue;
    box.box(cable, x, -.206, .203, .027, .027, .031);
    box.box(rubber, x, -.202, .219, .019, .017, .009);
    box.hose(cable, .008, [[x,-.21,.214],[x,-.254,.241],[x-.056,-.378,.173],[-.245,-.313,.084]], 6);
  }
  box.turned(steel, .187, -.199, .192, [[.046,-.003],[.046,.009],[.043,.014],[.035,.015],[.034,.009]],24);
  box.build(panel, kit.finish).castShadow = true;
  const cap = new Assembly();
  cap.turned(rubber, 0, 0, 0, [[.034,-.018],[.034,.011],[.031,.0145]],20);
  cap.disc('boot', 0, 0, .0145, .031, 20);
  const button = cap.build(panel, new THREE.MeshBasicMaterial({
    toneMapped:false, map:kit.finish.map, vertexColors:true,
  }), .187, -.199, .219);
  const led = new Assembly();
  for (let i=0; i<8; i++) led.box(white, -.219+i*.044, -.156, .194, .03, .014, .006, 0, 0, 'lens');
  const ports = led.build(panel, new THREE.MeshBasicMaterial({color:good, toneMapped:false, map:kit.finish.map}));
  // A pooled panel can return with the other jaw seated on a later shift.
  const parked = [parkable(panel, kit.finish), parkable(panel, kit.finish)];
  const singe = film(panel, kit, .165, .085, -.146, .221, .173, specks);
  return ({ a, b, errors, archive, alternate }) => {
    const transfer = ramp(.31,.62,a);
    pilotA.setHex(alternate ? good : bad);
    pilotB.setHex(alternate ? bad : good);
    handle.rotation.x = (alternate?-1:1) * (-.85 + transfer * 1.76);
    bus(transfer, alternate);
    button.position.z = .219 - .014 * (ramp(.25,.43,b)-ramp(.52,.67,b));
    button.material.color.setHex(b > .41 ? good : transfer > .72 ? yellow : 0x344351);
    const count = Math.ceil(8 * ramp(.42, .9, b));
    ports.geometry.setDrawRange(0, count * ports.geometry.attributes.position.count / 8);
    singe.material.uniforms.wear.value = errors;
    const side = alternate ? 1 : 0;
    parked[1-side](false);
    parked[side](archive);
  };
}


const scorch = `
  void main() {
    vec4 n = texture2D(field,p * vec2(.97,.43));
    float edge = abs(p.x + .19*(n.r-.5)) + .19*p.y;
    float soot = 1.-smoothstep(.23,.91,edge+.16*(n.b-.5));
    soot *= (1.-smoothstep(.53,.97,abs(p.y))) * (1.-smoothstep(.88,.99,abs(p.x)));
    float sootDensity = smoothstep(.26,.62,n.r*.8+n.b*.29);
    gl_FragColor = vec4(vec3(.032,.014,.006)*n.a, min(.9,soot*(.64+.36*sootDensity+.045*wear)));
`;

function remote(parent, kit) {
  const stand = mount(parent, new THREE.Group());
  const body = new Assembly();
  body.box(black, 0, .014, .342, .474, .028, .378, .011);
  body.box(nickel, 0, .036, .342, .439, .032, .351, .009);
  for (const x of [-.184,.184]) for (const z of [.2,.484]) body.cylinder(steel,x,.056,z,.014,.009,6,true);
  body.box(enamel, 0, .498, .334, .144, .942, .123, .013);
  body.box(yellow, 0, .834, .334, .151, .068, .132, .007);
  body.hose(rubber, .018, [[.116,1.017,.32],[.103,.848,.305],[.061,.559,.29],[.068,.03,.311]]);
  body.box(enamel, 0, 1.139, .36, .434, .391, .198, .022);
  body.box(red, 0, 1.139, .451, .414, .356, .039, .013);
  body.box(0x354550, 0, 1.123, .468, .378, .302, .024, .008);
  body.bolts(.167, .124, .481, 1.124);
  body.box(nickel, -.049, 1.221, .481, .165, .054, .004);
  body.label('agent', -.049, 1.221, .4835, .158, .049);
  body.box(black, .079, 1.22, .481, .09, .048, .006);
  body.label('CUT', -.115, 1.113, .481, .083, .038);
  body.label('GAS', .115, 1.113, .481, .083, .038);
  body.turned(steel, 0, 1.113, .481, [
    [.074,-.002],[.074,.004],[.073,.007],[.071,.0095],[.068,.011],[.053,.012],
  ],38);
  body.turned(yellow, 0, 1.113, .49, [
    [.067,-.001],[.067,.003],[.066,.006],[.064,.008],[.061,.009],
    [.054,.009],[.052,.008],[.0505,.006],[.05,.003],
  ],38);
  body.cylinder(black, 0, 1.113, .489, .053, .018, 24);
  for (let i=0; i<=4; ++i) {
    const a = tau*i/16;
    body.box(black, .059*sin(a), 1.113+.059*cos(a), .4985, .004, i%4 ? .006 : .012, .002, 0, -a);
  }
  for (const sign of [-1,1]) {
    body.box(red, .19*sign, 1.107, .488, .025, .205, .087, .012);
    body.box(steel, .19*sign, 1.11, .535, .026, .123, .017, .007);
    body.box(nickel, .19*sign, 1.11, .544, .014, .065, .002, 0, 0, 'grip');
    for (const dy of [-.046,.046]) body.disc('screw',.19*sign,1.11+dy,.544,.006,10);
  }
  body.build(stand, kit.finish).castShadow = true;
  const status = lamp(stand, kit, .079, 1.22, .485, .076, .035);
  const plunger = new Assembly();
  plunger.cylinder(black, 0, 0, -.017, .033, .04);
  plunger.turned(red, 0, 0, 0, [
    [.038,-.014],[.045,-.014],[.048,-.013],[.0495,-.011],[.05,-.008],[.05,.01],
    [.049,.013],[.0475,.015],[.045,.0165],[.042,.017],[.039,.016],[.037,.014],
  ],38);
  plunger.add(new THREE.CylinderGeometry(.038,.038,.029,48).rotateX(tau/4),0xe6301c,0,0,0,'thumb');
  for (let i=0; i<12; ++i) {
    const a = i*tau/12;
    plunger.cylinder(0xa3281c, -.049*sin(a), .049*cos(a), 0, .002, .017, 8);
  }
  plunger.box(0xa3281c, 0, 0, .014, .024, .062, .006, .002, 0, 'grip');
  plunger.box(white, 0, 0, .017, .006, .053, .004);
  for (const sign of [-1,1]) plunger.box(white, .005*sign, .022, .017, .004, .015, .003, 0, .75*sign);
  const button = plunger.build(stand, kit.finish, 0, 1.113, .521);
  const park = parkable(stand, kit.finish);
  return (target, a, b, archive) => {
    if (target != null) stand.position.x = target / 60 - .23 - parent.position.x;
    button.rotation.z = -tau/4 * ramp(.24,.47,a);
    button.position.z = .522 - .023*ramp(.13,.25,b);
    status.setHex(b > .26 ? good : a > .44 ? yellow : bad);
    park(archive);
  };
}

const orange = [1.35,.18,.024], gold = [2.9,1.04,.065];

function cinders(kit, x, t, heat) {
  if (heat<=0)return;
  for (let i=0; i<24; i++) {
    const { a, b, c } = kit.seeds[i];
    const age = (t*(.71+a*.4)+c)%1;
    kit.sparks.emit(x+(a-.5)*.57+.123*sin(b*9+age*5), .74+heat*age*1.78, .31+b*.138,
      .004+.007*c, .012*sin(b*9+age*5), .023*a, 0, 0, gold, .94*(1-age)*heat);
  }
}

function fire(parent, kit) {
  const operate = remote(parent, kit);
  const plume = createPlume(parent,kit.compact,Boolean(kit.reflection));
  const body = new Assembly();
  body.box(black, 0, .703, .091, .557, .37, .154, .013);
  for (let i=0; i<8; i++) {
    body.box(0x3a2e27, .013*sin(i*11), .561+.041*i, .168, .516, .025, .012, .004, sin(i)*.023);
  }
  for (let i=0; i<5; ++i) {
    const x = .094*(i-2);
    body.hose(i===2 ? 0x71381f : rubber, .011, [
      [x,.532,.148],[x+.021,.41,.195],[x+.061,.38-.031*i,.154],[x+.082,.28,.016],
    ]);
  }
  body.bolts(.25,.146,.175,.703);
  for (const sign of [-1,1]) {
    const x = .19 * sign;
    body.hose(copper, .022, [[x,2.038,-.012],[x,2.077,.173],[x,2.056,.249],[x,2.006,.25]]);
    body.cylinder(nickel, x, 2.022, .25, .04, .04, 8, true);
    body.cylinder(yellow, x, 1.996, .25, .044, .014, 16, true);
  }
  body.build(parent, kit.finish);
  const port = lamp(parent, kit, 0, .857, .179, .297, .009);
  const burn = film(parent, kit, .691, 1.8, 0, 1.109, .046, scorch);
  const char = film(parent, kit, 1.33, .77, 0, .006, .467, specks, true);
  return ({ a, b, t, x, errors, pressure, target, after, archive }) => {
    operate(target, a, b, archive);
    const isolation = ramp(.34,.52,a);
    port.setHex(isolation > .6 ? 0x191816 : bad);
    burn.material.uniforms.wear.value = char.material.uniforms.wear.value = errors;
    const release = b + after/1.5;
    const output = fireOutput(a,b,pressure,t);
    kit.plume = plume(t,output,release);
    cinders(kit,x,t,output.heat);
  };
}

const stations = { coolant, thermal, power, fire };
const points = { coolant:.63, thermal:1.48, power:1.16, fire:1.12 };
const locked = [.11,1.71,1.32], inspection = [.04,.65,1.23];

export function createIncidents(scene, reflection, compact, tubes) {
  const group = mount(scene, new THREE.Group());
  const flow = { field: { value: turbulence() }, clock: { value: 0 } };
  const random = seeded(4771);
  const steps = wetSteps(scene);
  const kit = {
    finish: finishes(), flow, reflection, compact, tubes, wash:jetContacts(scene),
    seeds: Array.from({length:232}, () => ({a:random(), b:random(), c:random(), d:random()})),
    debris: particles(group, flow, sweeps*flakes+motes, tumble, flake, 2),
    sparks: particles(group, flow, 32, tracer, spark, 4, true),
    drops: particles(group, flow, 384, trail, drop, 5),
  };
  const layers = [kit.debris, kit.sparks, kit.drops];
  const pool = [];
  let lastTime = 0, lastShift, held=false, replaying=false;

  function splashAt(x,z,amount=1.47,tap=false) {
    if(held || replaying)return false;
    return pool.some(p=>p.root.visible&&p.animate.strike?.(x,z,amount,tap));
  }

  function update(state, job, time, dt, spanner) {
    const reduced = !!state.reduced;
    replaying = !!state.replaying;
    const t = reduced ? 1.25 : time;
    const delta = reduced || replaying ? 0 : Math.min(dt, Math.max(0, time - lastTime));
    const reset=lastShift!==state||time<lastTime||held!==reduced;
    if (!replaying) {
      lastShift=state;
      held=reduced;
      lastTime=time;
      if (reset) state.rippleFrames=undefined;
      kit.contacts=steps(state,delta,reset);
    }
    flow.clock.value = t;
    kit.spanner=spanner;
    kit.jet=null;
    kit.plume = null;
    const done = state.phase === 'clear' || state.phase === 'done';
    const progress = state.phase === 'work' ? state.progress : 0;
    for (const part of pool) part.root.visible = false;

    // A completed bay keeps its physical repair as well as its residue. Pool
    // by type rather than by bay so shuffled shifts don't accumulate models.
    function show(item, active) {
      const { type, bay } = item;
      let part = pool.find(p => p.type === type && !p.root.visible);
      if (!part) {
        const root = mount(group, new THREE.Group());
        part = { type, root, animate:stations[type](root, kit) };
        pool.push(part);
      }
      const x = (bay*48+24)/60;
      const ticket=state.aisle?.tickets[type];
      const fixed = ticket?ticket.done:state.plant ? item.done : !active || done;
      const step = ticket?.step??item.step??state.step;
      const travel = ticket?.progress??(active?progress:item.progress??0);
      part.root.visible = true;
      part.root.position.x = x;
      if (!fixed) part.restored = null;
      else part.restored ??= active ? state.restoredAt ?? time : -Infinity;
      part.animate({
        state, bay, x, t, dt:delta, reduced, reset, target:item.target, alternate:item.alternate, archive:!active&&fixed,
        bar:item.sample?.target,
        a:fixed || step ? 1 : travel,
        b:fixed ? 1 : step ? travel : 0,
        after:fixed ? reduced ? Infinity : Math.max(0, time-part.restored) : 0,
        errors:Math.min(4, item.errors ?? state.jobErrors ?? 0),
        pressure:active||state.plant ? state.pressure ?? 0 : 0,
      });
      if (active && !fixed && (state.scan || state.precision || state.shock > 0)) {
        const remote = type === 'fire';
        const tint = state.precision ? locked : state.scan ? inspection : orange;
        const intensity = state.precision || state.scan ? .28 : .31*state.shock;
        kit.sparks.emit(remote ? item.target/60-.23 : x, points[type], remote ? .54 : .259,
          remote ? .177 : .303, 0, 0, 0, type==='thermal' ? -1 : 0, tint, intensity);
      }
    }
    if(state.plant) {
      for(const item of sites(state))show(item,item.index===state.index);
    }else{
      for (const item of state.history ?? []) if (item.bay !== job.bay) show(item, false);
      if(state.phase!=='listen')show(job, true);
    }
    kit.wash.show(state,t,delta,kit.drops,splashAt);
    for (const layer of layers) layer.flush();
  }
  return { update, splashAt, get plume(){return kit.plume}, get jet(){return kit.jet} };
}
