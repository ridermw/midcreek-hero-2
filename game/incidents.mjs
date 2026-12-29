import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { painted, seeded } from './fabrication.mjs';

const tau = Math.PI * 2;
const { sin, cos, sqrt } = Math;
const ramp = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
const steel = 0xb6c3ca, nickel = 0x81959d, copper = 0xd68c42, black = 0x0d151d;
const enamel = 0x344753, rubber = 0x19232a, white = 0xe6eae0, blue = 0x029f9c;
const yellow = 0xffb51a, red = 0xf0391c, good = 0x50ffcd, bad = 0xff3215;

function mount(parent, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

// One paint sheet and a second UV set indexing the roughness/metalness of
// rubber, enamel and bare metal. Each mechanically rigid assembly is one draw.
const legends = ['CHW  /  IN', 'AIR   02', 'A   /   B', 'ATS   01', 'LINK', 'IG-541', 'CUT', 'GAS'];
function finishes() {
  const map = typeof document === 'undefined' ? null : painted(256, 576, c => {
    c.fillStyle = 'white';
    c.fillRect(0, 0, 256, 576);
    c.fillStyle = '#15232c';
    c.textAlign = 'center';
    c.font = 'bold 46px monospace';
    legends.forEach((name, i) => c.fillText(name, 128, 112 + 64 * i, 238));
  });
  const surface = new THREE.DataTexture(new Uint8Array([
    0, 178, 5, 255, 0, 98, 54, 255, 0, 80, 205, 255,
  ]), 3, 1);
  surface.channel = 1;
  surface.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    map, vertexColors: true, roughness: 1, metalness: 1, metalnessMap: surface, roughnessMap: surface,
  });
}

class Assembly {
  pieces = [];

  add(geometry, paint, x, y, z, label) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    const color = new THREE.Color(paint);
    const finish = paint === rubber || paint === black ? 0 : [steel, nickel, copper].includes(paint) ? 2 : 1;
    const uv = g.attributes.uv;
    const tint = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3);
    const surface = new THREE.BufferAttribute(new Float32Array(uv.count * 2), 2);
    const row = legends.indexOf(label);
    for (let i = 0; i < uv.count; i++) {
      tint.setXYZ(i, color.r, color.g, color.b);
      surface.setXY(i, (finish + .5) / 3, .5);
      if (row < 0) uv.setXY(i, .5, .95);
      else uv.setY(i, (7 - row + uv.getY(i)) / 9);
    }
    g.setAttribute('color', tint);
    g.setAttribute('uv1', surface);
    this.pieces.push(g);
  }

  box(color, x, y, z, w, h, d, bevel = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d);
    this.add(g.rotateZ(roll), color, x, y, z);
  }

  label(name, color, x, y, z, w, h) {
    this.add(new THREE.PlaneGeometry(w, h), color, x, y, z, name);
  }

  cylinder(color, x, y, z, r, d, sides = 24, upright = false) {
    const g = new THREE.CylinderGeometry(r, r, d, sides);
    this.add(upright ? g : g.rotateX(tau / 4), color, x, y, z);
  }

  ring(color, x, y, z, r, section) {
    this.add(new THREE.TorusGeometry(r, section, 8, 40), color, x, y, z);
  }

  hose(color, radius, points) {
    const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(path, points.length * 3, radius, 8), color, 0, 0, 0);
  }

  bolts(w, h, z, y = 0) {
    for (const x of [-w, w]) for (const dy of [-h, h]) {
      this.cylinder(black, x, y + dy, z, .015, .006, 12);
      this.cylinder(steel, x, y + dy, z + .004, .011, .008, 6);
      this.box(rubber, x, y + dy, z + .0082, .013, .0025, .001, 0, dy * 3);
    }
  }

  build(parent, material, ...position) {
    const mesh = new THREE.Mesh(mergeGeometries(this.pieces), material);
    mesh.receiveShadow = true;
    return mount(parent, mesh, ...position);
  }
}

function lamp(parent, x, y, z, width, height) {
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  mount(parent, new THREE.Mesh(new THREE.BoxGeometry(width, height, .006), material), x, y, z);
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

// Camera-facing quads with world-space trails (projected velocity), rolling
// vapor volumes, or upright tongues of fire. Each family is one instanced draw.
function particles(parent, flow, capacity, vertex, fragment, order, additive = false, segments = 1) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2, segments, segments === 1 ? 1 : segments*2);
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
    side: segments === 1 ? THREE.FrontSide : THREE.DoubleSide,
    forceSinglePass: true,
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

const vapor = `
  float s = sin(shape.y), c = cos(shape.y);
  point.xy += mat2(c,s,-s,c) * vec2(p.x,p.y * shape.x) * center.w;
`;

// Integrate three slices of a noisy sphere, packed into a single RGB sample.
const smoke = `
  void main() {
    float r = dot(p,p);
    if (r > 1.) discard;
    vec2 uv = p * .31 + seed;
    vec2 twist = texture2D(field, uv * .64 + clock * .035).rg - .5;
    vec3 n = texture2D(field, uv + twist * .27 - vec2(0., clock * .056)).rgb;
    vec3 depth = vec3(.64, .92, .64) - r + (n - .5)*1.23;
    vec3 density = smoothstep(vec3(.01), vec3(.62), depth);
    float column = dot(density, vec3(.51, .8, .54)) * (1.-smoothstep(.54,1.,r));
    float light = .57 + .88*n.g + .43*(density.b - density.r) + .36*r;
    gl_FragColor = vec4(tint.rgb * light, 1.-exp(-column*tint.a));
`;

const spark = `
  void main() {
    float r = max(0., 1. - dot(p,p));
    gl_FragColor = vec4(tint.rgb, tint.a * r * r);
`;

const drop = `
  void main() {
    float r = dot(p,p);
    float glint = smoothstep(.32,.92,1. - 2.1 * length(p + vec2(.32,.17)));
    vec3 water = mix(tint.rgb, vec3(1.36,1.71,1.82), glint + smoothstep(.52,1.,r) * .32);
    gl_FragColor = vec4(water, tint.a * (1. - smoothstep(.52,1.,r)));
`;

const spill = `
  uniform vec2 impact;
  uniform vec4 strikes[2];
  uniform float drip;
  #ifdef FLOOR_REFLECTION
    uniform mat4 mirrorPose;
    uniform sampler2D mirrorImage;
  #endif
  vec2 wave(vec2 d, float offset) {
    float r = length(d);
    float phase = r * 59. - clock * 15. + offset;
    return d / max(.001, r) * cos(phase) * exp(-6.9*r);
  }
  vec2 wake(vec2 d, float age) {
    float r = length(d);
    float crest = r - .085 - .62 * age;
    float fade = (1.-smoothstep(.08,.72,age)) * (1.-smoothstep(.024,.122,abs(crest)));
    return d / max(.001,r) * cos(crest*62.) * fade;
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
    vec2 rimNormal = vec2(dFdx(edge),dFdy(edge));
    vec2 wind = texture2D(field,q*1.15+vec2(clock*.044,0.)).rg-.5;
    if (mask < .001) discard;
    vec2 off = q - impact + .024*wind;
    vec2 rings = wave(off,0.) + wave(off+vec2(.069,.026),1.)*.36 + wave(off-vec2(.038,.079),2.)*.29;
    vec2 slope = rings * strength * .145 + wind * (.008+.039*strength);
    if (drip >= 0.) slope += wake(off,drip)*.042;
    for (int i=0; i<2; ++i) {
      vec4 hit = strikes[i];
      if (hit.w > 0.) slope += wake(world.xz-hit.xy,clock-hit.z)*.099*hit.w;
    }
    float rim = 1. - smoothstep(.0005,.005+aa,abs(edge-.005));
    float meniscus = rim * smoothstep(.36,.74,n.g+.24*(n.b-.5));
    slope += .088*meniscus*normalize(q+vec2(.001));
    vec3 normal = normalize(vec3(slope.x, 1., slope.y));
    vec3 eye = normalize(cameraPosition - world);
    vec3 reflected = reflect(-eye, normal);
    float fresnel = pow(1.-clamp(dot(normal,eye),0.,1.), 3.);
    float gloss = .45 + .33*fresnel;
    vec3 liquid = vec3(.018,.046,.061);
    #ifdef FLOOR_REFLECTION
      vec2 offset = world.xz + .46*slope;
      vec4 projected = mirrorPose * vec4(offset.x,-offset.y,0.,1.);
      vec2 uv = projected.xy / max(.001,projected.w);
      vec3 hall = textureLod(mirrorImage,clamp(uv,.001,.999),.16+length(slope)*2.).rgb;
      liquid = vec3(.003,.010,.014) + min(hall,vec3(3.))*vec3(.85,.965,1.);
      gloss += .14;
    #else
      float panel = pow(abs(cos(reflected.x*7. + reflected.z*4.)), 92.);
      liquid += vec3(.14,.19,.22)*(panel+fresnel);
    #endif
    float crest = smoothstep(.023,.125,length(slope));
    float glint = meniscus * smoothstep(-.4,.88,rimNormal.y/max(.0001,length(rimNormal)));
    liquid *= .54+.46*smoothstep(0.,aa+.01,edge);
    liquid += vec3(.68,.91,1.)*(glint*.53+crest*crest*.48);
    float opacity = gloss * (1.-wear*.5) + .18*rim + .15*crest;
    gl_FragColor = vec4(liquid,mask*min(.94,opacity));
`;

const cyan = [.061,.33,.42], foam = [.54,.89,1.03];
const gravity = 9.81;
const flight = (h, vy) => (vy + sqrt(vy * vy + 2 * gravity * h)) / gravity;

// A wet sole makes a travelling wave only when it plants, not every frame
// while it is standing in the puddle. Keep the strike fixed in world space.
function wetSteps(scene) {
  const strikes = [new THREE.Vector4(0,0,0,0), new THREE.Vector4(0,0,0,0)];
  const crew = scene.parent?.getObjectByName('Technician') ?? scene;
  const shoes = crew.getObjectsByProperty('name', 'Boot');
  const point = new THREE.Vector3();
  let planted = 0, shift;
  return (state, t, dt) => {
    if (state.reduced || state !== shift) {
      shift = state;
      planted = 0;
      for (const hit of strikes) hit.w = 0;
    }
    if (state.reduced || dt <= 0 || state.frozen || state.inspect != null || state.station != null) return strikes;
    for (let i=0; i<strikes.length; i++) {
      const hit = strikes[i];
      if (t-hit.z > .72) hit.w = 0;
      if (!state.wet) {
        planted = 0;
        continue;
      }
      const shoe = shoes[i];
      if (shoe) shoe.localToWorld(point.set(0,0,.08));
      else if (!i && !shoes.length && Number.isFinite(state.player+state.lane)) point.set(state.player/60, 0, state.lane/60);
      else continue;
      if (point.y > .026) planted &= ~(1 << i);
      if (point.y < .012 && !(planted & (1 << i))) {
        hit.set(point.x,point.z,t,state.wet);
        planted |= 1 << i;
      }
    }
    return strikes;
  };
}

function splash(kit, hit, t, x, wear) {
  const age = t-hit.z;
  if (!hit.w || age > .23) return;
  const dx = hit.x - x + .115, dz = hit.y - .715;
  const bank = Math.min(Math.hypot(dx*.75,dz), Math.hypot((dx+.45)*.66,dz-.02)+.2,
    Math.hypot((dx-.5)*.85,dz-.08)+.21);
  if (bank > .52-.13*wear) return;
  for (let i=0; i<24; i++) {
    const { a, b, c } = kit.seeds[i];
    const speed = .45+.76*c;
    const height = .011+age*(speed-.5*gravity*age);
    if (height < .01) continue;
    const r = .074+age*(.24+.59*b);
    kit.drops.emit(hit.x+r*cos(a*tau),height,hit.y+r*sin(a*tau),.003+.005*c,
      .003*cos(a*tau),.006*(speed-gravity*age),.003*sin(a*tau),0,foam,.78*hit.w);
  }
}

function spray(drops, x, t, pressure, seeds, landing) {
  for (let i = 0; i < seeds.length; i++) {
    const { a, b, c, d } = seeds[i];
    const rebound = i >= 160, core = i < 44;
    let vx, vy, vz, age, size, sx = x, y = .46, z = .21;
    if (rebound) {
      sx += landing.x;
      z = landing.y;
      y = .009;
      vx = cos(tau * a) * (.28 + b);
      vz = sin(tau * a) * (.28 + b);
      vy = .35 + .93 * c;
      age = (t * gravity / (2 * vy) + d) % 1 * 2 * vy / gravity;
      size = .002 + b * .004;
    } else {
      const spread = core ? .018 : .28 + .46 * d;
      vx = (-.35 + spread * (a - .5)) * pressure;
      vy = (.44 + spread * (b - .5)) * pressure;
      vz = (1.7 + spread * (c - .5)) * pressure;
      const duration = flight(y, vy);
      // A stable emission cadence avoids a phase jump as the valve closes.
      age = (t * (core ? 2.82 : 2.56 + a * .6) + (core ? i / 44 : d)) % 1 * duration;
      size = core ? .015 - age * .019 : .0025 + .007 * c;
    }
    const drag = core ? .008 : .0035 * b;
    const sway = .019 * age * sin(72 * (t - age));
    drops.emit(sx + vx * age + sway, y + age * (vy - gravity * .5 * age), z + vz * age,
      size * sqrt(pressure), vx * drag, (vy - gravity * age) * drag, vz * drag, 0,
      rebound || b > .73 ? foam : cyan, pressure * (core ? .88 : .8));
  }
}

function coolant(parent, kit) {
  const valve = mount(parent, new THREE.Group(), 0, .63);
  const body = new Assembly();
  body.box(enamel, 0, 0, .071, .565, .504, .146, .019);
  body.box(black, 0, 0, .145, .531, .476, .016, .01);
  body.bolts(.242, .211, .155);
  body.label('CHW  /  IN', white, -.093, .196, .154, .207, .047);
  body.hose(blue, .034, [[-.206,.09,-.02],[-.206,.09,.172],[-.167,0,.185],[0,0,.185]]);
  body.hose(blue, .036, [[0,0,.181],[0,-.182,.181],[0,-.30,.166],[0,-.32,-.015]]);
  body.cylinder(copper, 0, 0, .176, .081, .067, 8);
  body.cylinder(steel, 0, 0, .208, .042, .049, 6);
  for (const dy of [-.125, -.214]) body.cylinder(steel, 0, dy, .181, .052, .048, 8, true);
  body.cylinder(black, 0, -.17, .181, .045, .042, 16, true);
  body.cylinder(nickel, .182, .101, .172, .077, .055);
  body.cylinder(white, .182, .101, .201, .068, .006, 40);
  body.ring(steel, .182, .101, .201, .068, .005);
  for (let i = 0; i <= 18; i++) {
    const a = (i - 9) * .26;
    body.box(i > 14 ? red : black, .182 + .052*sin(a), .101 + .052*cos(a), .205,
      .004, i % 3 ? .008 : .016, .002, 0, -a);
  }

  const needle = new Assembly();
  needle.box(red, .021, 0, 0, .059, .006, .002);
  needle.cylinder(black, 0, 0, 0, .008, .006, 12);
  const gauge = needle.build(valve, kit.finish, .182, .101, .207);
  body.box(nickel, .17, -.098, .156, .151, .059, .009, .004);
  body.box(black, .17, -.098, .161, .134, .044, .008);
  const status = lamp(valve, .17, -.098, .167, .114, .026);
  body.build(valve, kit.finish).castShadow = true;

  const grip = new Assembly();
  grip.ring(red, 0, 0, 0, .109, .016);
  for (let i = 0; i < 5; i++) {
    const a = tau * i / 5;
    grip.box(red, -.06*sin(a), .06*cos(a), 0, .019, .093, .02, .005, a);
  }
  grip.box(white, 0, .108, 0, .029, .034, .033, .006);
  grip.cylinder(red, 0, 0, 0, .038, .034);
  grip.cylinder(steel, 0, 0, .019, .024, .012, 6);
  const wheel = grip.build(valve, kit.finish, 0, 0, .241);
  const collar = new Assembly();
  collar.cylinder(blue, 0, 0, 0, .058, .072, 24, true);
  for (const sign of [-1, 1]) {
    collar.cylinder(nickel, 0, .03 * sign, 0, .06, .011, 24, true);
    collar.cylinder(steel, .063 * sign, 0, .021, .013, .029, 6);
  }
  collar.box(steel, 0, 0, 0, .155, .046, .021, .005);
  const seal = collar.build(valve, kit.finish, 0, -.17, .181);
  const park = parkable(valve, kit.finish);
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
  water.impact = { value:new THREE.Vector2() };
  water.drip = { value:-1 };
  water.strikes = { value:null };
  return ({ a, b, t, x, errors, archive, pressure: strain }) => {
    const close = ramp(.18, .74, a);
    const fit = ramp(.22, .74, b);
    wheel.rotation.z = .49 - tau * 1.23 * close;
    gauge.rotation.z = -.35 + 4.2 * close;
    seal.position.z = .181 + .122 * (1 - fit);
    seal.rotation.y = 1.2 * (1 - fit);
    const pressure = (1 - ramp(.26, .83, a)) * (1 + .17 * strain);
    const range = pressure * flight(.46, .44 * pressure);
    landing.set(-.35 * range, .21 + 1.7 * range);
    water.impact.value.set(landing.x - slick.position.x, landing.y - slick.position.z);
    water.strength.value = pressure;
    water.wear.value = ramp(.25, 1, b) * (1 - .12 * errors);
    water.strikes.value = kit.strikes;
    for (const hit of kit.strikes) splash(kit, hit, t, x, water.wear.value);
    water.drip.value = -1;
    if (a >= .83 && fit < .64) {
      const age = Math.max(0,t%1.14-.18);
      const fall = flight(.45,0);
      if (age < fall) kit.drops.emit(x-age*.121, .46-.5*gravity*age*age, .23+age*.52,
        .003+.007*ramp(0,.18,t%1.14), 0, -.004-.029*age, .001, 0, foam, .91);
      else {
        water.impact.value.set(-fall*.121-slick.position.x,.23+fall*.52-slick.position.z);
        water.drip.value = age-fall;
      }
    }
    status.setHex(fit > .9 ? good : close > .85 ? yellow : bad);
    if (pressure > 0) spray(kit.drops, x, t, pressure, kit.seeds, landing);
    park(archive);
    seal.visible = !archive && b > .18;
  };
}

const lint = `
  void main() {
    vec4 n = texture2D(field, p * .51);
    float radius = length(p);
    float dirt = n.r + n.g*.35 + .42*n.b + .18*radius - p.x*.095 - p.y*.22;
    float clump = smoothstep(.84,1.14,dirt - strength*(.85 + n.r));
    float fibre = texture2D(field, p * vec2(.61,2.3) + .12*n.r).a;
    vec3 dust = vec3(.53,.405,.265) * (.13 + .92*fibre + n.b * .36);
    float veil = wear * (.27+.17*radius) * smoothstep(.23,.32,radius);
    float opacity = (clump + veil) * (1.-smoothstep(.91,.97,radius));
    gl_FragColor = vec4(mix(dust,vec3(.109,.234,.28),wear),opacity);
`;

const specks = `
  void main() {
    vec4 n = texture2D(field,p*.54);
    float debris = smoothstep(.68,.77,n.b)*n.a + smoothstep(.55,.83,n.r)*.37;
    float edge = 1.-smoothstep(.44,.99,length(p));
    gl_FragColor = vec4(vec3(.054,.032,.02), edge * debris * strength * (1.+.23*wear));
`;

const dirt = [.43,.31,.18], warm = [.81,.34,.089], draft = [.39,.69,.74];
function airflow(kit, x, t, spin, heat, after) {
  // Thermal plumes curl up the side rails. As the intake recovers, the same
  // suspended motes turn inwards and accelerate into the swept blades.
  for (let i=0; i<21; ++i) {
    const { a, b, c } = kit.seeds[i];
    const u = (t*(.69+.18*a)+c)%1;
    const lane = i%3-1;
    const w = 6.2*u+2.7*lane+1.31*t;
    const dx = lane*.151+.033*sin(w)+.054*(a-.5);
    const y = 1.69+.698*u;
    const z = .202+.051*cos(w)+.13*u;
    const fade = sin(Math.PI*u)*(1-ramp(.53,1.25,after));
    if (spin < 1) kit.cloud.emit(x+dx,y,z,.029+.048*u,2.63,-.24*cos(w),0,
      b,warm,.088*fade*(1-spin)*heat);
    const radius = .112+.24*(1-u*u)+.072*b;
    const turn = a*tau+2.4*u*u;
    const vx = spin*(radius*cos(turn)-dx);
    const vy = spin*(1.48+radius*sin(turn)-y);
    const vz = spin*(.24+.55*(1-u*u)-z);
    kit.sparks.emit(x+dx+vx,y+vy,z+vz,.003+.004*b,-.009*spin*sin(turn),.012-.009*spin,
      -.046*spin*u,0,spin > .45 ? draft : warm,fade*(.39+.16*heat));
  }
}

function thermal(parent, kit) {
  const fan = mount(parent, new THREE.Group(), 0, 1.48);
  const body = new Assembly();
  body.box(enamel, 0, 0, .074, .608, .607, .156, .022);
  body.box(nickel, 0, 0, .153, .585, .585, .015, .007);
  body.bolts(.257, .257, .164);
  body.cylinder(black, 0, 0, .164, .273, .014, 48);
  body.ring(rubber, 0, 0, .181, .262, .021);
  body.ring(steel, 0, 0, .203, .26, .009);
  for (const r of [.089, .132, .176, .218, .25]) body.ring(steel, 0, 0, .219, r, .0037);
  for (const dir of [-1,1]) body.box(nickel, 0, 0, .225, .009, .695, .009, 0, dir*tau/8);
  body.cylinder(enamel, 0, 0, .227, .066, .024);
  body.cylinder(steel, 0, 0, .241, .045, .008, 12);
  body.cylinder(black, 0, 0, .248, .022, .008, 6);
  body.box(black, 0, -.32, .098, .477, .073, .134, .011);
  body.label('AIR   02', white, -.115, -.319, .166, .161, .042);
  body.build(fan, kit.finish).castShadow = true;
  const status = lamp(fan, .115, -.319, .168, .18, .02);
  const park = parkable(fan, kit.finish);
  const rotor = new Assembly();
  const blade = new THREE.Shape();
  blade.moveTo(.035, .008);
  blade.bezierCurveTo(.072,.064, .117,.137, .202,.122);
  blade.bezierCurveTo(.219,.104, .234,.045, .234,.011);
  blade.bezierCurveTo(.118,.067, .123,-.011, .035,-.03);
  blade.closePath();
  for (let i = 0; i < 7; ++i) {
    const g = new THREE.ExtrudeGeometry(blade, {
      depth:.007, curveSegments:6, bevelSegments:1, bevelThickness:.003, bevelSize:.002,
    });
    rotor.add(g.rotateX(-.16).rotateZ(tau*i/7), i ? 0x88acb6 : blue, 0, 0, 0);
  }
  const wheel = rotor.build(fan, kit.finish, 0, 0, .192);
  const filter = film(fan, kit, .51, .51, 0, 0, .21, lint);
  const residue = film(parent, kit, 1.05, .59, 0, .006, .451, specks, true);
  return ({ a, b, t, dt, x, errors, reduced, archive, pressure, after }) => {
    const clear = ramp(.17, .8, a), spin = ramp(.23, .84, b);
    const speed = (1 - clear) * (1.54 + 1.12*sin(6*t)) + spin * 11;
    wheel.rotation.z -= dt * speed;
    filter.visible = clear < 1 || spin > 0 && !reduced && !archive;
    filter.material.uniforms.strength.value = clear;
    filter.material.uniforms.wear.value = spin;
    residue.visible = clear > 0;
    residue.material.uniforms.strength.value = .68 * clear;
    residue.material.uniforms.wear.value = errors;
    status.setHex(spin > .68 ? good : clear > .92 ? yellow : bad);
    park(archive);
    if (!archive && after < 1.25) airflow(kit,x,t,spin,1+.46*pressure,after);
    if (!reduced && clear > 0 && a < 1) for (let i = 0; i < 31; i++) {
      const { a: side, b: depth, c } = kit.seeds[i];
      const u = (a - .15 - c*.46)*2.45;
      if (u < 0 || u > 1) continue;
      kit.cloud.emit(x+(side-.5)*(.41+u*.48), 1.54+.12*c-1.48*u*u, .25+u*depth*.52,
        .014+.042*u, .88, 3*u, 0, c, dirt, .59*(1-u));
    }
  };
}

function power(parent, kit) {
  const panel = mount(parent, new THREE.Group(), 0, 1.16);
  const box = new Assembly();
  box.box(enamel, 0, 0, .076, .571, .555, .158, .02);
  box.box(white, 0, .073, .156, .55, .374, .029, .014);
  box.bolts(.244,.157,.17,.073);
  box.box(black, 0, .049, .174, .238, .273, .023, .01);
  for (const dir of [-1,1]) {
    box.box(nickel, .068*dir, .049, .187, .033, .236, .01, .004);
    box.box(black, .068*dir, .049, .192, .023, .208, .006);
    box.hose(dir < 0 ? rubber : 0xbf581e, .022, [
      [.148*dir,.24,.09],[.148*dir,.336,.09],[.198*dir,.396,.052],[.198*dir,.4,-.012],
    ]);
    box.cylinder(nickel, .148*dir, .286, .09, .035, .034, 8, true);
  }
  box.label('ATS   01', yellow, -.171, .164, .172, .101, .043);
  box.label('A   /   B', yellow, 0, .211, .172, .205, .043);
  const bolt = new THREE.Shape();
  bolt.moveTo(0,.051);
  for (const [x,y] of [[-.028,-.004],[-.005,-.004],[-.014,-.052],[.029,.012],[.006,.012],[.023,.051]]) bolt.lineTo(x,y);
  box.box(yellow, -.181, .035, .172, .09, .134, .006, .003);
  box.add(new THREE.ShapeGeometry(bolt), black, -.181, .035, .176);
  box.box(black, .174, .109, .174, .093, .087, .008);
  const feed = lamp(panel, .174, .109, .179, .071, .061);
  const lever = new Assembly();
  for (const sign of [-1,1]) lever.box(steel, sign*.068, 0, .033, .023, .027, .083, .004);
  lever.box(yellow, 0, 0, .072, .205, .053, .047, .009);
  for (let i = -3; i <= 3; i++) lever.box(black, i*.021, 0, .095, .009, .039, .004);
  const handle = lever.build(panel, kit.finish, 0, .05, .181);

  box.box(black, 0, -.19, .162, .548, .134, .057, .009);
  box.label('LINK', white, .186, -.145, .191, .089, .027);
  for (let i=0; i<8; i++) {
    const x = -.219 + .044*i;
    box.box(nickel, x, -.204, .191, .041, .045, .009);
    box.box(black, x, -.205, .196, .034, .032, .007);
    if (i % 3 !== 1) continue;
    box.box(blue, x, -.206, .203, .027, .027, .031);
    box.hose(i === 4 ? yellow : blue, .008, [[x,-.21,.214],[x,-.254,.241],[x-.056,-.378,.173],[-.245,-.313,.084]]);
  }
  box.cylinder(steel, .187, -.199, .199, .046, .018);
  box.build(panel, kit.finish).castShadow = true;
  const button = mount(panel, new THREE.Mesh(new THREE.CylinderGeometry(.034,.034,.029,24),
    new THREE.MeshBasicMaterial({ toneMapped:false })), .187, -.199, .219);
  button.rotation.x = tau/4;
  const led = new Assembly();
  for (let i=0; i<8; i++) led.box(white, -.219+i*.044, -.156, .194, .03, .014, .006);
  const ports = led.build(panel, new THREE.MeshBasicMaterial({color:good, toneMapped:false}));
  const park = parkable(panel, kit.finish);
  const singe = film(panel, kit, .165, .085, -.146, .221, .173, specks);
  return ({ a, b, errors, archive }) => {
    const transfer = ramp(.31,.62,a);
    handle.rotation.x = -.85 + transfer * 1.76;
    feed.setHex(transfer < .72 ? bad : good);
    button.position.z = .219 - .014 * (ramp(.25,.43,b)-ramp(.52,.67,b));
    button.material.color.setHex(b > .41 ? good : transfer > .72 ? yellow : 0x344351);
    const count = Math.ceil(8 * ramp(.42, .9, b));
    ports.geometry.setDrawRange(0, count * ports.geometry.attributes.position.count / 8);
    singe.material.uniforms.wear.value = errors;
    park(archive);
  };
}

// Fold each flame out from the vent in rack space. Its rim, root and rising
// column have different depth even when viewed from the end of the aisle.
const tongues = `
  float y = .5 + .5*p.y;
  float curl = seed*12. + y*6.4 - clock*3.1;
  float angle = shape.z + .51*y*sin(curl);
  vec2 span = vec2(cos(angle),sin(angle));
  vec2 crossSection = center.w*p.x*span;
  crossSection += .087*(1.-p.x*p.x)*vec2(-span.y,span.x);
  crossSection += y*vec2(shape.y + .047*sin(curl), .082*cos(curl+1.7));
  point.xyz += mat3(modelViewMatrix)*vec3(crossSection.x,y*shape.x,crossSection.y);
`;

// Advect two differently scaled noise fields through one another. Each sheet
// has an independent root, lean and heat profile, not a repeating flipbook.
const flame = `
  void main() {
    float y = p.y*.5+.5;
    vec2 uv = vec2(p.x*.31, y*.82-clock*.61) + seed;
    vec2 bend = texture2D(field,uv*.57 + clock*.056).rg - .5;
    vec2 q = uv + bend*.27;
    vec3 n = texture2D(field,q).rgb;
    float roll = texture2D(field, q*1.85+vec2(0.,clock*.23)).r;
    float lateral = p.x + (.24+.91*y)*bend.x;
    float plume = 1.-y-abs(lateral)*.67;
    float fuel = 1.08*(n.r-.5)+.47*(roll-.5)+.28*(n.b-.5);
    float heat = plume + fuel * (.66+.75*y) - .22;
    float alpha = smoothstep(-.14,.085,heat) * (1.-smoothstep(.67,1.,abs(p.x)));
    float root = .018 + abs(lateral)*.11 + .09*(n.g-.5);
    alpha *= smoothstep(root,root+.063,y)*(1.-smoothstep(.79,1.,y));
    vec3 color = mix(vec3(.88,.042,.001),vec3(1.51,.226,.004),smoothstep(.01,.37,heat));
    color = mix(color,vec3(4.5,2.6,.21),smoothstep(.22,.61,heat));
    color += vec3(4.8,3.5,1.59)*smoothstep(.51,.8,heat)*(1.-smoothstep(.12,.62,y));
    gl_FragColor = vec4(color*tint.rgb, alpha*tint.a);
`;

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
  body.box(enamel, 0, .498, .334, .144, .942, .123, .013);
  body.box(yellow, 0, .834, .334, .151, .068, .132, .007);
  body.hose(rubber, .018, [[.116,1.017,.32],[.103,.848,.305],[.061,.559,.29],[.068,.03,.311]]);
  body.box(enamel, 0, 1.139, .36, .434, .391, .198, .022);
  body.box(red, 0, 1.139, .451, .414, .356, .039, .013);
  body.box(black, 0, 1.123, .468, .378, .302, .024, .008);
  body.bolts(.167, .124, .481, 1.124);
  body.label('IG-541', white, -.049, 1.221, .481, .158, .049);
  body.label('CUT', white, -.111, 1.113, .481, .087, .038);
  body.label('GAS', yellow, .113, 1.113, .481, .087, .038);
  body.cylinder(nickel, 0, 1.113, .488, .066, .023);
  body.ring(yellow, 0, 1.113, .497, .061, .007);
  for (const sign of [-1,1]) {
    body.box(red, .19*sign, 1.107, .488, .025, .205, .087, .012);
    body.box(steel, .19*sign, 1.11, .535, .026, .123, .017, .007);
  }
  body.build(stand, kit.finish).castShadow = true;
  const status = lamp(stand, .079, 1.22, .485, .076, .035);
  const plunger = new Assembly();
  plunger.cylinder(black, 0, 0, -.017, .033, .04);
  plunger.cylinder(red, 0, 0, 0, .049, .029);
  plunger.ring(red, 0, 0, .014, .044, .005);
  plunger.box(white, 0, 0, .016, .008, .059, .004);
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

const orange = [1.35,.18,.024], gold = [2.9,1.04,.065], fireWhite = [1,1,1];
const ash = [.063,.072,.083], coal = [.027,.022,.024], smokeHeat = [.47,.149,.047];
const gas = [.81,1.12,1.25], frost = [.48,.62,.68];

function combustion(kit, x, t, heat, release, pressure) {
  if (heat > 0) {
    const height = (.79 + .21*heat) * (1 + .17*pressure);
    kit.sparks.emit(x, .99, .18, .76*heat, 0, .25, 0, 0, orange, .29*heat);
    kit.sparks.emit(x, .63, .225, .235*heat, .21, 0, 0, 0, orange, .41*heat);
    for (let i=0; i<5; i++) {
      const high = i === 2 ? 1.91 : 1.07+.36*sin(i*4.7);
      const lean = .096*cos(i+1.8*t) + (i-2)*.05*ramp(.26,.59,release);
      kit.flames.emit(x + .097*(i-2), .489+.027*cos(i*7), .158+.036*sin(i*2),
        (.25+.041*sin(i*3.6))*height, high*height*heat, lean, .52*(2-i),
        i*.279, fireWhite, .94);
    }
    for (let i=0; i<24; i++) {
      const { a, b, c } = kit.seeds[i];
      const age = (t*(.71+a*.4)+c)%1;
      kit.sparks.emit(x+(a-.5)*.69+.123*sin(b*9+age*5), .74+heat*age*1.78, .31+b*.138,
        .004+.007*c, .012*sin(b*9+age*5), .023*a, 0, 0, gold, .94*(1-age)*heat);
    }
  }
  // Let the existing smoke leave the rack; stop only the new emissions.
  for (let i=0; i<24; i++) {
    const { a, b, c } = kit.seeds[i];
    const age = (t*.422 + i/24)%1;
    const left = 1-ramp(.37,.68,release-age*1.58);
    if (!left) continue;
    const radius = .172 + (.36+.22*b)*age;
    const drift = age*.32+.12*sin(age*6+t*1.3) + (a-.5)*.47;
    kit.cloud.emit(x+drift, 1.06+age*2.79, .172+.236*b+age*.24, radius, 1.21, c*4-age, 0, a,
      age < .27&&heat>.14 ? smokeHeat : c > .5 ? coal : ash,
      left * (.58+.13*pressure) * (1-ramp(.61,1,age)));
  }
}

function suppression(kit, x, t, release) {
  if (release < .22 || release > 2.22) return;
  for (let i=0; i<52; i++) {
    const { a, b, c } = kit.seeds[i];
    const age = (t*2.49 + i/52)%1;
    const born = release - age*.29;
    const jet = ramp(.22,.31,born) * (1-ramp(.68,.88,born));
    if (jet <= 0) continue;
    const side = i%2 ? -1 : 1;
    kit.gas.emit(x+side*.19+(a-.5)*age*1.01+.088*age*sin(t*5+i*.3),
      1.99 - 1.83*age, .256+age*b*.45,
      .032+age*(.33+.32*c), 1.42, (a-.5)*.83, 0, b, age < .43 ? gas : frost,
      jet * (.54-.32*age));
  }
  for (let i=0; i<24; i++) {
    const { a, b, c } = kit.seeds[i];
    const age = (release - .49 - .36*b)*.76;
    if (age <= 0 || age >= 1) continue;
    const spread = .19+age*(1.1+.6*c);
    kit.gas.emit(x+cos(a*tau)*spread, .161+age*.18*b, .33+Math.abs(sin(a*tau))*spread*.88,
      .29+.45*age, .59, .39*(c-.5), 0, a, frost, .44*(1-age)*ramp(0,.09,age));
  }
}

function fire(parent, kit) {
  const operate = remote(parent, kit);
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
  const port = lamp(parent, 0, .857, .179, .297, .009);
  const burn = film(parent, kit, .691, 1.8, 0, 1.109, .046, scorch);
  const char = film(parent, kit, 1.33, .77, 0, .006, .467, specks, true);
  return ({ a, b, t, x, errors, pressure, target, after, archive }) => {
    operate(target, a, b, archive);
    const isolation = ramp(.34,.52,a);
    const heat = (1-.29*isolation) * (1-ramp(.33,.71,b));
    port.setHex(isolation > .6 ? 0x191816 : bad);
    burn.material.uniforms.wear.value = char.material.uniforms.wear.value = errors;
    const release = b + after/1.5;
    if (release < 2.27) combustion(kit, x, t, heat, release, pressure);
    suppression(kit, x, t, release);
  };
}

const stations = { coolant, thermal, power, fire };
const points = { coolant:.63, thermal:1.48, power:1.16, fire:1.12 };
const locked = [.11,1.71,1.32], inspection = [.04,.65,1.23];

export function createIncidents(scene, reflection) {
  const group = mount(scene, new THREE.Group());
  const flow = { field: { value: turbulence() }, clock: { value: 0 } };
  const random = seeded(4771);
  const steps = wetSteps(scene);
  const kit = {
    finish: finishes(), flow, reflection,
    seeds: Array.from({length:232}, () => ({a:random(), b:random(), c:random(), d:random()})),
    cloud: particles(group, flow, 64, vapor, smoke, 2),
    flames: particles(group, flow, 5, tongues, flame, 3, false, 7),
    sparks: particles(group, flow, 32, trail, spark, 4, true),
    gas: particles(group, flow, 76, vapor, smoke, 5),
    drops: particles(group, flow, 280, trail, drop, 5),
  };
  const layers = [kit.cloud, kit.flames, kit.sparks, kit.gas, kit.drops];
  const pool = [];
  let lastTime = 0;

  function update(state, job, time, dt) {
    const reduced = state.reduced;
    const t = reduced ? 1.25 : time;
    const delta = reduced ? 0 : Math.min(dt, Math.max(0, time - lastTime));
    lastTime = time;
    flow.clock.value = t;
    kit.strikes = steps(state,t,delta);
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
      const fixed = !active || done;
      part.root.visible = true;
      part.root.position.x = x;
      if (!fixed) part.restored = null;
      else part.restored ??= active ? state.restoredAt ?? time : -Infinity;
      part.animate({
        x, t, dt:delta, reduced, target:item.target, archive:!active,
        a:fixed || state.step ? 1 : progress,
        b:fixed ? 1 : state.step ? progress : 0,
        after:fixed ? reduced ? Infinity : Math.max(0, time-part.restored) : 0,
        errors:Math.min(4, item.errors ?? state.jobErrors ?? 0),
        pressure:active ? state.pressure ?? 0 : 0,
      });
      if (!fixed && (state.scan || state.precision || state.shock > 0)) {
        const remote = type === 'fire';
        const tint = state.precision ? locked : state.scan ? inspection : orange;
        const intensity = state.precision || state.scan ? .28 : .31*state.shock;
        kit.sparks.emit(remote ? item.target/60-.23 : x, points[type], remote ? .54 : .259,
          remote ? .177 : .303, 0, 0, 0, 0, tint, intensity);
      }
    }
    for (const item of state.history ?? []) if (item.bay !== job.bay) show(item, false);
    show(job, true);
    for (const layer of layers) layer.flush();
  }
  return { update };
}
