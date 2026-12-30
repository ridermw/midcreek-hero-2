import {
  Color, DataTexture, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, Shape, Vector3,
} from 'three';
import { fabricate } from './fabrication.mjs';
import { fittingHeight, rows, runs, tubeColor, tubeRange } from './lighting-layout.mjs';
import { cutAt, gridDown, returnAge } from './squall.mjs';

const west = -7.6, east = 9.8, span = east - west, mid = (east + west) / 2;
const frames = [-6.4, -3.2, 0, 3.2, 6.4, 9.6];
const steel = 0xa8b7bc, slate = 0x536975, black = 0x1a2b34, porcelain = 0xd5d9d0;
const gold = 0xefb53c, teal = 0x3298a8, aqua = 0x77c2d0, jacket = 0x223d51;
const down = new Quaternion().setFromAxisAngle(new Vector3(1,0,0), Math.PI / 2);

// Linear transmission/occlusion, filtered before the narrow ribs go subpixel.
function profile(width, height, shade) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const value = shade((x + .5) / width, (y + .5) / height);
    pixels[i] = pixels[i+1] = pixels[i+2] = Math.round(255 * value);
    pixels[i+3] = 255;
  }
  const map = new DataTexture(pixels, width, height);
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function hanger(f, x, z, bottom, top = 5.31) {
  f.panel(x, top - .005, z, top < 5 ? .078 : .198, .2, f.contact, down);
  f.box(x, top - .011, z, .076, .026, .083, slate);
  f.box(x, top - .031, z, .036, .018, .036, black, f.matte);
  f.box(x, (bottom + top) / 2, z, .014, top - bottom, .014, steel, f.metal);
  f.box(x, bottom + .005, z, .056, .012, .056, black, f.matte);
  f.box(x, bottom + .019, z, .034, .022, .034, steel, f.metal);
}

function roof(group, f) {
  // Continue the back gantry's webs, flanges and deck from their cut ends.
  f.box(1.2, 5.6, 2.825, 17.6, .12, 10.35, black, f.matte);
  for (const x of frames) {
    f.box(x, 5.5, 2.925, .145, .33, 10.15, 0x455661);
    f.box(x, 5.33, 2.94, .212, .041, 10.12, 0x77939b);
    f.box(x, 5.342, -2.12, .249, .104, .26, slate);
  }

  // Folded cassettes leave a continuous dogleg reveal into the dark plenum.
  const edge = [[-1.49,0],[-.64,0],[-.43,.17],[.72,.17],[.93,0],[1.49,0]];
  const outline = new Shape();
  outline.moveTo(...edge[0]);
  for (const point of edge.slice(1)) outline.lineTo(...point);
  for (const [x,z] of edge.reverse()) outline.lineTo(x, z + 1.645);
  outline.closePath();
  const pan = new ExtrudeGeometry(outline, { depth:.112, bevelEnabled:false });
  pan.rotateX(Math.PI / 2);
  const { position, uv } = pan.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / 2.98 + .5, position.getZ(i) / 1.815);
  }
  const underside = f.matte.clone();
  underside.map = profile(128, 64, (u, v) => {
    const edge = Math.min(u, 1-u);
    return (1 - .53 * Math.exp(-edge * 16)) * (.78 + .22 * Math.sin(v * Math.PI));
  });
  const pans = new InstancedMesh(pan, underside, 30);
  const matrix = new Matrix4(), tint = new Color();
  for (let i = 0; i < pans.count; i++) {
    const bay = Math.floor(i / 6);
    pans.setMatrixAt(i, matrix.makeTranslation(frames[bay] + 1.6, 5.54, -2.31 + (i % 6) * 1.68));
    pans.setColorAt(i, tint.setHex(i % 3 ? 0x77878c : 0x71828a));
  }
  group.add(pans);

  // Return-air header over the end gallery.
  f.box(9.89, 4.51, 1.325, .22, 2.06, 13.35, slate, f.matte);
  f.box(mid, 4.96, 7.91, span, 1.16, .18, slate);
  for (let i = 0; i < 6; i++) {
    const z = -4.21 + i * 2.2;
    f.box(9.766, 4.81, z, .04, .786, 1.92, black, f.matte);
    for (let j = 0; j < 7; j++) {
      f.box(9.727, 4.49 + j * .106, z, .092, .047, 1.88, 0x869aa1, f.metal);
    }
  }
}

function drop(f, x, drift, y, z, colors) {
  // The take-off shoe spans two open rungs. Leave a straight length for
  // each strain relief before bending into the wireway on top of the racks.
  const foot = MathUtils.clamp(z, -.913, -.681);
  const width = colors.length * .024 + .01;
  colors.forEach((color, i) => {
    const spread = (i - (colors.length-1)/2) * .024;
    const u = x + spread;
    f.cable([[x-.28,y+.045,z+spread],[x-.125,y+.052,z+spread],
      [u-.035,y+.025,z+spread*.4],[u,y-.032,z],[u,y-.134,z],
      [u+drift,3.143,foot],[u+drift,3.054,foot],[u+drift,2.942,foot]], .011, color, 16);
  });
  f.box(x,y-.008,z,.22,.021,.064,slate);
  f.box(x,y-.034,z,width+.02,.035,.047,black,f.matte);
  f.box(x+drift,3.008,foot,width+.021,.034,.049,black,f.matte);
  for (const [u,v,w] of [[x,y-.104,z],[x+drift,3.09,foot]]) {
    f.box(u,v,w,width,.024,.034,black,f.matte);
    f.box(u+width*.32,v,w+.018,.017,.017,.011,slate);
  }
}

function harness(f, z, y, side, bridge, conduit) {
  const v = z + .239, h = y + .046;
  f.pipe([west,h,v], [east,h,v], .023, 0x8b9ca2, conduit);
  for (const x of frames) {
    f.pipe([x-.046,h,v], [x+.046,h,v], .029, black, f.matte);
    f.pipe([x-.023,h,v], [x+.023,h,v], .031, steel, f.metal);
  }

  // Hold the jackets together at each cinch, allowing some lay and slack
  // between them. Only the two fibre runs turn onto the high bridge.
  const bunches = [
    [-.228,.011,[gold,gold,jacket],10,0], [-.128,.019,[jacket,aqua],11],
    [-.041,.012,[gold,jacket],13], [.054,.012,[teal,aqua,teal],9,1],
    [.157,.014,[aqua,jacket],12],
  ];
  for (const [index,[offset,r,colors,count,turn]] of bunches.entries()) {
    const lane = z + offset, low = y + .023 + r;
    const riser = turn == null ? null : bridge + (side > 0 ? .222 : -.077) - turn * .138;
    const end = riser == null ? east : 6.54;
    const interval = (end - west) / count;
    const pitch = r * 2.15, width = colors.length * pitch;
    const course = x => lane + .012*Math.sin(1.9*x+side) + .008*Math.sin(index+.9*x);
    for (let n = 0; n < count; n++) {
      const x = west + (n+.5) * interval;
      f.box(x, low, course(x), .019, r*2+.009, width+.006, black, f.matte);
      if ((n + index * 3) % 7 === 0) {
        f.box(x+.054, low, course(x+.054), .039, r*2+.006, width+.004, porcelain, f.matte);
      }
    }
    const high = 4.63 + r;
    colors.forEach((color, i) => {
      const spread = (i - (colors.length-1)/2) * pitch;
      const at = lane + spread, path = [[west,low,at]];
      for (let n = 1; n < 2*count; n++) {
        const x = west + n * interval * .5;
        const slack = n % 2 ? 0 : .5 + .5*Math.sin(x*2+i);
        path.push([x,low+.016*slack,course(x)+spread*(1+.24*slack)]);
      }
      path.push([end,low,at]);
      f.cable(path, r, color, 2*count);
      if (riser == null) return;
      const x = riser - spread;
      f.cable([[end,low,at],[6.8,low+.021,at],[7.01,low+.22,at],
        [7.17,4.49,at],[7.34,4.81,at],[x-.033,4.785,at+.07],
        [x,high,at+.28],[x,high,at+.53]], r, color, 18);
      f.pipe([x,high,at+.53], [x,high,7.86], r, color, f.matte);
    });
    if (riser != null) {
      f.box(end, low, lane, .044, r*2+.012, width+.012, black, f.matte);
      f.box(riser, high, lane+.45, width+.012, r*2+.012, .035, black, f.matte);
    }
  }
  if (side > 0) {
    for (const [x,drift,bunch] of [[-3,.31,0],[1.6,-.19,3],[5.8,.24,4]]) {
      const [offset,,colors] = bunches[bunch];
      drop(f,x,drift,y,z+offset,colors);
    }
  }
}

function ladders(f) {
  const bridge = 7.72, high = 4.6;
  const ribs = profile(2, 16, (_, v) => .64 + .36 * Math.cos(v * 2 * Math.PI));
  ribs.wrapT = RepeatWrapping;
  ribs.repeat.y = span / .017;
  const conduit = new MeshStandardMaterial({
    map:ribs, bumpMap:ribs, bumpScale:.0016, metalness:.19, roughness:.46,
  });
  for (const z of [-.82, 1.46, 4.99, 7.62]) {
    f.box(mid, 5.19, z, span, .24, .126, slate);
    f.box(mid, 5.064, z, span, .041, .211, steel, f.metal);
    f.box(bridge, high - .024, z, .828, .054, .076, steel, f.metal);
    for (const side of [-1,1]) hanger(f, bridge + side * .37, z, high, 5.045);
  }
  for (const side of [-1,1]) {
    f.box(bridge + side * .31, high + .072, 3.36, .026, .142, 9.06, steel, f.metal);
  }
  for (let j = 0; j < 30; j++) {
    f.box(bridge, high + .015, -1.076 + j * .302, .616, .03, .034, slate, f.metal);
  }

  for (const [z, y, side] of [[-.8,3.65,1],[3.29,3.84,-1]]) {
    for (const s of [-1,1]) {
      const rail = z + s * .306;
      f.box(mid, y + .014, rail, span, .024, .022, steel, f.metal);
      f.box(mid, y + .124, rail, span, .014, .017, steel, f.metal);
      f.box(mid, y + .018, z + s * .092, span, .01, .01, steel, f.metal);
      // Join the tray sections a quarter-span past the trapezes.
      for (const support of frames) {
        const x = support + .8;
        if (x >= east) continue;
        f.box(x, y + .065, rail + s * .013, .225, .122, .011, steel);
        for (const dx of [-.073,.073]) {
          f.pipe([x+dx,y+.065,rail+s*.018], [x+dx,y+.065,rail+s*.027], .012, black);
        }
      }
    }
    for (let j = 0; j < 87; j++) {
      const x = -7.5 + j * .2;
      f.box(x, y + .008, z, .013, .014, .622, steel, f.metal);
      for (const s of [-1,1]) f.box(x, y + .07, z + s * .306, .01, .106, .01, steel, f.metal);
    }
    for (const x of frames) {
      f.box(x, y - .026, z, .078, .057, .83, steel, f.metal);
      f.box(x, y - .054, z, .041, .006, .79, slate, f.matte);
      for (const s of [-1,1]) {
        hanger(f, x, z + s * .375, y);
        f.box(x, y - .061, z + s * .375, .039, .017, .039, black);
      }
    }
    harness(f, z, y, side, bridge, conduit);
  }
}

function headers(f) {
  for (const [z, y] of [[-1.586,4.28],[4.052,4.19]]) {
    for (const [dz, radius, color] of [[-.15,.098,0x26809a],[.069,.083,0xa35039],[.211,.032,steel]]) {
      const v = z + dz, h = y + radius;
      f.pipe([west,h,v], [east,h,v], radius, color, f.enamel);
      for (const x of frames) {
        f.pipe([x-.041,h,v], [x+.041,h,v], radius+.012, steel, f.metal);
        if (radius > .06) f.pipe([x-.29,h,v], [x-.21,h,v], radius+.002, porcelain, f.matte);
      }
    }
    for (const x of frames) {
      f.box(x, y - .036, z, .088, .051, .67, steel, f.metal);
      for (const s of [-1,1]) hanger(f, x, z + s * .296, y - .01);
    }
  }
}

function sampling(f) {
  const red = 0xb44231, y = 3.636, end = 9.69;
  // Aspirating detector, with a separate suction line for each aisle.
  f.box(-7.359, 3.795, 3.1, .44, .612, .758, red);
  f.box(-7.127, 3.8, 3.1, .033, .481, .65, black);
  f.box(-7.103, 3.891, 3.1, .02, .165, .458, 0x638c96);
  for (let i = 0; i < 7; i++) f.box(-7.104, 3.678, 2.89 + i * .07, .027, .088, .018, slate);
  for (const [z, sign, pitch] of [[.53,1,2.4],[5.61,-1,3.2]]) {
    f.pipe([-7.248,y,3.1], [-7.248,y,z+.2*sign], .028, red, f.enamel);
    f.cable([[-7.248,y,z+.2*sign],[-7.248,y,z+.12*sign],[-7.213,y,z+.035*sign],
      [-7.128,y,z],[-7.048,y,z]], .028, red, 10);
    f.pipe([-7.048,y,z], [end,y,z], .028, red, f.enamel);
    f.pipe([end-.03,y,z], [end+.03,y,z], .04, porcelain);
    for (const x of frames) {
      hanger(f, x, z, y + .036);
      f.pipe([x-.033,y,z], [x+.033,y,z], .038, steel);
    }
    for (let x = -5.2; x < 9.4; x += pitch) {
      f.pipe([x-.074,y,z], [x+.074,y,z], .038, porcelain, f.enamel);
      f.pipe([x,y,z], [x,y-.074,z], .026, red, f.enamel);
      f.pipe([x,y-.074,z], [x,y-.121,z], .054, porcelain, f.enamel);
      f.pipe([x,y-.121,z], [x,y-.134,z], .03, black, f.matte);
    }
  }
}

function diffusers() {
  // Fold only the outer 10 mm down to the louvre rim. Reflected light
  // on the return tracks its own ballast, including during a partial trip.
  const map = profile(512, 64, (u, v) => {
    const across = Math.abs(2*v-1);
    const tube = .038 + .89 * Math.exp(-7.6 * across * across);
    const bevel = 1 - MathUtils.smoothstep(Math.abs(across-.94), .012, .059);
    const end = .16 + .84 * MathUtils.smoothstep(Math.min(u, 1-u), .002, .048);
    const flute = .86 + .14 * Math.cos(u * 256 * Math.PI);
    return (tube * flute + .032 * bevel) * end;
  });
  const face = new PlaneGeometry(1, 1, 1, 3).rotateX(Math.PI / 2);
  const { position, uv } = face.attributes;
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i);
    if (Math.abs(z) === .5) position.setY(i, -.014);
    else position.setZ(i, Math.sign(z) * .436);
    uv.setY(i, position.getZ(i)+.5);
  }
  face.computeVertexNormals();
  return new InstancedMesh(face, new MeshBasicMaterial({map}), rows.length * runs.length * 2);
}

function strips(group, f) {
  // Probe plane 2.82 m above the rack centre, in linear HDR (surfaces.mjs).
  const battery = new Color(2.1, .86, .22), alarm = new Color(2.7, .23, .052);
  const caution=new Color(8.7,2.59,.39), emergency=new Color(10.8,.79,.16);
  const lamps = diffusers();
  lamps.name='Aisle diffusers';
  const matrix = new Matrix4(), tubes = [];
  for (let row = -2; row <= 2; row++) {
    const z = rows[row+2];
    f.box(mid, 4.097, z, span, .112, .129, slate);
    const back = row === -2;
    for (const x of back ? [-6,-4,-2,0,2,4,6,8] : frames) {
      hanger(f, x, z, 4.15, back ? 4.386 : 5.31);
    }
    for (const [run,[a,b]] of runs.entries()) {
      const x = (a + b) / 2, length = b - a;
      f.box(x, 4.005, z, length + .102, .099, .377, porcelain);
      f.box(x, 3.954, z, length + .05, .027, .378, black, f.matte);
      f.box(x, fittingHeight-.002, z, length, .032, .009, steel);
      const cells = Math.round(length / .19);
      for (let i = 1; i < cells; i++) {
        f.box(a + length*i/cells, fittingHeight-.009, z, .0035, .021, .33, porcelain);
      }
      for (const side of [-1,1]) {
        const cap = x + side * (length / 2 + .025);
        f.box(cap, 3.981, z, .05, .133, .39, steel);
        for (const dz of [-.132,.132]) f.box(cap,3.914,z+dz,.014,.004,.014,slate);
        f.box(x, 3.932, z + side * .17, length, .033, .02, porcelain);
        f.box(x, 3.936, z + side * .185, length, .049, .013, steel, f.metal);
        const v = z + side * .082, white = new Color(...tubeColor(row,run,side));
        lamps.setMatrixAt(tubes.length, matrix.makeScale(length,1,.156).setPosition(x,fittingHeight,v));
        lamps.setColorAt(tubes.length, white);
        tubes.push({x, white, color:white.clone(), bank:x < -.8 ? 0 : x < 4 ? 1 : 2,
          primary:side < 0, backup:side > 0 && (row + run) % 2 === 0,
          delay:MathUtils.clamp((x + 4.7) / 12.6, 0, 1) * 2.12 + Math.abs(row) * .066});
      }
    }
  }
  lamps.instanceColor.setUsage(DynamicDrawUsage);
  group.add(lamps);

  // The same two ballasts feed both the visible fitting and its illumination.
  const colors=new Uint8Array(6*5*4);
  const radiance=new DataTexture(colors,6,5);
  radiance.minFilter=radiance.magFilter=LinearFilter;
  const encode=sum=>Math.min(255,Math.round(sum*255/(2*tubeRange)));
  function refresh() {
    for(let i=0;i<tubes.length;i+=2){
      const a=tubes[i].color,b=tubes[i+1].color;
      colors[2*i]=encode(a.r+b.r);
      colors[2*i+1]=encode(a.g+b.g);
      colors[2*i+2]=encode(a.b+b.b);
      colors[2*i+3]=255;
    }
    radiance.needsUpdate=true;
  }
  refresh();
  const target = new Color(), reserve = new Color();
  let previous, syncedAt;
  function update(state, job, time, dt) {
    const { grid, storm, reduced } = state;
    const rising=returnAge(state,time);
    const cut=gridDown(state.plant);
    const stable = grid?.phase === 'stable';
    const trip = grid?.phase === 'tripped' || grid?.phase === 'locked';
    const live = !grid && state.phase !== 'clear' && state.phase !== 'done';
    const fire = live && job.type === 'fire';
    const outage = live && job.type === 'power' && !state.step;
    const blend = reduced || cut || state.replaying || previous !== grid || !dt ? 1 : 1 - Math.exp(-dt * 15);
    const transfer=cut&&!state.plant.untimed&&!reduced?state.plant.time-cutAt:Infinity;
    if (!stable || previous !== grid) syncedAt = undefined;
    if (stable) syncedAt ??= state.restoredAt ?? time;
    previous = grid;
    let dirty = false;
    for (let i = 0; i < tubes.length; i++) {
      const tube = tubes[i];
      target.copy(tube.white);
      if (storm) {
        const healthy=storm.phase==='won';
        const available=storm.power*(1-.38*storm.rain);
        target.multiplyScalar(healthy?1:.009+.93*available);
        if (storm.phase==='recovery'&&!reduced) {
          const front=MathUtils.smoothstep(4-storm.remaining-tube.delay,0,.38);
          target.multiplyScalar(.1+.9*front);
        }
        if (tube.backup && storm.power<.5)target.copy(storm.phase==='lost'?alarm:battery);
      } else if (grid) {
        // Only one ballast per fitting comes back on a sector tie. Locking
        // sync brings the full pair up behind the travelling bridge light.
        const fed = tube.primary && tube.bank < grid.banks;
        target.multiplyScalar(fed ? .08 + .19 * grid.power : .004);
        if (tube.backup) target.copy(trip ? alarm : battery);
        if (stable) target.lerp(tube.white, reduced ? 1 :
          MathUtils.smoothstep(time - syncedAt - tube.delay, 0, .2));
      } else if(state.plant){
        const {load,alert,sites,trip}=state.plant;
        const offline=!sites[2].step&&tube.bank===1;
        if(trip)target.copy(tube.backup?emergency:battery).multiplyScalar(tube.backup?.69:.025);
        else if(tube.backup&&(offline||alert)) {
          target.copy(caution).lerp(emergency,Math.min(1,alert*.34));
          target.multiplyScalar(.66+.14*alert);
        } else if(offline)target.multiplyScalar(tube.primary?.065:.006);
        else target.multiplyScalar(tube.primary?.68+.32*load:load*load);
        // Keep the reserve lit until this ballast has its own feed again.
        if(!trip&&(cut||rising>=0&&rising<tube.delay+.34)) {
          const online=MathUtils.smoothstep(transfer,.045+tube.bank*.019,.18+tube.bank*.019);
          if(tube.backup)reserve.copy(caution).lerp(emergency,alert*.22).multiplyScalar(.32+.68*online);
          else reserve.copy(tube.white).multiplyScalar(.015+(tube.primary&&sites[2].step?.165*online:0));
          target.lerp(reserve,cut?1:1-MathUtils.smoothstep(rising-tube.delay,0,.34));
        }
      } else if (state.phase==='listen') {
        target.multiplyScalar(tube.primary?.075:.018);
        if(tube.backup)target.setRGB(.95,2.01,2.77);
      } else if (fire || outage) {
        const local = Math.abs(job.bay * .8 + .4 - tube.x) < 2.6;
        target.multiplyScalar(fire ? .19 : local ? .006 : .56);
        if (tube.backup) target.copy(fire ? alarm : battery);
      }
      const c = tube.color;
      if (Math.abs(c.r-target.r) + Math.abs(c.g-target.g) + Math.abs(c.b-target.b) < .0001) continue;
      lamps.setColorAt(i, c.lerp(target, blend));
      dirty = true;
    }
    if (dirty) {
      lamps.instanceColor.needsUpdate = true;
      refresh();
    }
  }
  return { update, radiance };
}

export function createCeiling(parent) {
  const group = new Group();
  const f = fabricate(group);
  f.contact = new MeshBasicMaterial({
    color:0, transparent:true, depthWrite:false, opacity:.73,
    alphaMap:profile(32, 32, (u,v) => 1 - MathUtils.smoothstep(Math.hypot(u-.5,v-.5), .17, .5)),
  });
  roof(group, f);
  ladders(f);
  headers(f);
  sampling(f);
  const ceiling = strips(group, f);
  f.finish();
  // The key is above the roof; don't occlude the gameplay lighting rig.
  for (const mesh of group.children) mesh.castShadow = mesh.receiveShadow = false;
  parent.add(group);
  return ceiling;
}
