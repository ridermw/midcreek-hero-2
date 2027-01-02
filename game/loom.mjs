import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute,
  Int8BufferAttribute, MathUtils, Uint8BufferAttribute, Vector3,
} from 'three';

// One owner per bay: these six have a live tail. Other fronts unplug as a unit.
export const liveBays = new Map([
  [-6,'trunk'], [-3,'thermal'], [0,'coolant'], [1,'power'], [5,'switch'], [9,'manifold'],
]);

const { smoothstep } = MathUtils;
export const row = n => .206 + n * .0889;
export const spans = 30;
const socketPitch = .0175, tiePitch = .0102;
const black = 0x14212b, nickel = 0x83969c, paper = 0xd7d7c3;
const cube = new BoxGeometry();
const section = n => Array.from({ length: n }, (_, i) => [Math.cos(2*i*Math.PI/n), Math.sin(2*i*Math.PI/n)]);
const fixedRing = section(4);
export const freeRing = section(6);
const tangent = new Vector3(), up = new Vector3(), side = new Vector3();

// Always sample the actual slots; equally spaced rings can miss a narrow comb.
function fixedSpine(curve, compact) {
  const samples = curve.getPoints(2*(curve.points.length-1));
  const points = [samples[0]];
  const tolerance = compact ? .004 : .0025;
  for (let i = 1; i < samples.length; ++i) {
    if (i%2) {
      const start = points.at(-1);
      tangent.subVectors(samples[i+1], start);
      // No spline bow between the lower and upper edges of a comb.
      if (tangent.x**2+tangent.z**2 < 1e-12) continue;
      side.subVectors(samples[i], start);
      if (up.crossVectors(tangent, side).lengthSq() < tolerance**2*tangent.lengthSq()) continue;
    }
    points.push(samples[i]);
  }
  return points;
}

// Transport a round jacket along the spine. The same sweep writes directly
// into the moving tail of the GPU buffers, without rebuilding the loom.
export function sweep(position, normal, offset, points, radius, ring, guides) {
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

export function createLoom(bay, { compact = false, network = false, bridge = false } = {}) {
  const positions = [], normals = [], colors = [], faces = [];
  const paint = new Color();
  // Use the upper receptacles at the plinth so the bend clears the sill.
  const height = n => network ? 2.04345-(20-n)*.0889-(n ? .0615 : .0185) : row(n);

  // Only the five exposed sides of flush-mounted plugs need faces.
  function box(x, y, z, w, h, d, color, roll = 0, taper = 1) {
    const base = positions.length/3;
    const { position, normal } = cube.attributes;
    const c = Math.cos(roll), s = Math.sin(roll);
    const sides = taper<1 || z<=.024 ? 5 : 6;
    paint.setHex(color);
    for (let i = 0; i < sides*4; i++) {
      const nose = taper<1 && position.getZ(i)>0;
      const scale = nose ? taper : 1, gain = nose ? .28 : 1;
      const u = position.getX(i)*w*scale, v = position.getY(i)*h*scale;
      const a = normal.getX(i), b = normal.getY(i);
      positions.push(x + c*u - s*v, y + s*u + c*v, z + position.getZ(i)*d);
      normals.push(c*a - s*b, s*a + c*b, normal.getZ(i));
      colors.push(paint.r*gain, paint.g*gain, paint.b*gain);
    }
    for (let i=0;i<sides*6;i++) faces.push(base + cube.index.array[i]);
  }

  function cable(path, color, live = false) {
    const curve = new CatmullRomCurve3(path.map(p => new Vector3(...p)));
    const points = live ? curve.getSpacedPoints(spans) : fixedSpine(curve, compact);
    const ring = live ? freeRing : fixedRing;
    const offset = positions.length;
    const radius = live ? .0048 : color === paper ? .0033 : network ? .00435 : .0041;
    sweep(positions, normals, offset, points, radius, ring);
    paint.setHex(color);
    const n = ring.length;
    for (let i = 0; i < points.length; i++) {
      const light = .51 + (live ? .65 : .44)*smoothstep(points[i].z, .04, .106);
      for (let j = 0; j < n; j++) {
        colors.push(paint.r*light, paint.g*light, paint.b*light);
        if (i === 0) continue;
        const a = offset/3 + (i-1)*n + j, b = a + (j+1 === n ? 1-n : 1);
        faces.push(a, b, a+n, b, b+n, a+n);
      }
    }
    if (live) return [points, offset, radius, normals.slice(offset)];
  }

  function ports(center, level, jackets, sign = 1) {
    const y = height(level), n = jackets.length;
    const sockets = jackets.map((_, i) => {
      if (!network) return center + sign*(i-(n-1)/2)*socketPitch;
      // The network insert has six 75 mm banks; every third row is duplex.
      const k = sign > 0 ? i : 3-i;
      const slot = (20-level)%3 ? .0095+k*.018 : .012+(k%2)*.014+Math.floor(k/2)*.035;
      return -.2295 + center*.075 + slot;
    });
    const x = (sockets[0]+sockets[n-1])/2;
    const width = Math.abs(sockets[n-1]-sockets[0])+.015;
    box(x, y, .016, width+.007, .024, .015, nickel);
    box(x, y, .024, width+.002, .019, .006, black);
    sockets.forEach((u,i) => {
      box(u,y,.038,.014,.013,.026,jackets[i],0,.76);
    });
    return sockets;
  }

  function clasp(dir, x, y, z, count, comb, tag) {
    const w = count*tiePitch, jaw = x + dir*(w/2+.002);
    box(jaw,y,(z+.017)/2,.006,.016,z-.001,nickel);
    box(x,y,z-.007,w+.011,comb ? .029 : .012,.005,black);
    if (comb) {
      for (let i=0; i<=count; ++i) {
        box(x+i*tiePitch-w/2,y,z,.0012,.025,.012,nickel);
      }
    } else box(x-dir*(w/2+.002),y,z,.004,.011,.014,black);
    box(x,y,z+.007,w+.01,.011,.004,black);
    box(jaw,y,z+.009,.009,.008,.006,nickel);
    if (!tag) return;
    const u = x-dir*.007, roll = dir*.15;
    box(u,y,z+.011,.041,.017,.003,paper,roll);
    box(u-.014,y-.014*roll,z+.013,.007,.012,.002,tag,roll);
    for (const dx of [-.005,.001,.009,.015]) {
      box(u+dx,y+dx*roll,z+.013,dx === .001 ? .004 : .002,.01,.002,black,roll);
    }
  }

  // Feed a full bank into the side raceway. Peel off the innermost lanes
  // at each take-off, narrowing the next strap around only the survivors.
  function fan(dir, from, returns, jackets, tag = false) {
    const [start, top] = from, a = height(top), n = jackets.length;
    const first = ports(start,top,jackets,dir);
    const rail = dir*(bridge ? .293 : dir > 0 ? .297 : .287);
    const depth = bridge ? .141 : dir>0 && a>1 && height(returns.at(-1)[1])<1.22 ? .108 : .077;
    const guides = [];
    let used = 0;
    function guide(y, comb = false) {
      const center = rail + .002*Math.sin(11*y+bay);
      const z = depth + .005*Math.cos(8*y+bay);
      clasp(dir,center,y,z,n-used,comb,comb && tag && jackets[0]);
      guides.push([center-dir*used*tiePitch/2,y,z]);
    }
    guide(a-Math.min(.123,(a-height(returns[0][1]))*.5),true);
    for (const [end, level, count = n-used] of returns) {
      const b = height(level);
      const last = ports(end,level,jackets.slice(used,used+count),-dir);
      const exit = b+.074;
      const gap = guides.at(-1)[1]-exit;
      if (gap > .38) guide(exit+gap*.54);
      if (gap > .107) guide(exit);
      for (let j=0; j<count; j++) {
        const i = used+j, lane = i-(n-1)/2;
        const u = first[i], v = last[j];
        const slot = dir*lane*tiePitch;
        const [neck,y,z] = guides[0];
        const dx = neck+slot-u;
        const lip = depth+.028+.005*lane;
        const path = [
          [u,a,.045], [u,a,.065], [u+dx*.12,a-.011,lip-.007],
          [u+dx*.56,a-.026+.007*lane,lip+.006],
          [u+dx-dir*.018,a-.035+.006*lane,lip],
          [neck+slot,a-.054+.002*lane,z+.01],
          [neck+slot,y+.015,z],[neck+slot,y-.015,z],
        ];
        for (let g=1;g<guides.length;g++) {
          const [x,y,z] = guides[g];
          path.push([x+slot,y,z]);
        }
        const railX = guides.at(-1)[0]+slot;
        const run = railX-v;
        const spread = .01*(j-(count-1)/2);
        const low = .041+spread+.009*Math.sin(level+bay);
        if (network && !level) {
          path.push([v+run*.86,b+.047-spread,lip],
            [v+run*.37,b+.029-spread,lip+.009], [v+run*.09,b+.014,lip]);
        } else {
          path.push([railX,b+.024,lip-.016], [v+run*.9,b-low*.46,lip+.005],
            [v+run*.65,b-low*.92,lip+.012], [v+run*.32,b-low,lip+.013],
            [v+run*.09,b-low*.67,lip+.008]);
        }
        path.push([v,b,.068], [v,b,.045]);
        cable(path,jackets[i]);
      }
      used += count;
    }
  }

  // Short cross-patches ride behind the pendant. Bind at the low point,
  // with a straight landing each side of the sleeve.
  function jumper(from, top, to, bottom, sag, jackets) {
    const a = height(top), b = height(bottom);
    const first = ports(from,top,jackets), last = ports(to,bottom,jackets,-1);
    const x = (first[0]+last[0])*.5 + .012*Math.sin(top+bay);
    const y = Math.min(a,b)-sag, z = network ? .137 : .112;
    jackets.forEach((color,i) => {
      const u = first[i], v = last[i], low = y+i*tiePitch;
      cable([
        [u,a,.045],[u,a,.071],[u+(x-u)*.22,a-.027+i*.007,z-.013],
        [x-.011,low,z],[x+.011,low,z],[v+(x-v)*.24,b-.033+i*.007,z-.009],
        [v,b,.065],[v,b,.045],
      ],color);
    });
    const h = jackets.length*tiePitch;
    box(x,y+(h-tiePitch)/2,z,.014,h+.003,.014,top%2 ? black : paper);
  }

  function build(live = false) {
    const geometry = new BufferGeometry();
    geometry.setIndex(faces);
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('normal',live ? new Float32BufferAttribute(normals,3) :
      new Int8BufferAttribute(normals.map(v => Math.round(127*v)),3,true));
    geometry.setAttribute('color',live ? new Float32BufferAttribute(colors,3) :
      new Uint8BufferAttribute(colors.map(c => Math.round(255*c)),3,true));
    return geometry;
  }
  return { fan, jumper, ports, cable, build, indexCount:()=>faces.length };
}
