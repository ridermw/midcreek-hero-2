import { seeded } from './random.mjs';

// Dimensions (including tool depths) are mm. The stamp carries sRGB and
// two 4-bit finish values, never height: ink doesn't emboss the faceplate.
const finish = (rgb, rough, metal) => (rough << 28) | (metal << 24) | rgb;
const dark = finish(0x080e13, 14, 0), seal = finish(0x152027, 11, 0);
const polymer = finish(0x2a353b, 9, 1), graphite = finish(0x37454e, 8, 4);
const gunmetal = finish(0x55646b, 7, 7);
const blue = finish(0x275361, 8, 3), cyan = finish(0x2b8188, 7, 2);
const zinc = finish(0x8b989e, 6, 11), nickel = finish(0xc3cac8, 5, 13);
const steel = finish(0x60717a, 6, 10), brass = finish(0xcd984f, 6, 12);
const paper = finish(0xd2d3c4, 10, 0), ochre = finish(0xdba534, 9, 0);
const aged = finish(0xb4ae93, 12, 0), alloy = finish(0x99aeb3, 5, 11);
const red = finish(0xad5137, 8, 2), ink = finish(0x22272a, 10, 0);
const enamel = finish(0xe1e9df, 7, 2), satin = finish(0xa6bbc1, 8, 4);

// Five rows of three dots per glyph. Keep the smallest silk screen on
// whole texels, even on machines without the same system fonts.
const letters = {
  0:0o75557, 1:0o26227, 2:0o71747, 3:0o71717, 4:0o55711,
  5:0o74717, 6:0o74757, 7:0o71122, 8:0o75757, 9:0o75717,
  A:0o25755, B:0o65656, C:0o34443, D:0o65556, E:0o74647, F:0o74644,
  G:0o34753, H:0o55755, I:0o72227, K:0o55655, L:0o44447, M:0o57755,
  N:0o57555, O:0o25552, P:0o65644, R:0o65655, S:0o34216, T:0o72222,
  U:0o55557, V:0o55552, W:0o55775, X:0o55255, Y:0o55222, '-':0o00700, '!':0o22202,
};
const digits = n => String(n).padStart(2, '0');
// The riser takeoffs are 333 mm apart. Land their returns in the middle
// of a tray instead of interrupting a fold or straddling the rack gap.
export const couplers = [19,15,11,8,4].map(row => row*88.9 + 42);
export const lampCenters = kind => kind === 2 ? [216.5,313.5,410.5] : [63.5,274.5,485.5];

function press(kind, width, pitch, stock, height) {
  const random = seeded(575 + kind);
  const sx = width / 627, sy = pitch / 88.9;
  let row = 0;

  function plate(x, y, w, h, paint, z, radius = 0) {
    const left = Math.round(x * sx), right = Math.round((x + w) * sx);
    const top = row + Math.round(y * sy), bottom = row + Math.round((y + h) * sy);
    for (let v = top; v < bottom; v++) {
      const edge = radius - (Math.min(v - top, bottom - 1 - v) + .5) / sy;
      const trim = edge > 0 ? Math.round(sx * (radius - Math.sqrt(radius*radius - edge*edge))) : 0;
      const a = v * width + left + trim, b = v * width + right - trim;
      stock.fill(paint, a, b);
      if (z !== undefined) height.fill(z, a, b);
    }
  }

  function disc(x, y, r, paint, z) {
    plate(x - r, y - r, r * 2, r * 2, paint, z, r);
  }

  function print(x, y, label, paint = paper) {
    let base = (row + Math.round(y * sy)) * width + Math.round(x * sx);
    for (const c of label) {
      const glyph = letters[c];
      for (let j = 0; j < 15; j++) {
        if (glyph & (0o40000 >> j)) stock[base + Math.floor(j/3)*width + j%3] = paint;
      }
      base += 4;
    }
  }

  function bolt(x, y) {
    disc(x, y, 5.8, seal, -.7);
    disc(x, y, 4.7, zinc, .8);
    disc(x, y, 3.5, nickel, 1.5);
    plate(x - 2.3, y - .7, 4.6, 1.4, graphite, .3);
    plate(x - .7, y - 2.3, 1.4, 4.6, graphite, .3);
  }

  function tag(x, y, id, warning) {
    x += (random() - .5)*4;
    y += (random() - .5)*3;
    plate(x, y, 51, 17, warning ? ochre : random() < .36 ? aged : paper, undefined, 1);
    if (warning) {
      for (let i = 0; i < 12; i++) plate(x + 8 - i*.54, y + 2 + i, i*1.08 + 1, 1, ink);
      print(x + 7, y + 6, '!', ochre);
      print(x + 19, y + 2, 'CAUTION', ink);
      print(x + 19, y + 9, warning, ink);
    } else {
      for (let u = 3; u < 48; u += 2 + Math.floor(random()*2)) {
        plate(x + u, y + 2, random() < .35 ? 1.7 : .85, 6, ink);
      }
      print(x + 3, y + 9, id, ink);
    }
  }

  function latch(x, y, cap) {
    plate(x, y, 19, 57, seal, -.9, 4);
    plate(x + 2, y + 2, 15, 52, steel, 1, 3);
    plate(x + 4, y + 3, 11, 38, zinc, 2.2, 3);
    plate(x + 6, y + 9, 7, 29, polymer, .9, 3);
    plate(x + 4, y + 42, 11, 13, cap, 2, 2);
    for (let j = 0; j < 3; j++) plate(x + 5, y + 45 + 3*j, 9, 1, seal, 1.5);
    disc(x + 9.5, y + 6, 1.6, nickel, 2.5);
  }

  // Stagger the punches in texel space. A single continuous folded rim
  // surrounds each cutout, with the black plenum recessed behind it.
  function grille(x, y, w, h, paint) {
    plate(x - 2, y - 2, w + 4, h + 4, seal, -1.4, 3);
    plate(x, y, w, h, paint, -.4, 2);
    const step = Math.round(5.65 * sx), dy = Math.round(4.8 * sy);
    const bore = Math.round(step * .72);
    const left = Math.round(x * sx) + 2, right = Math.round((x + w) * sx) - step;
    const bottom = row + Math.round((y + h) * sy) - dy;
    for (let v = row + Math.round(y * sy) + 2, line = 0; v < bottom; v += dy, line++) {
      for (let u = left + (line % 2) * (step >> 1); u < right; u += step) {
        const start = v * width + u;
        for (let j = 0; j < dy - 1; j++) {
          const trim = Number(j === 0 || j === dy - 2);
          const a = start + j * width + trim, b = start + j * width + bore - trim;
          stock.fill(dark, a, b);
          height.fill(-2.1, a, b);
        }
      }
    }
  }

  function intake(x, cold) {
    plate(x, 9, 166, 66, seal, -1.3, 4);
    plate(x + 2, 11, 162, 62, cold ? enamel : steel, .5, 3);
    grille(x + 7, 16, 131, 52, cold ? zinc : graphite);
    plate(x + 68, 15, 4, 54, cold ? enamel : satin, .8, 2);
    latch(x + 143, 13, random() < .32 ? cyan : polymer);
  }

  function drives(x) {
    for (let j = 0; j < 3; j++) {
      const y = 9 + 22*j;
      plate(x, y, 166, 21, seal, -1, 3);
      plate(x + 2, y + 2, 161, 17, graphite, .4, 2);
      for (let i = 0; i < 12; i++) plate(x + 6 + i*7, y + 5, 4, 11, dark, -1.5, 2);
      plate(x + 91, y + 4, 47, 14, seal, -.3, 2);
      plate(x + 93, y + 5, 42, 11, satin, 1.7, 2);
      print(x + 99, y + 8, 'NVME 0' + j, ink);
      plate(x + 140, y + 4, 19, 13, random() < .48 ? cyan : blue, 1.4, 2);
      for (let i = 0; i < 4; i++) plate(x + 144 + i * 3, y + 6, 1, 8, seal, .8);
    }
  }

  function socket(x, y) {
    plate(x, y, 16, 17, zinc, 1, 1);
    plate(x + 1, y + 4, 14, 11, dark, -1.7);
    plate(x + 5, y + 2, 6, 3, dark, -1.7);
    for (let pin = 0; pin < 8; pin++) plate(x + 2 + pin*1.62, y + 11, .82, 3, brass, -1);
  }

  function patch(id) {
    const duplex = id % 3 === 0;
    for (let g = 0; g < 6; g++) {
      const x = 84 + g*75;
      for (const y of [7, 50]) {
        plate(x, y, 73, 24, seal, -1, 2);
        plate(x + 1, y + 1, 71, 21, duplex ? ochre : satin, .4, 1);
        if (duplex) {
          for (let k = 0; k < 2; k++) {
            const u = x + 3 + 35*k;
            plate(u, y + 3, 32, 17, zinc, 1.3, 2);
            plate(u + 1, y + 4, 30, 14, seal, -.6);
            const cap = random() < .3 ? cyan : blue;
            for (const d of [3, 17]) {
              plate(u + d, y + 5, 12, 12, cap, 1.6, 2);
              disc(u + d + 6, y + 11, 3.6, dark, -.3);
            }
            plate(u + 11, y + 16, 10, 3, brass, 1.5);
          }
        } else {
          for (let k = 0; k < 4; k++) {
            const u = x + 1.5 + 18*k;
            socket(u, y + 3);
            if (random() < .24) {
              plate(u + 1, y + 6, 14, 12, random() < .75 ? blue : polymer, 1.7, 1);
              plate(u + 4, y + 5, 8, 4, zinc, 1.8);
            }
          }
        }
      }
      if (g !== 2 && g !== 5) {
        plate(x + 1, 32, 71, 16, duplex ? ochre : paper, undefined, 1);
        print(x + 6, 37, 'PORT ' + digits(4*g + 1) + '-' + digits(4*g + 4), ink);
      }
    }
  }

  function cooler(id) {
    const clear = y => couplers.every(c => Math.abs(c - (id - 1)*88.9 - y) > 38);
    for (const x of [105, 398]) {
      plate(x, 9, 124, 66, satin, .3, 4);
      const start = x + (x === 105 ? 5 : 23);
      if (id % 3 === 0) grille(start, 14, 96, 56, graphite);
      else for (let n = 0; n < 16; n++) {
        const u = start + n*6;
        plate(u, 13, 4, 58, dark, -1.6, 2);
        plate(u + 1, 16, 1, 51, graphite, -.5);
      }
    }
    plate(234, 7, 159, 70, enamel, .6, 4);
    plate(236, 9, 155, 66, satin, .9, 3);
    for (const x of [240, 326]) {
      plate(x, 12, 61, 59, blue, .1, 4);
      if (clear(23)) {
        plate(x + 4, 17, 53, 4, x === 240 ? cyan : red, .6);
        print(x + 9, 24, x === 240 ? 'CHW IN' : 'CHW OUT');
      }
      if (clear(58)) plate(x + 5, 50, 51, 17, polymer, -.3, 1);
    }
    if (clear(58)) tag(331, 50, 'C-' + digits(id) + '-62', id % 4 === 1 ? 'DRAIN' : '');
    bolt(313.5, 17);
    bolt(313.5, 67);
    plate(49, 73, 529, 7, enamel, .7);
  }

  stock.fill(dark);
  height.fill(-3);
  for (const x of [3, 602]) {
    plate(x, 0, 22, 1866.9, steel, -.1);
    plate(x + 2, 0, 2, 1866.9, zinc, .6);
    for (let u = 0; u < 42; u++) {
      for (const dy of [6.35, 22.225, 38.1]) {
        const y = u*44.45 + dy;
        plate(x + 6, y - 4.75, 9.5, 9.5, dark, -2, 1);
        if (dy === 22.225) bolt(x + 11, y);
      }
    }
  }
  for (let i = 0; i < 21; i++, row += pitch) {
    const id = 42 - 2*i, cold = (i + kind) % 5 === 1;
    const network = kind === 1 && (i < 9 || i % 4 === 0);
    plate(27, 2, 573, 80, cold ? steel : graphite, .1, 4);
    plate(31, 4, 565, 2, cold ? nickel : zinc, .9);
    for (let n = 0; n < 4; n++) {
      plate(34+random()*501, 4, 7+random()*51, 2, n ? alloy : graphite, .8);
    }
    plate(30, 77, 567, 3, polymer, -.5);
    plate(47, 8, 533, 68, network ? blue : polymer, -.5, 3);
    for (const x of [29, 579]) {
      latch(x, 14, cold ? cyan : graphite);
      bolt(x + 9, 8);
    }
    print(55, 8, 'U' + digits(id));
    if (kind === 2) cooler(i + 1);
    else if (network) patch(i);
    else {
      for (const x of [85, 296]) {
        if ((i + (x === 85 ? 0 : 1)) % 4 === 2) drives(x);
        else intake(x, cold);
      }
      plate(515, 11, 57, 61, graphite, .6, 3);
      grille(521, 16, 45, 26, steel);
      tag(518, 50, 'S-' + digits(id) + '-04', i % 4 === 0 ? 'HOT' : '');
    }
    if (network) {
      latch(548, 13, cyan);
      print(541, 70, 'LINK');
    }
    // Recesses for the three actual 3D indicators, never painted light.
    for (const x of lampCenters(kind)) {
      plate(x - 9, 32, 18, 11, gunmetal, .9, 3);
      plate(x - 7, 34, 14, 7, seal, -.2, 2);
      if (!network && kind !== 2) {
        if (x === 274.5) socket(x - 8, 50);
        else {
          plate(x - 10, 53, 20, 10, zinc, .8, 1);
          plate(x - 9, 54, 18, 8, dark, -.8);
          plate(x - 7, 55, 14, 2, blue, -.1);
        }
      }
    }
  }
  if (kind === 2) {
    row = 0;
    for (const y of couplers) for (const x of [270.5, 356.5]) {
      plate(x - 29, y - 29, 58, 58, polymer, 1.3, 8);
      disc(x, y, 27, zinc, 2.1);
      disc(x, y, 25, x === 270.5 ? cyan : red, 2.3);
      disc(x, y, 22, nickel, 2.8);
      disc(x, y, 19, seal, .2);
    }
  }
}

function burnish(kind, w, h, stock, depth) {
  const random = seeded(42 + kind);
  const albedo = new Uint8ClampedArray(w*h*4);
  const normal = new Uint8Array(w*h*2), orm = new Uint16Array(w*h);
  const sx = .5*w/627, sy = .5*h/1866.9;
  for (let i = 0; i < 800; i++) {
    const a = Math.floor(random()*(w - 56)), b = Math.floor(random()*(h - 16)) + 8;
    const tilt = (random() - .5)*.28, length = 6 + random()*49;
    for (let j = 0; j < length; j++) depth[(b + Math.round(j*tilt))*w + a + j] -= .14;
  }
  for (let y = 0; y < h; y++) {
    const far = y < 4 || y >= h - 4 ? 0 : w*4;
    const near = y === 0 || y === h - 1 ? 0 : w;
    // A brushing pass runs across the sheet; the shorter scratches wander.
    const score = random() - .5;
    let brush = score;
    for (let x = 0, i = y*w; x < w; x++, i++) {
      const grain = random() - .5;
      brush = brush*.94 + grain*.31;
      const stamp = stock[i], metal = (stamp >> 24) & 15;
      const z = depth[i], l = x ? depth[i-1] : z, r = x < w-1 ? depth[i+1] : z;
      const t = depth[i-near], b = depth[i+near];
      const d = Math.min(4, x, w-1-x);
      const local = l + r + t + b - 4*z;
      const wide = depth[i-d] + depth[i+d] + depth[i-far] + depth[i+far] - 4*z;
      const cavity = Math.max(0, local) + .42*Math.max(0, wide);
      const edge = Math.max(0, -local);
      // In rack space +V is up, opposite to the row direction. Three
      // reconstructs the normal's Z component for tangent-space RG maps.
      const nx = (l - r)*sx + grain*.027;
      const ny = (b - t)*sy + (brush + score*.53)*metal*.012;
      const k = 127.5/Math.sqrt(1 + nx*nx + ny*ny);
      normal[2*i] = 128 + nx*k;
      normal[2*i+1] = 128 + ny*k;
      const ao = Math.max(2, 15.5 - cavity*1.6);
      const rough = Math.min(15, Math.max(3, (stamp >>> 28) + .5 + grain + brush*2 + score*metal*.2 + (cavity - edge)*.51));
      // The otherwise unused low nibble carries open area. Mip filtering
      // integrates the holes at a distance instead of making the grille blink.
      const open = stamp === (dark>>>0) && z < -1.35 && z > -2.8 ? 15 : 0;
      orm[i] = (ao << 12) | (rough << 8) | (metal << 4) | open;
      const gain = 1 + edge*.049 - cavity*.047;
      const wear = grain*7 + (brush*1.4 + score)*metal;
      albedo[4*i] = ((stamp >> 16) & 255)*gain + wear;
      albedo[4*i+1] = ((stamp >> 8) & 255)*gain + wear;
      albedo[4*i+2] = (stamp & 255)*gain + wear;
      albedo[4*i+3] = 255;
    }
  }
  return { albedo:new Uint8Array(albedo.buffer),normal,orm };
}

export function* mill(pitch, kinds = [0,1,2]) {
  const width = 8 * pitch, height = 21 * pitch;
  const stock = new Uint32Array(width * height);
  const depth = new Float32Array(width * height);
  for (const kind of kinds) {
    press(kind, width, pitch, stock, depth);
    yield burnish(kind, width, height, stock, depth);
  }
}
