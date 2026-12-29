import * as T from 'three';
import { seeded } from './fabrication.mjs';

const { abs, atan2, hypot, max, min, sin } = Math;
const { smoothstep } = T.MathUtils;
const lugs = [-.054, -.033, -.012, .012, .068, .091, .114, .137, .16, .18];
const roll = .12; // About a third of a caster revolution.

// A pressure print of the rig's rubber lugs, or a narrow split tread. Break up
// the water line once, in metres, so its fine edges mip down with the floor.
function imprint(tyre, width, depth) {
  const w = tyre ? 32 : 64, h = 2*w;
  const pixels = new Uint8Array(w*h*4);
  const random = seeded(917);
  for (let i = 0; i < w*h; i++) {
    const x = ((i%w+.5)/w-.5)*width;
    const z = (.5-(Math.floor(i/w)+.5)/h)*depth + (tyre ? 0 : .063);
    let d = Infinity;
    if (tyre) {
      const rib = abs((z+roll+.43*abs(x))%.03-.015);
      d = max(abs(x)-.022, .0015-abs(x), rib-.011);
    } else for (const lug of lugs) {
      const half = lug < 0 ? .0525 : lug > .165 ? .0385 : .0595;
      d = min(d, hypot(max(0, abs(x)-half+.004), max(0, abs(z-lug)-.005))-.004);
    }
    const wash = .5*sin(253*x+81*z)*sin(214*z-124*x)+.25*sin(533*x-361*z)+.5*random()-.25;
    d += .003*wash;
    const film = (1-smoothstep(d, -.001, .003))*(.73-.26*wash);
    const rim = (1-smoothstep(abs(d), .0004, .0025))*smoothstep(wash, -.4, .65);
    const bead = d < .008 && random() > .975 ? .58 : 0;
    pixels[4*i] = 23+102*rim;
    pixels[4*i+1] = 71+118*rim;
    pixels[4*i+2] = 84+115*rim;
    pixels[4*i+3] = 255*min(1, max(bead, film+.28*rim));
  }
  const map = new T.DataTexture(pixels, w, h);
  map.colorSpace = T.SRGBColorSpace;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function pool(parent, tyre) {
  const capacity = tyre ? 80 : 16;
  const width = tyre ? .056 : .144, depth = tyre ? roll : .288;
  const geometry = new T.PlaneGeometry(width, depth).rotateX(-Math.PI/2);
  const colors = new T.InstancedBufferAttribute(new Float32Array(capacity*4), 4);
  geometry.setAttribute('color', colors.setUsage(T.DynamicDrawUsage));
  const material = new T.MeshBasicMaterial({
    map:imprint(tyre, width, depth), vertexColors:true, transparent:true, depthWrite:false,
    opacity:tyre ? .51 : .57,
  });
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.name = tyre ? 'Wet caster tread' : 'Wet boot prints';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = -1;
  parent.add(mesh);
  const matrix = new T.Matrix4(), size = new T.Vector3();
  const key=tyre?'tyreMarks':'footMarks';
  let loaded;

  // Share completed tracks with the recorder. Age is measured from the
  // contact time, not from how long a replay has been on screen.
  function stamp(state,time,x,z,angle,wet,scale=1) {
    if (wet < .06) return;
    const marks=state[key]?.slice(1-capacity)??[];
    marks.push(Object.freeze({x,z,angle,scale,time,wet:tyre?wet*(.82+.18*sin(z*17+x*31)):wet}));
    state[key]=Object.freeze(marks);
  }

  function show(state,time) {
    const marks=state[key],life=tyre?7:10;
    mesh.visible=!!marks&&!state.reduced&&time-marks.at(-1).time<life;
    if(!mesh.visible)return;
    mesh.count=marks.length;
    for(let i=0;i<marks.length;i++){
      const mark=marks[i];
      if(loaded!==marks){
        matrix.makeRotationY(mark.angle).scale(size.set(mark.scale,1,mark.scale)).setPosition(mark.x,.009,mark.z);
        mesh.setMatrixAt(i,matrix);
      }
      const age=time-mark.time;
      const damp=mark.wet*smoothstep(age,0,.14)*(1-smoothstep(age,1.4,life));
      colors.setXYZW(i,1,1,1,damp);
    }
    if(loaded!==marks)mesh.instanceMatrix.needsUpdate=true;
    loaded=marks;
    colors.needsUpdate=true;
  }
  return { stamp, show };
}

// The three lobes of the coolant film in incidents.mjs. The fitted seal
// stops the flow but leaves a smaller, still transferable patch.
function spill(item, x, z, fixed) {
  if (item.type !== 'coolant') return 0;
  x -= item.bay*.8+.285;
  z -= .715;
  const bank = min(hypot(.75*x, z), hypot(.66*(x+.45), z-.02)+.2, hypot(.85*(x-.5), z-.08)+.21);
  return fixed ? .84*(1-smoothstep(bank, .29, .47)) : 1-smoothstep(bank, .41, .57);
}

function pickup(state, job, x, z) {
  let wet = spill(job, x, z, state.phase === 'clear' || state.phase === 'done');
  for (const past of state.history ?? []) wet = max(wet, spill(past, x, z, true));
  return wet;
}

export function createTracks(parent) {
  const soles = pool(parent, false), tread = pool(parent, true);
  const parts = name => parent.getObjectsByProperty('name', name).map(node => ({ node, x:0, z:0 }));
  const inverse = new T.Matrix4(), matrix = new T.Matrix4();
  const heel = new T.Vector3(), toe = new T.Vector3(), hub = new T.Vector3();
  let boots, wheels, shift, lastTime;

  function locate(node) {
    node.updateWorldMatrix(true, false);
    return matrix.multiplyMatrices(inverse, node.matrixWorld);
  }

  function advance(state, job, time, dt, disturb) {
    if (shift !== state || time < lastTime || state.reduced) {
      shift = state;
      lastTime = time-dt;
      state.footMarks=state.tyreMarks=null;
      boots ??= parts('Boot');
      wheels ??= parts('Tyre');
      for (const foot of boots) { foot.wet = 0; foot.down = false; }
      for (const wheel of wheels) { wheel.wet = 0; wheel.rolling = false; }
      state.wet = 0;
    }
    dt = min(dt, time-lastTime);
    lastTime = time;
    if (state.reduced || state.frozen || dt <= 0 || state.station != null || state.inspect != null) return;

    const walking = state.hero?.free ? state.speed>.015 : state.phase === 'walk';
    parent.updateWorldMatrix(true, false);
    inverse.copy(parent.matrixWorld).invert();
    state.wet = 0;
    for (const foot of boots) {
      const pose = locate(foot.node);
      heel.set(0, 0, -.063).applyMatrix4(pose);
      toe.set(0, 0, .189).applyMatrix4(pose);
      const back = abs(heel.y), front = abs(toe.y);
      if (min(back, front) > .016) foot.down = false;
      let fresh = 0;
      if (back < .01) fresh = pickup(state, job, heel.x, heel.z);
      if (front < .01) fresh = max(fresh, pickup(state, job, toe.x, toe.z));
      // A rolling heel/toe can pick up water, but only a flat plant prints.
      if (max(back, front) < .01) {
        foot.x = (toe.x+heel.x)/2;
        foot.z = (toe.z+heel.z)/2;
        fresh = max(fresh, pickup(state, job, foot.x, foot.z));
        if (walking && !foot.down) {
          const angle = atan2(toe.x-heel.x, toe.z-heel.z);
          soles.stamp(state,time,foot.x, foot.z, angle, max(fresh, foot.wet), toe.distanceTo(heel)/.252);
          foot.wet = max(0, foot.wet-.25);
        }
        foot.down = true;
      }
      foot.wet = max(foot.wet, fresh);
      state.wet = max(state.wet, foot.wet);
    }

    for (const wheel of wheels) {
      hub.setFromMatrixPosition(locate(wheel.node));
      const grounded = abs(hub.y-.057) < .012;
      const rolling = grounded && walking && (state.hero ? state.hero.pushing : state.route === 'cart' && !state.collecting);
      const dx = hub.x-wheel.x, dz = hub.z-wheel.z;
      const distance = hypot(dx, dz);
      if (!rolling || !wheel.rolling || distance > .6) {
        if (grounded) wheel.wet = max(wheel.wet, pickup(state, job, hub.x, hub.z));
        wheel.x = hub.x;
        wheel.z = hub.z;
        wheel.rolling = rolling;
        continue;
      }
      // Use the swept hub, not the spinning wheel's forward vector. The
      // inboard casters can catch spray from a wet plant beside the cart.
      for (let d = distance; d >= roll; d -= roll) {
        const sx = roll*dx/distance, sz = roll*dz/distance;
        const x = wheel.x+sx/2, z = wheel.z+sz/2;
        const water=pickup(state,job,x,z);
        wheel.wet = max(wheel.wet,water);
        if(water>.04)disturb?.(x,z,.39*water);
        for (const foot of boots) if (foot.down && foot.wet) {
          const gap = hypot(x-foot.x, z-foot.z);
          wheel.wet = max(wheel.wet, .76*foot.wet*(1-smoothstep(gap, .22, .56)));
        }
        tread.stamp(state,time,x, z, atan2(dx, dz), wheel.wet);
        wheel.wet = max(0, wheel.wet-.052);
        wheel.x += sx;
        wheel.z += sz;
      }
    }
  }
  function update(state,job,time,dt,disturb) {
    if(!state.replaying)advance(state,job,time,dt,disturb);
    soles.show(state,time);
    tread.show(state,time);
  }
  return { update };
}
