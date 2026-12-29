import {
  Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, DynamicDrawUsage,
  Float32BufferAttribute, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Vector3,
} from 'three';
import { dock } from './motion.mjs';

const { smoothstep } = MathUtils;
const row = n => .206 + n * .0889;
const socketPitch = .0175, tiePitch = .0088, spans = 30;
const black = 0x14212b, nickel = 0x83969c, paper = 0xd7d7c3;
const blue = 0x227caf, aqua = 0x59bfd0, teal = 0x259b87;
const gold = 0xf7b927, amber = 0xd87529, indigo = 0x485788;
const cube = new BoxGeometry();
const section = n => Array.from({ length: n }, (_, i) => [Math.cos(2*i*Math.PI/n), Math.sin(2*i*Math.PI/n)]);
const fixedRing = section(5), freeRing = section(6);
const tangent = new Vector3(), up = new Vector3(), side = new Vector3();

// Keep the anchor positions and sample elbows more closely than straight
// runs. An intermediate ring within 1.5 mm of the chord can be dropped.
function fixedSpine(curve) {
  const samples = curve.getPoints(4*(curve.points.length-1));
  const points = [samples[0]];
  for (let i = 1; i < samples.length; ++i) {
    if (i%4) {
      const start = points.at(-1);
      tangent.subVectors(samples[i+1], start);
      side.subVectors(samples[i], start);
      if (up.crossVectors(tangent, side).lengthSq() < .0015**2*tangent.lengthSq()) continue;
    }
    points.push(samples[i]);
  }
  return points;
}

// Transport a round jacket along the spine. The same sweep writes directly
// into the moving tail of the GPU buffers, without rebuilding the loom.
function sweep(position, normal, offset, points, radius, ring, guides) {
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

function makeLoom(plan, bay) {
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
    const points = live ? curve.getSpacedPoints(spans) : fixedSpine(curve);
    const ring = live ? freeRing : fixedRing;
    const offset = positions.length, radius = live ? .0048 : color === paper ? .0032 : .0038;
    sweep(positions, normals, offset, points, radius, ring);
    if (live) pendant = new Pendant(points, offset, radius, normals.slice(offset));
    paint.setHex(color);
    const n = ring.length;
    for (let i = 0; i < points.length; i++) {
      const light = .51 + (live ? .65 : .36)*smoothstep(points[i].z, .04, .106);
      for (let j = 0; j < n; j++) {
        colors.push(paint.r*light, paint.g*light, paint.b*light);
        if (i === 0) continue;
        const a = offset/3 + (i-1)*n + j, b = a + (j+1 === n ? 1-n : 1);
        faces.push(a, b, a+n, b, b+n, a+n);
      }
    }
  }

  function ports(x, y, jackets, sign = 1) {
    const width = socketPitch*jackets.length;
    box(x, y, .016, width+.008, .025, .015, nickel);
    box(x, y, .024, width+.002, .019, .006, black);
    return jackets.map((color, i) => {
      const u = x + sign*(i-(jackets.length-1)/2)*socketPitch;
      box(u, y, .033, .0135, .013, .016, color);
      box(u, y, .046, .0105, .0105, .012, black);
      box(u, y+.007, .033, .006, .003, .014, nickel);
      return u;
    });
  }

  function clasp(x, y, z, w, tag, roll = 0) {
    const dir = Math.sign(x);
    const jaw = x + dir*(w/2+.005), rise = (jaw-x)*roll;
    box(jaw, y+rise, (z+.016)/2, .009, .017, z-.003, nickel);
    box(x, y, z-.007, w+.011, .014, .006, black, roll);
    box(x, y, z+.007, w+.014, .012, .005, black, roll);
    box(jaw, y+rise, z+.01, .008, .008, .005, nickel, roll+.22);
    if (!tag) return;
    const u = x - dir*w*.37, v = y-.006, tilt = dir*.17 + roll;
    box(u, v, z+.01, .047, .018, .004, paper, tilt);
    box(u-.017, v-.017*tilt, z+.013, .008, .013, .002, tag, tilt);
    for (const k of [-.007,0,.009,.016]) {
      box(u+k, v+k*tilt, z+.013, k === 0 ? .005 : .003, .01, .002, black, tilt);
    }
  }

  // Reverse the return bank so outer runs can wrap under the inner ones.
  // At the straps the loose fan-out compresses to a single layer of jackets.
  function train(dir, from, top, to, bottom, jackets, tag = false, spur) {
    const a = row(top), b = row(bottom), height = a-b;
    const first = ports(from, a, jackets, dir);
    const last = ports(to, b, spur ? jackets.slice(0,-1) : jackets, -dir);
    if (spur) last.push(...ports(spur[0], row(spur[1]), jackets.slice(-1)));
    const bridge = plan === 'manifold';
    const rail = dir*(bridge ? .293 : .257 + .005*Math.sin(top+bay));
    const z = bridge ? .134 : .078;
    const upper = a - Math.min(.133, height*.43);
    const lower = b + Math.min(.102, height*.32);
    const width = jackets.length*tiePitch;
    const tie = upper - (upper-lower)*(.49+.095*dir);
    clasp(rail, upper, z, width, tag && jackets[0], dir*.072);
    if (height > .3) clasp(rail, lower, z, width);
    if (height > .65) clasp(rail+dir*.006, tie, z+.008, width, false, -dir*.15);
    jackets.forEach((color, i) => {
      const lane = i-(jackets.length-1)/2;
      const u = first[i], v = last[i], x = rail + dir*tiePitch*lane;
      const y = spur && i === jackets.length-1 ? row(spur[1]) : b;
      const arc = z+.026-.005*lane;
      const slack = .039 + i*.009 + .008*Math.sin(bottom+bay);
      cable([
        [u,a,.045], [u,a,.067], [u+(x-u)*.18,a-.014+.005*lane,arc],
        [u+(x-u)*.74,a-.039+.008*lane,arc+.004], [x,upper,z],
        ...(height > .3 ? [[x+dir*.006,tie,z+.008],[x,lower,z]] : []),
        ...(y < b ? [[x+dir*.012,b-.02,z+.014],[x-dir*.006,y+.06,z+.024]] : []),
        [x-dir*.014,y-slack*.41,arc], [v+(x-v)*.41,y-slack,arc+.012],
        [v,y-.021,.085], [v,y,.059], [v,y,.045],
      ], color);
    });
  }

  // Short cross-patches ride behind the free loop, never across a service panel.
  function jumper(from, top, to, bottom, sag, colors) {
    const a = row(top), b = row(bottom);
    const first = ports(from,a,colors), last = ports(to,b,colors,-1);
    colors.forEach((color, i) => {
      const u = first[i], v = last[i], z = .104-i*.007;
      const low = Math.min(a,b)-sag+i*.011;
      cable([
        [u,a,.045], [u,a,.066], [u+.028,a-.02+i*.006,z],
        [u+(v-u)*.36,low+.006,z+.011], [u+(v-u)*.57,low,z+.01], [v-.035,b-.031+i*.009,z+.005],
        [v,b,.064], [v,b,.045],
      ], color);
    });
  }

  function loop(x, top, end, back, low, lean, color, pair) {
    const a = row(top), b = row(back);
    const jackets = pair ? [color, pair] : [color];
    const [left, inner] = ports(x, a, jackets);
    const [right, outer] = ports(end, b, jackets, -1);
    const mid = (x+end)*.5 + lean + .009*Math.sin(bay), r = Math.min(.093, (end-x)*.49);
    const bend = Math.min(.079, (Math.min(a,b)-low)*.32);
    if (pair) cable([
      [inner,a,.045], [inner,a,.076], [inner+.024,a-.053,.109],
      [mid-r*.58,low+.17,.12], [mid,low+.118,.127],
      [mid+r*.78,low+.145,.122], [outer,b-.058,.103], [outer,b,.065], [outer,b,.045],
    ], pair);
    cable([
      [left,a,.045], [left,a,.078], [left-.011,a-.035,.13],
      [(left+mid-r)/2-.014,(a+low)/2,.164], [mid-r,low+bend,.177],
      [mid-r*.66,low+.21*bend,.185], [mid,low,.19], [mid+r*.66,low+.27*bend,.184],
      [mid+r,low+bend,.173], [(right+mid+r)/2+.007,(b+low)/2,.156],
      [right+.006,b-.034,.125], [right,b,.075], [right,b,.045],
    ], color, true);
  }

  switch (plan) {
    case 'trunk':
      train(-1, .018, 19, -.112, 9, [blue,blue,aqua,teal,teal,blue,aqua], true, [-.124,5]);
      train(1, .146, 17, .07, 12, [gold,gold,amber,paper,amber]);
      train(1, .03, 8, .123, 3, [indigo,blue,blue,teal,blue], true);
      jumper(-.164,16,.109,15,.049,[amber,gold,paper]);
      loop(-.162, 7, -.004, 6, .374, -.055, gold);
      break;
    case 'thermal':
      train(-1, -.119, 8, -.052, 4, [amber,gold,gold,amber,indigo,paper], true, [-.149,3]);
      train(1, .056, 9, .165, 5, [blue,blue,teal,aqua]);
      jumper(-.18,20,.074,19,.048,[teal,blue,aqua]);
      loop(-.086, 7, .128, 8, .391, .045, aqua, blue);
      break;
    case 'power':
      train(1, .048, 19, .13, 17, [teal,aqua,blue,blue,indigo,aqua], true);
      train(-1, -.087, 19, -.155, 17, [paper,indigo,blue,teal]);
      train(-1, -.121, 5, -.06, 3, [gold,amber,amber,gold,amber], true);
      jumper(-.176,2,.022,1,.053,[blue,indigo,aqua]);
      loop(.004, 5, .165, 4, .38, .036, teal);
      break;
    case 'switch':
      train(1, .069, 18, .105, 7, [gold,gold,paper,amber,gold,amber,teal], true, [.025,4]);
      train(-1, -.126, 19, -.039, 14, [teal,teal,aqua,blue,teal]);
      train(-1, -.032, 11, -.154, 3, [blue,indigo,blue,aqua], true);
      jumper(-.139,9,.126,10,.062,[teal,blue,gold]);
      loop(-.132, 12, .067, 13, .681, .069, paper);
      break;
    case 'manifold':
      train(-1, -.139, 19, -.113, 15, [gold,amber,paper], true);
      train(1, .096, 7, .089, 3, [teal,blue,aqua]);
      loop(-.048, 19, .107, 19, 1.739, .008, blue);
      break;
    case 'coolant':
      train(-1, -.083, 19, -.132, 12, [aqua,blue,teal,blue,aqua,aqua,teal], true, [-.15,10]);
      train(1, .151, 18, .136, 14, [gold,gold,paper,amber,amber], false, [.115,11]);
      jumper(-.143,17,.076,17,.062,[indigo,blue,aqua]);
      loop(-.107, 15, .045, 14, 1.041, .062, gold, paper);
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(faces);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .09;
  geometry.computeBoundingBox();
  geometry.boundingBox.expandByScalar(.09);
  return { geometry, pendant, plan };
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

  kick(x, y, z, grip = spans/2) {
    // Load the strand at the finger, then let tension carry the impulse
    // around the bend. Drag events steer velocity rather than stacking it.
    const scale = tick*Math.sqrt(this.travel/maxTravel);
    for (let i = 2; i < this.points.length-2; ++i) {
      const p = this.points[i];
      const strength = .39*this.weight[i] + .83/(1+((i-grip)/4.5)**2);
      this.before[i].lerp(p, .65).addScaledVector(delta.subVectors(p, this.rest[i]), .096)
        .addScaledVector(delta.set(x, y, z), -scale*strength);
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
      p[i].addScaledVector(delta, .971);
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
    if (this.awake <= 0) this.reset();
  }

  reset() {
    this.awake = 0;
    this.rest.forEach((p, i) => {
      this.before[i].copy(p);
      this.points[i].copy(p);
    });
  }

  capture() {
    const pose = [];
    for (let i = 0; i < this.points.length; i++) this.points[i].toArray(pose, 3*i);
    return Object.freeze(pose);
  }

  write(geometry, points = this.points) {
    const { position, normal } = geometry.attributes;
    sweep(position.array, normal.array, this.offset, points, this.radius, freeRing, this.guides);
    for (const buffer of [position, normal]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(this.offset, buffer.array.length-this.offset);
      buffer.needsUpdate = true;
    }
  }
}

function fixturePlan(bay, original, state, job) {
  const hidden=state.sweep||state.phase==='listen';
  const fixture = !hidden && bay === job.bay ? job.type :
    (hidden ? null : state.jobs?.find(pair => pair[1] === bay)?.[0])
    ?? state.history?.find(item => item.bay === bay)?.type;
  if (fixture === 'power' || fixture === 'thermal') return fixture;
  return fixture === 'fire' || fixture === 'coolant' ? 'coolant' : original;
}

export function createUmbilicals(parent) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .54, metalness: .07 });
  const racks = new Map();
  for (const [bay, plan] of [[-6,'trunk'],[-3,'thermal'],[0,'coolant'],[1,'power'],[5,'switch'],[9,'manifold']]) {
    const live = makeLoom(plan, bay);
    const mesh = new Mesh(live.geometry, material);
    mesh.position.x = bay*.8 + .4;
    mesh.receiveShadow = true;
    parent.add(mesh);
    racks.set(bay, { mesh, live, original: plan });
  }

  const projection = new Matrix4(), transform = new Matrix4();
  const a = new Vector3(), b = new Vector3(), target = new Vector3();
  const ray = new Raycaster(), bounds = new Box3(), span = new Box3(), hits = [];
  let enabled = true, gripBay, grip;

  // Only ray-test the scene on a near hit. Aim at the jacket, not at the
  // fingertip in the tolerance margin. The loom's static faces precede it.
  function obscured(root, camera, { mesh, live }) {
    ray.setFromCamera(target, camera);
    target.unproject(camera);
    ray.near = camera.near;
    ray.far = target.distanceTo(ray.ray.origin);
    hits.length = 0;
    const front = ray.intersectObject(mesh, false, hits)[0];
    if (front && front.face.a*3 < live.pendant.offset) return true;
    if (front) ray.far = front.distance;
    hits.length = 0;
    span.makeEmpty().expandByPoint(ray.ray.origin).expandByPoint(target);
    root.updateMatrixWorld();
    root.traverseVisible(node => {
      if (hits.length || !node.isMesh || node === mesh || !node.layers.test(camera.layers) ||
          node.material.visible === false || node.material.transparent) return;
      const shape = node.isInstancedMesh ? node : node.geometry;
      const data = node.instanceMatrix ?? node.geometry.attributes.position;
      if (!shape.boundingBox && data?.usage !== DynamicDrawUsage && (node.isInstancedMesh || data?.count > 800)) {
        shape.computeBoundingBox();
      }
      if (shape.boundingBox) {
        bounds.copy(shape.boundingBox).applyMatrix4(node.matrixWorld);
        if (!bounds.intersectsBox(span) || !ray.ray.intersectsBox(bounds)) return;
      }
      node.raycast(ray, hits);
    });
    return hits.length > 0;
  }

  function pick(camera, ndcX, ndcY) {
    if (!enabled || !(Math.abs(ndcX) <= 1 && Math.abs(ndcY) <= 1)) return null;
    let root = parent;
    for (let node = parent; node; node = node.parent) {
      if (!node.visible) return null;
      root = node;
    }
    camera.updateWorldMatrix(true, false);
    parent.updateWorldMatrix(true, false);
    a.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(transform.copy(parent.matrixWorld).invert());
    if (a.z <= .06) return null;
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const lens = camera.projectionMatrix.elements, inverse = camera.projectionMatrixInverse.elements;
    const aspect = lens[5]/lens[0];
    let nearest = Infinity, bay = null, at;
    for (const [id, { mesh, live }] of racks) {
      if (!mesh.visible || !mesh.material.visible || !mesh.layers.test(camera.layers)) continue;
      mesh.updateWorldMatrix(false, false);
      transform.multiplyMatrices(projection, mesh.matrixWorld);
      const { points, radius } = live.pendant;
      a.copy(points[2]).applyMatrix4(transform);
      for (let i = 3; i < points.length-2; ++i) {
        b.copy(points[i]).applyMatrix4(transform);
        if (Math.abs(a.z) <= 1 && Math.abs(b.z) <= 1) {
          const dx = (b.x-a.x)*aspect, dy = b.y-a.y;
          const x = (ndcX-a.x)*aspect, y = ndcY-a.y;
          const t = MathUtils.clamp((x*dx+y*dy)/(dx*dx+dy*dy || 1), 0, 1);
          const distance = (x-t*dx)**2 + (y-t*dy)**2;
          const z = a.z + t*(b.z-a.z);
          // Recover 1/w from clip depth. Cap the touch margin in both
          // metres and screen space, even for a distant or oblique rack.
          const scale = lens[5]*(inverse[11]*z+inverse[15]);
          const reach = radius*scale + Math.min(.024, .046*scale);
          if (distance < nearest && distance <= reach*reach) {
            nearest = distance;
            bay = id;
            at = i-1+t;
            target.set(a.x+t*(b.x-a.x), a.y+t*dy, z);
          }
        }
        a.copy(b);
      }
    }
    if (bay == null || Math.abs(target.x) > 1 || Math.abs(target.y) > 1 ||
        obscured(root, camera, racks.get(bay))) return null;
    gripBay = bay;
    grip = at;
    return bay;
  }

  function tug(bay, dx = 0, dy = 0) {
    const rack = racks.get(bay);
    if (!enabled || !rack || !Number.isFinite(dx+dy)) return;
    const at = gripBay === bay ? grip : spans/2;
    const side = at > spans/2 ? -1 : 1;
    const speed = Math.hypot(dx, dy), scale = 1.49/(.82+speed);
    const pull = speed ? (dx+.25*side*dy)*scale : .64*side;
    rack.live.pendant.kick(pull, -dy*scale, .53, at);
  }

  // The recorder shares at most six immutable spines, never solver history.
  // A scrub across a fixture swap borrows a separate model until live resumes.
  const display = Array.from({ length: spans+1 }, () => new Vector3());
  let replaying = false;
  function review(state, job) {
    replaying = true;
    for (const [bay, rack] of racks) {
      const plan = fixturePlan(bay, rack.original, state, job);
      if (plan !== rack.live.plan && plan !== rack.preview?.plan) {
        rack.preview?.geometry.dispose();
        rack.preview = makeLoom(plan, bay);
      }
      const model = plan === rack.live.plan ? rack.live : rack.preview;
      rack.mesh.geometry = model.geometry;
      const pose = state.reduced ? undefined : state.loomPose?.[bay];
      if (pose === model.pose) continue;
      if (pose) for (let i = 0; i < display.length; i++) display[i].fromArray(pose, 3*i);
      model.pendant.write(model.geometry, pose ? display : model.pendant.rest);
      model.pose = pose;
    }
  }

  let residue = 0, previous = 0, shock = 0, jobs, active, type, sampled, shift;
  function update(state, job, time, dt) {
    enabled = !state.replaying && !state.reduced && !state.frozen && !state.sweep && state.station == null;
    if (state.replaying) return review(state, job);
    if (replaying) {
      for (const [bay, rack] of racks) {
        rack.preview?.geometry.dispose();
        rack.preview = null;
        rack.mesh.geometry = rack.live.geometry;
        rack.live.pendant.write(rack.live.geometry);
        rack.live.pose = state.loomPose?.[bay];
      }
      replaying = false;
    }
    // Resolve the shuffled fixtures once, including the ones awaiting service.
    const layout=state.sweep||state.phase==='listen'?null:state.jobs;
    if (shift !== state || jobs !== layout || !state.sweep&&(active !== job.bay || type !== job.type)) {
      jobs = layout;
      active = state.sweep?null:job.bay;
      type = state.sweep?null:job.type;
      gripBay = null;
      for (const [bay, rack] of racks) {
        const plan = fixturePlan(bay, rack.original, state, job);
        rack.vented = plan === 'thermal' && state.history?.some(item => item.bay === bay);
        if (plan === rack.live.plan) continue;
        rack.live.geometry.dispose();
        rack.live = makeLoom(plan, bay);
        rack.mesh.geometry = rack.live.geometry;
      }
    }
    if (state.reduced || time < previous || shift && shift !== state) {
      residue = 0;
      sampled = state.reduced ? state.patrol?.sample ?? state.inspect : null;
      shock = state.reduced ? state.shock ?? 0 : 0;
      state.loomPose = undefined;
      for (const { live } of racks.values()) if (live.pendant.awake) {
        live.pendant.reset();
        live.pendant.write(live.geometry);
        live.pose = undefined;
      }
    }
    shift = state;
    previous = time;
    if (state.reduced || state.frozen || state.station != null || !(dt > 0)) return;
    const tap = state.sweep ? null : state.patrol?.sample ?? state.inspect;
    if (tap != null && tap !== sampled) racks.get(tap)?.live.pendant.kick(0, 0, .55);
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
    if (state.hero ? state.hero.pushing : state.phase === 'walk' && state.route === 'cart' && !state.collecting) {
      // Match the drawbar projection in rig.steer, not the operator's feet.
      const [u, v] = state.offset ?? dock;
      const yaw = state.hero?.cartYaw??Math.atan2(u+v/.63, v/.63-u);
      cartX = (state.player ?? 0)/60 + .87*Math.sin(yaw);
      const gap = (state.lane ?? 64)/60 + .87*Math.cos(yaw);
      draft = (state.speed ?? 1)/Math.max(1, gap);
    }
    let poses;
    for (const [bay, { mesh, live, vented }] of racks) {
      const { pendant } = live;
      const local = bay === active && !state.grid && !state.storm;
      const tool = local && work ? Math.sin(Math.PI*work) : 0;
      const intake=state.plant?.sites[1];
      const fan = state.storm ? (state.storm.plan?.id==='cool'?.88:.13) :
        state.plant?.trip ? 0 : intake && bay===state.jobs[1][1] ?
          intake.done ? 1 : local ? spin : intake.step ? 0 : .16 :
          local && type === 'thermal' ? spin : vented && !state.grid ? .4*(state.plant?.load??1) : 0;
      const wake = draft*Math.max(0, 1-Math.abs(mesh.position.x-cartX)/1.28);
      if (tool || wake || fan) pendant.awake = settle;
      if (!pendant.awake) continue;
      for (let i = 0; i < steps && pendant.awake; ++i) {
        const t = time-residue-(steps-1-i)*tick;
        pendant.step(3*tool*Math.sin(6*Math.PI*work) + wake*(state.facing ?? 1) + .53*fan*Math.cos(11*t),
          -tool + .45*wake*Math.sin(27*t), 2.1*tool + 1.45*wake + fan*(.56+.45*Math.sin(16*t)));
      }
      pendant.write(mesh.geometry);
      live.pose = pendant.awake ? pendant.capture() : undefined;
      if (live.pose) (poses ??= {})[bay] = live.pose;
    }
    state.loomPose = poses && Object.freeze(poses);
  }
  return { update, tug, pick };
}
