import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, DynamicDrawUsage,
  Float32BufferAttribute, MathUtils, Mesh, MeshStandardMaterial, Vector3,
} from 'three';
import { dock } from './motion.mjs';

const { smoothstep } = MathUtils;
const row = n => .206 + n * .0889;
const black = 0x14212b, nickel = 0x83969c, paper = 0xe0dfc8;
const blue = 0x238bc3, aqua = 0x56c5d8, teal = 0x20a58c;
const gold = 0xffba26, amber = 0xe77923, indigo = 0x485788;
const cube = new BoxGeometry();
const ring = Array.from({ length: 6 }, (_, i) => [Math.cos(i*Math.PI/3), Math.sin(i*Math.PI/3)]);
const tangent = new Vector3(), up = new Vector3(), side = new Vector3();

// Transport a round jacket along the spine. The same sweep writes directly
// into the moving tail of the GPU buffers, without rebuilding the loom.
function sweep(position, normal, offset, points, radius, guides) {
  up.set(0, 1, 0);
  for (let i = 0; i < points.length; ++i) {
    const p = points[i];
    tangent.subVectors(points[i+1] ?? p, points[i-1] ?? p).normalize();
    if (guides) up.fromArray(guides, i*ring.length*3);
    side.crossVectors(tangent, up).normalize();
    up.crossVectors(side, tangent);
    for (const [c, s] of ring) {
      const x = up.x*c + side.x*s, y = up.y*c + side.y*s, z = up.z*c + side.z*s;
      normal[offset] = x;
      normal[offset+1] = y;
      normal[offset+2] = z;
      position[offset++] = p.x + radius*x;
      position[offset++] = p.y + radius*y;
      position[offset++] = p.z + radius*z;
    }
  }
}

function makeLoom(plan) {
  const positions = [], normals = [], colors = [], faces = [];
  const paint = new Color();
  let pendant;

  function box(x, y, z, w, h, d, color, roll = 0) {
    const base = positions.length/3;
    const { position, normal } = cube.attributes;
    const c = Math.cos(roll), s = Math.sin(roll);
    paint.setHex(color);
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i)*w, v = position.getY(i)*h;
      const a = normal.getX(i), b = normal.getY(i);
      positions.push(x + c*u - s*v, y + s*u + c*v, z + position.getZ(i)*d);
      normals.push(c*a - s*b, s*a + c*b, normal.getZ(i));
      colors.push(paint.r, paint.g, paint.b);
    }
    for (const i of cube.index.array) faces.push(base + i);
  }

  function cable(path, color, live = false) {
    const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
    const points = live ? curve.getSpacedPoints(30) : curve.getPoints(4*(path.length-1));
    const offset = positions.length, radius = live ? .0074 : .006;
    sweep(positions, normals, offset, points, radius);
    if (live) pendant = new Pendant(points, offset, radius, normals.slice(offset));
    paint.setHex(color);
    const n = ring.length;
    for (let i = 0; i < points.length; i++) for (let j = 0; j < n; j++) {
      colors.push(paint.r, paint.g, paint.b);
      if (i === 0) continue;
      const a = offset/3 + (i-1)*n + j, b = a + (j+1 === n ? 1-n : 1);
      faces.push(a, b, a+n, b, b+n, a+n);
    }
  }

  function ports(x, y, jackets, sign = 1) {
    const width = .032*jackets.length;
    box(x, y, .019, width+.011, .041, .022, nickel);
    box(x, y, .031, width+.003, .034, .009, black);
    return jackets.map((color, i) => {
      const u = x + sign*(i-(jackets.length-1)/2)*.032;
      box(u, y, .045, .024, .025, .028, color);
      box(u, y, .064, .017, .017, .017, color);
      box(u, y+.013, .048, .011, .004, .021, paper);
      return u;
    });
  }

  function clasp(x, y, z, w, tag) {
    const dir = Math.sign(x);
    const jaw = x + dir*(w/2+.005);
    box(jaw, y, (z+.012)/2, .011, .026, z+.004, nickel);
    box(x, y, z+.012, w+.022, .024, .012, black);
    box(jaw, y, z+.018, .012, .014, .006, nickel);
    if (!tag) return;
    const u = x - dir*.033, v = y-.016;
    const roll = dir*.165;
    box(u, v, z+.02, .071, .028, .004, paper, roll);
    box(u-.025, v-.025*roll, z+.023, .012, .021, .003, tag, roll);
    for (const k of [-.011,-.003,.002,.012,.018,.025]) {
      box(u+k, v+k*roll, z+.023, k === .002 ? .006 : .003, .015, .002, black, roll);
    }
  }

  // A train spreads into individual boots at both ends, with a constrained
  // vertical leg and a generous bend below the return bank.
  function train(dir, from, top, to, bottom, jackets, tag = false, spur) {
    const a = row(top), b = row(bottom), height = a-b;
    const first = ports(from, a, jackets, dir);
    const last = ports(to, b, spur ? jackets.slice(0,-1) : jackets, dir);
    if (spur) last.push(...ports(spur[0], row(spur[1]), jackets.slice(-1)));
    const bridge = plan === 'manifold';
    const rail = dir*(bridge ? .293 : .257);
    const z = bridge ? .139 : .088;
    const upper = a - Math.min(.154, height*.38);
    const lower = b + Math.min(.118, height*.29);
    const width = jackets.length*.015;
    if (height > .3) {
      clasp(rail, upper, z, width, tag && jackets[0]);
      clasp(rail, lower, z, width);
    } else clasp(rail+dir*.005, (upper+lower)/2, z+.008, width, tag && jackets[0]);
    jackets.forEach((color, i) => {
      const lane = i-(jackets.length-1)/2;
      const u = first[i], v = last[i], x = rail + dir*.015*lane;
      const y = spur && i === jackets.length-1 ? row(spur[1]) : b;
      const arc = z+.038-.008*lane;
      const slack = .042 + i*.015;
      cable([
        [u,a,.059], [u,a,.09], [u+(x-u)*.2,a-.015+.005*lane,arc],
        [u+(x-u)*.78,a-.04+.011*lane,arc+.004], [x,upper,z],
        [x+dir*.005,(upper+lower)*.5,z+.007], [x,lower,z],
        ...(y < b ? [[x-dir*.003,y+.085,z+.014]] : []),
        [x-dir*.017,y-slack*.48,arc-.009], [v+(x-v)*.42,y-slack,arc+.01],
        [v,y-.024,.103], [v,y,.059],
      ], color);
    });
  }

  function loop(x, top, end, back, low, lean, color, pair) {
    const a = row(top), b = row(back);
    const jackets = pair ? [color, pair] : [color];
    const [left, inner] = ports(x, a, jackets);
    const [right, outer] = ports(end, b, jackets);
    const mid = (x+end)*.5 + lean, r = Math.min(.093, (end-x)*.49);
    const bend = Math.min(.079, (Math.min(a,b)-low)*.32);
    if (pair) cable([
      [inner,a,.06], [inner,a,.093], [inner+.024,a-.053,.122],
      [mid-r*.58,low+.17,.135], [mid,low+.118,.146],
      [mid+r*.78,low+.145,.142], [outer,b-.058,.117], [outer,b,.06],
    ], pair);
    cable([
      [left,a,.06], [left,a,.094], [left-.008,a-.028,.136],
      [(left+mid-r)/2,(a+low)/2,.169], [mid-r,low+bend,.181],
      [mid-r*.66,low+.21*bend,.189], [mid,low,.195], [mid+r*.66,low+.27*bend,.188],
      [mid+r,low+bend,.174], [(right+mid+r)/2,(b+low)/2,.154],
      [right+.006,b-.034,.13], [right,b,.091], [right,b,.06],
    ], color, true);
  }

  switch (plan) {
    case 'trunk':
      train(-1, .018, 19, -.112, 9, [blue,aqua,teal,aqua], true, [-.124,5]);
      train(1, .146, 17, .07, 12, [gold,amber,paper]);
      train(1, .03, 8, .123, 3, [indigo,blue,blue], true);
      loop(-.162, 7, -.004, 6, .374, -.055, gold);
      break;
    case 'thermal':
      train(-1, -.119, 8, -.052, 4, [amber,gold,paper], true, [-.149,3]);
      train(1, .056, 9, .165, 5, [blue,aqua]);
      loop(-.086, 7, .128, 8, .391, .045, aqua, blue);
      break;
    case 'power':
      train(1, .048, 19, .13, 17, [teal,aqua,blue], true);
      train(-1, -.087, 19, -.155, 17, [paper,indigo]);
      train(-1, -.121, 5, -.06, 3, [gold,amber,amber]);
      loop(.004, 5, .165, 4, .38, .036, teal);
      break;
    case 'switch':
      train(1, .069, 18, .105, 7, [gold,gold,paper,amber], true, [.025,4]);
      train(-1, -.126, 19, -.039, 14, [teal,teal,aqua]);
      train(-1, -.032, 11, -.154, 3, [blue,indigo], true);
      loop(-.132, 12, .067, 13, .681, .069, paper);
      break;
    case 'manifold':
      train(-1, -.139, 19, -.113, 15, [gold,paper], true);
      train(1, .096, 7, .089, 4, [teal,aqua]);
      loop(-.048, 19, .107, 19, 1.739, .008, blue);
      break;
    case 'coolant':
      train(-1, -.083, 19, -.132, 12, [aqua,blue,aqua,teal], true, [-.15,10]);
      train(1, .151, 18, .136, 14, [gold,paper,amber], false, [.115,11]);
      loop(-.107, 15, .045, 14, 1.041, .062, gold, paper);
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .09;
  return { geometry, pendant };
}

const tick = 1/120, settle = 2.6, maxTravel = .074;
const delta = new Vector3();

class Pendant {
  constructor(points, offset, radius, guides) {
    this.points = points;
    this.offset = offset;
    this.radius = radius;
    this.guides = guides;
    this.rest = points.map(p => p.clone());
    this.before = points.map(p => p.clone());
    this.lengths = points.map((p, i) => i ? p.distanceTo(points[i-1]) : 0);
    this.bend = points.map((p, i) => p.clone().multiplyScalar(2).sub(points[i-1] ?? p).sub(points[i+1] ?? p));
    this.weight = points.map((_, i) => Math.sin(Math.PI*(i-1)/(points.length-3)) ** 2);
    const drop = points[0].y - Math.min(...points.map(p => p.y));
    this.stiffness = 24 + 9.81/drop;
    this.travel = Math.min(maxTravel, drop*.25);
    this.awake = 0;
  }

  kick(x, y, z) {
    // A stream of drag events steers the loop instead of stacking impulses.
    for (let i = 2; i < this.points.length-2; ++i) {
      const p = this.points[i];
      this.before[i].lerp(p, .7).addScaledVector(delta.subVectors(p, this.rest[i]), .16)
        .addScaledVector(delta.set(x, y, z), -tick*this.weight[i]*this.travel/maxTravel);
    }
    this.awake = settle;
  }

  // Verlet with jacket memory about the gravity-loaded shape. Keep two
  // rings pinned in each boot, including the direction of strain relief.
  step(ax, ay, az) {
    const p = this.points, last = p.length-2;
    for (let i = 2; i < last; ++i) {
      const old = this.before[i];
      delta.subVectors(p[i], old).clampLength(0, 1.45*tick);
      old.copy(p[i]);
      p[i].addScaledVector(delta, .964);
      p[i].addScaledVector(delta.subVectors(this.rest[i], old), this.stiffness*tick*tick);
      p[i].addScaledVector(delta.set(ax, ay, az), this.weight[i]*tick*tick);
    }
    for (let i = 2; i < last; ++i) {
      delta.copy(this.bend[i]).add(p[i-1]).add(p[i+1]).addScaledVector(p[i], -2);
      p[i].addScaledVector(delta, .067);
      const rest = this.rest[i];
      delta.subVectors(p[i], rest).clampLength(0, this.travel*Math.sqrt(this.weight[i]));
      delta.z = Math.max(delta.z, -.036);
      p[i].copy(rest).add(delta);
    }
    for (let pass = 0; pass < 8; ++pass) {
      for (let j = 2; j <= last; ++j) {
        const i = pass%2 ? last+2-j : j;
        delta.subVectors(p[i], p[i-1]);
        const error = 1 - this.lengths[i]/Math.max(delta.length(), 1e-6);
        delta.multiplyScalar(i === 2 || i === last ? error : error*.5);
        if (i > 2) p[i-1].add(delta);
        if (i < last) p[i].sub(delta);
      }
    }
    this.awake -= tick;
  }

  write(geometry) {
    if (this.awake <= 0) {
      this.awake = 0;
      this.rest.forEach((p, i) => {
        this.before[i].copy(p);
        this.points[i].copy(p);
      });
    }
    const { position, normal } = geometry.attributes;
    sweep(position.array, normal.array, this.offset, this.points, this.radius, this.guides);
    for (const buffer of [position, normal]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(this.offset, buffer.array.length-this.offset);
      buffer.needsUpdate = true;
    }
  }
}

export function createUmbilicals(parent) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .47, metalness: .12 });
  const racks = new Map();
  for (const [bay, plan] of [[-6,'trunk'],[-3,'thermal'],[0,'coolant'],[1,'power'],[5,'switch'],[9,'manifold']]) {
    const { geometry, pendant } = makeLoom(plan);
    const mesh = new Mesh(geometry, material);
    mesh.position.x = bay*.8 + .4;
    mesh.receiveShadow = true;
    parent.add(mesh);
    racks.set(bay, { mesh, pendant, plan, original: plan });
  }

  function tug(bay, dx = 0, dy = 0) {
    const rack = racks.get(bay);
    if (!rack || !Number.isFinite(dx+dy)) return;
    const scale = 1.12/(1+Math.hypot(dx, dy));
    rack.pendant.kick(dx*scale, -dy*scale, .55);
  }

  let residue = 0, previous = 0, shock = 0, jobs, active, type, sampled;
  function update(state, job, time, dt) {
    // Resolve the shuffled fixtures once, including the ones awaiting service.
    const layout=state.sweep?null:state.jobs;
    if (jobs !== layout || !state.sweep&&(active !== job.bay || type !== job.type)) {
      jobs = layout;
      active = state.sweep?null:job.bay;
      type = state.sweep?null:job.type;
      for (const [bay, rack] of racks) {
        const fixture = bay === active ? type : jobs?.find(pair => pair[1] === bay)?.[0]
          ?? state.history?.find(item => item.bay === bay)?.type;
        const plan = fixture === 'power' || fixture === 'thermal' ? fixture :
          fixture === 'fire' || fixture === 'coolant' ? 'coolant' : rack.original;
        rack.vented = plan === 'thermal' && state.history?.some(item => item.bay === bay);
        if (plan === rack.plan) continue;
        const { geometry, pendant } = makeLoom(plan);
        rack.mesh.geometry.dispose();
        rack.mesh.geometry = geometry;
        rack.pendant = pendant;
        rack.plan = plan;
      }
    }
    if (state.reduced || time < previous) {
      residue = 0;
      sampled = state.reduced ? state.patrol?.sample ?? state.inspect : null;
      shock = state.reduced ? state.shock ?? 0 : 0;
      for (const { mesh, pendant } of racks.values()) if (pendant.awake) {
        pendant.awake = 0;
        pendant.write(mesh.geometry);
      }
    }
    previous = time;
    if (state.reduced || state.frozen || state.station != null || !(dt > 0)) return;
    const tap = state.patrol?.sample ?? state.inspect;
    if (tap != null && tap !== sampled) tug(tap);
    sampled = tap;
    if (state.shock > shock) tug(active, -1, 1);
    shock = state.shock ?? 0;
    residue += Math.min(dt, .1);
    const steps = Math.floor(residue/tick + 1e-8);
    if (!steps) return;
    residue -= steps*tick;
    const work = state.phase === 'work' && !state.grid ? state.progress ?? 0 : 0;
    const spin = state.phase === 'done' || state.phase === 'clear' ? 1 :
      state.step ? smoothstep(work, .23, .84) : .16*(1-smoothstep(work, .17, .8));
    let cartX = 0, draft = 0;
    if (!state.hero && state.phase === 'walk' && state.route === 'cart' && !state.collecting) {
      // Match the drawbar projection in rig.steer, not the operator's feet.
      const [u, v] = state.offset ?? dock;
      const yaw = Math.atan2(u+v/.63, v/.63-u);
      cartX = (state.player ?? 0)/60 + .87*Math.sin(yaw);
      const gap = (state.lane ?? 64)/60 + .87*Math.cos(yaw);
      draft = (state.speed ?? 1)/Math.max(1, gap);
    }
    for (const [bay, { mesh, pendant, vented }] of racks) {
      const local = bay === active && !state.grid && !state.storm;
      const tool = local && work ? Math.sin(Math.PI*work) : 0;
      const fan = state.storm ? (state.storm.plan?.id==='cool'?.88:.13) :
        local && type === 'thermal' ? spin : vented && !state.grid ? .4 : 0;
      const wake = draft*Math.max(0, 1-Math.abs(mesh.position.x-cartX)/1.28);
      if (tool || wake || fan) pendant.awake = settle;
      if (!pendant.awake) continue;
      for (let i = 0; i < steps; ++i) {
        const t = time-residue-(steps-1-i)*tick;
        pendant.step(3*tool*Math.sin(6*Math.PI*work) + wake*(state.facing ?? 1) + .53*fan*Math.cos(11*t),
          -tool + .45*wake*Math.sin(27*t), 2.1*tool + 1.45*wake + fan*(.56+.45*Math.sin(16*t)));
      }
      pendant.write(mesh.geometry);
    }
  }
  return { update, tug };
}
