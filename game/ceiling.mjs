import {
  BoxGeometry, Color, DataTexture, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh,
  LinearFilter, MathUtils, Matrix4, MeshBasicMaterial, Shape,
} from 'three';
import { fabricate } from './fabrication.mjs';

const west = -7.6, east = 9.8, span = east - west, mid = (east + west) / 2;
const frames = [-6.4, -3.2, 0, 3.2, 6.4, 9.6];
const steel = 0xa8b7bc, slate = 0x536975, black = 0x1a2b34, porcelain = 0xd5d9d0;
const fibre = [0xe7a52d, 0x3aa2b3];

function hanger(f, x, z, bottom, top = 5.31) {
  f.box(x, (bottom + top) / 2, z, .022, top - bottom, .022, steel, f.metal);
  f.box(x, top - .015, z, .104, .037, .095, slate);
  f.box(x, bottom + .012, z, .056, .037, .056, steel, f.metal);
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
  const pans = new InstancedMesh(pan, f.matte, 30);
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

function ladders(f) {
  const bridge = 7.72, high = 4.6;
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
      f.box(mid, y + .077, rail, span, .134, .018, slate, f.metal);
      for (const h of [.012,.144]) {
        f.box(mid, y + h, rail, span, .022, .048, steel, f.metal);
      }
      // Join the tray sections a quarter-span past the trapezes.
      for (const support of frames) {
        const x = support + .8;
        if (x >= east) continue;
        f.box(x, y + .078, rail + s * .014, .258, .102, .014, steel);
        for (const dx of [-.082,.082]) {
          f.pipe([x+dx,y+.078,rail+s*.02], [x+dx,y+.078,rail+s*.032], .016, black);
        }
      }
    }
    for (let j = 0; j < 54; j++) {
      f.box(-7.47 + j * .32, y + .016, z, .04, .032, .6, steel, f.metal);
    }
    for (const x of frames) {
      f.box(x, y - .026, z, .078, .057, .83, steel, f.metal);
      for (const s of [-1,1]) hanger(f, x, z + s * .375, y);
      for (const dx of [.27,1.87]) {
        if (x + dx < east) f.box(x + dx, y + .06, z, .046, .072, .535, black, f.matte);
      }
    }
    // Four tied bundles continue straight. The others fan up over the
    // bridge lip, entering opposite halves so the two routes don't cross.
    for (let i = 0; i < 8; i++) {
      const lane = z - .2275 + .065 * i, low = y + .057;
      if (i % 2) {
        const color = [black, 0x32677a, 0xd19327, 0xb8c9bf][(i-1)/2];
        f.pipe([west,low,lane], [east,low,lane], .024, color, f.matte);
      } else {
        const color = fibre[i < 4 ? 0 : 1];
        const x = bridge + side * (.243 - .032 * i);
        f.pipe([west,low,lane], [6.54,low,lane], .024, color, f.matte);
        f.cable([[6.54,low,lane],[6.8,low+.021,lane],[7.01,low+.22,lane],
          [7.17,4.49,lane],[7.34,4.81,lane],[x-.033,4.785,lane+.07],
          [x,4.655,lane+.28],[x,4.655,lane+.53]], .024, color, 20);
        f.pipe([x,4.655,lane+.53], [x,4.655,7.86], .024, color, f.matte);
      }
    }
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

function strips(group, f) {
  // Probe plane 2.82 m above the rack centre, in linear HDR (surfaces.mjs).
  const cool = new Color(8.2, 9.8884, 11.128), warm = new Color(9.81, 9.8542, 9.8471);
  const battery = new Color(2.1, .86, .22), alarm = new Color(2.7, .23, .052);
  const lamps = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 60);
  const matrix = new Matrix4(), tubes = [];
  for (let row = -2; row <= 2; row++) {
    const z = 2.32 * row;
    f.box(mid, 4.097, z, span, .112, .129, slate);
    const back = row === -2;
    for (const x of back ? [-6,-4,-2,0,2,4,6,8] : frames) {
      hanger(f, x, z, 4.15, back ? 4.386 : 5.31);
    }
    for (let run = 0; run < 6; run++) {
      const start = -9.6 + 3.28 * run;
      const a = Math.max(west + .14, start), b = Math.min(9.5, start + 3.06);
      const x = (a + b) / 2, length = b - a;
      f.box(x, 4.005, z, length + .102, .099, .391, porcelain);
      f.box(x, 3.954, z, length + .05, .027, .359, black, f.matte);
      for (const side of [-1,1]) {
        f.box(x + side * (length / 2 + .025), 3.981, z, .05, .12, .408, steel);
        f.box(x, 3.945, z + side * .186, length, .045, .018, steel, f.metal);
        const v = z + side * .082, white = v < 0 ? cool : warm;
        lamps.setMatrixAt(tubes.length, matrix.makeScale(length,.028,.156).setPosition(x,3.934,v));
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
  function refresh() {
    for(let i=0;i<tubes.length;i+=2){
      const a=tubes[i].color,b=tubes[i+1].color;
      colors[2*i]=Math.round((a.r+b.r)*255/24);
      colors[2*i+1]=Math.round((a.g+b.g)*255/24);
      colors[2*i+2]=Math.round((a.b+b.b)*255/24);
      colors[2*i+3]=255;
    }
    radiance.needsUpdate=true;
  }
  refresh();
  const target = new Color();
  let previous, syncedAt;
  function update(state, job, time, dt) {
    const { grid, storm, reduced } = state;
    const stable = grid?.phase === 'stable';
    const trip = grid?.phase === 'tripped' || grid?.phase === 'locked';
    const live = !grid && state.phase !== 'clear' && state.phase !== 'done';
    const fire = live && job.type === 'fire';
    const outage = live && job.type === 'power' && !state.step;
    const blend = reduced || state.replaying || previous !== grid || !dt ? 1 : 1 - Math.exp(-dt * 15);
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
