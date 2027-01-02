import {
  Box3, DynamicDrawUsage, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Vector3,
} from 'three';
import { createLoom, freeRing, liveBays, row, spans, sweep } from './loom.mjs';
import { dock } from './motion.mjs';
import { valveStops } from './drive.mjs';

const { smoothstep } = MathUtils;
const blue = 0x227caf, aqua = 0x59bfd0, teal = 0x259b87;
const gold = 0xf7b927, amber = 0xd87529, indigo = 0x485788;
const paper = 0xd7d7c3, navy = 0x203a51, rose = 0xb9513d;

function makeLoom(plan, bay) {
  const { ports, cable, fan, jumper, build } = createLoom(bay,{bridge:plan==='manifold'});
  let pendant;

  function loop(x, top, end, back, low, lean, color, pair) {
    const a = row(top), b = row(back);
    const jackets = pair ? [color, pair] : [color];
    const [left, inner] = ports(x, top, jackets);
    const [right, outer] = ports(end, back, jackets, -1);
    const mid = (x+end)*.5 + lean + .009*Math.sin(bay), r = Math.min(.093, (end-x)*.49);
    const bend = Math.min(.079, (Math.min(a,b)-low)*.32);
    if (pair) cable([
      [inner,a,.045], [inner,a,.076], [inner+.024,a-.053,.109],
      [mid-r*.58,low+.17,.12], [mid,low+.118,.127],
      [mid+r*.78,low+.145,.122], [outer,b-.058,.103], [outer,b,.065], [outer,b,.045],
    ], pair);
    pendant = new Pendant(...cable([
      [left,a,.045], [left,a,.078], [left-.011,a-.035,.13],
      [(left+mid-r)/2-.014,(a+low)/2,.164], [mid-r,low+bend,.177],
      [mid-r*.66,low+.21*bend,.185], [mid,low,.19], [mid+r*.66,low+.27*bend,.184],
      [mid+r,low+bend,.173], [(right+mid+r)/2+.007,(b+low)/2,.156],
      [right+.006,b-.034,.125], [right,b,.075], [right,b,.045],
    ], color, true));
  }

  switch (plan) {
    case 'trunk':
      fan(-1,[-.022,20],[[-.143,17,2],[-.048,14,2],[-.116,9]], [blue,blue,aqua,teal,navy,blue,aqua],true);
      fan(1,[.124,19],[[.162,17,2],[.061,14,2],[.129,11]], [gold,gold,amber,paper,rose,amber]);
      fan(1,[.046,9],[[.148,6,2],[.092,3]], [indigo,blue,blue,teal,blue],true);
      fan(-1,[-.094,6],[[-.154,3]], [navy,teal,gold]);
      jumper(-.164,18,.109,18,.052,[amber,gold,paper]);
      jumper(-.094,12,.062,12,.116,[navy,aqua]);
      loop(-.162, 7, -.004, 6, .374, -.055, gold);
      break;
    case 'thermal':
      fan(-1,[-.119,9],[[-.151,6,2],[-.052,4,2],[-.149,2]], [amber,gold,gold,rose,indigo,paper],true);
      fan(1,[.056,9],[[.147,7,2],[.105,5,2],[.06,3]], [blue,blue,teal,aqua,navy,blue]);
      jumper(-.18,20,.074,19,.048,[teal,blue,aqua,navy]);
      loop(-.086, 7, .128, 8, .391, .045, aqua, blue);
      break;
    case 'power':
      fan(1,[.048,20],[[.13,17]], [teal,aqua,blue,blue,indigo,aqua],true);
      fan(-1,[-.087,19],[[-.155,17]], [paper,indigo,blue,teal]);
      fan(-1,[-.121,6],[[-.071,4,2],[-.139,2]], [gold,amber,rose,gold,amber],true);
      fan(1,[.132,7],[[.072,4]], [navy,teal,aqua]);
      jumper(-.156,1,.022,1,.042,[blue,indigo,aqua]);
      loop(.004, 5, .165, 4, .38, .036, teal);
      break;
    case 'switch':
      fan(1,[.069,19],[[.156,16,2],[.054,12,2],[.142,8,2],[.033,5]], [gold,gold,paper,amber,gold,rose,teal],true);
      fan(-1,[-.126,20],[[-.143,17,2],[-.039,15]], [teal,teal,aqua,blue,teal]);
      fan(-1,[-.052,11],[[-.154,8,2],[-.109,5,2],[-.161,3]], [blue,indigo,blue,aqua,navy],true);
      jumper(-.139,9,.126,10,.062,[teal,blue,gold]);
      jumper(-.127,14,.061,14,.043,[blue,navy]);
      loop(-.132, 12, .067, 13, .681, .069, paper);
      break;
    case 'manifold':
      fan(-1,[-.139,20],[[-.113,16,2],[-.142,12]], [gold,amber,paper,navy],true);
      fan(1,[.132,18],[[.119,14,2],[.141,10]], [aqua,blue,navy,teal]);
      fan(1,[.096,7],[[.089,3]], [teal,blue,aqua]);
      loop(-.048, 19, .107, 19, 1.739, .008, blue);
      break;
    case 'coolant':
      fan(-1,[-.083,20],[[-.151,18,2],[-.04,15,2],[-.143,12,2],[-.139,10]], [aqua,blue,teal,blue,navy,aqua,teal],true);
      fan(1,[.118,19],[[.071,17,2],[.154,14,2],[.115,11]], [gold,gold,paper,amber,rose,amber]);
      jumper(-.143,16,.076,16,.052,[indigo,blue,aqua]);
      jumper(-.117,17,.009,17,.042,[navy,teal]);
      loop(-.107, 15, .045, 14, 1.041, .062, gold, paper);
  }

  const geometry = build(true);
  geometry.attributes.position.setUsage(DynamicDrawUsage);
  geometry.attributes.normal.setUsage(DynamicDrawUsage);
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
  for (const [bay, plan] of liveBays) {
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
  let valveBay, travel=0;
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
      valveBay = undefined;
      travel = 0;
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
    // A tooth stops a column of water. Let the jacket ring down even if
    // the hand stays on the key; a replay only displays the stored spine.
    const operator=type==='coolant'?state:state.partner;
    const bay=operator===state?active:state.jobs?.[0]?.[1];
    const valve=operator?.phase==='work'&&!operator.step ? operator.progress : 0;
    if(bay===valveBay&&valve>travel) {
      for(const stop of valveStops)if(travel<stop&&stop<=valve) {
        const pulse=stop===valveStops.at(-1)?.6:.36;
        racks.get(bay)?.live.pendant.kick(-pulse,.12,pulse*.65);
      }
    }
    valveBay=bay;
    travel=valve;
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
      const tool = local && work && !(type==='coolant'&&!state.step) ? Math.sin(Math.PI*work) : 0;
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
