import { DataTexture, LinearFilter, RGFormat, UnsignedByteType } from 'three';

// The 2.16 × 1.40 m film, sampled at cell centres. Shallow-water speed
// sqrt(g * depth) gives a Courant number of .49, below the 2D limit 1/sqrt(2).
const width = 108, height = 70, cell = .02, depth = .036, hz = 60;
const cx = (width-1)/2, cz = (height-1)/2;
const courant2 = 9.81 * depth / (cell*hz)**2;
export const bank = (x, z) => Math.min(Math.hypot(.75*x, z),
  Math.hypot(.66*(x+.45), z-.02)+.2, Math.hypot(.85*(x-.5), z-.08)+.21);
const wet = (x, z) => bank(x, z) < .52;

// Share the three-lobed shoreline across bays. Absorb waves before the
// noisy margin of the spill; the outer grid cells always stay dry.
const damping = new Float32Array(width*height);
const cells = [];
for (let z = 1; z < height-1; z++) for (let x = 1; x < width-1; x++) {
  const d = bank((x-cx)*cell, (z-cz)*cell);
  if (d < .56) {
    const edge = Math.max(0, (d-.4)/.16);
    damping[z*width+x] = Math.exp(-(1.9 + 60*edge*edge)/hz);
    cells.push(z*width+x);
  }
}

// Store -dh/dx and -dh/dz for the upward normal. In the spill shader:
// (texture2D(ripples, .5 + q / vec2(2.16, 1.4)).rg * 255. - 128.) / 512.
const encode = delta => Math.min(255, Math.max(0, Math.round(128 + delta*512/(2*cell))));

function normalMap() {
  const pixels = new Uint8Array(width*height*2).fill(128);
  const map = new DataTexture(pixels, width, height, RGFormat, UnsignedByteType);
  map.magFilter = map.minFilter = LinearFilter;
  return map;
}

// Replay only needs the two normal bytes per wet cell, not the live heights
// and velocities. One immutable string per sampled field (7,740 bytes) fits
// in ~4 MiB per active bay over the recorder's entire 18-second ring.
export function createRippleReader() {
  const map = normalMap();
  const pixels = map.image.data;
  let loaded;
  return (frame = '') => {
    if (loaded === frame) return map;
    if (!frame) pixels.fill(128);
    else for (let n = 0; n < cells.length; n++) {
      const pair = frame.charCodeAt(n), i = cells[n]*2;
      pixels[i] = pair;
      pixels[i+1] = pair >> 8;
    }
    loaded = frame;
    map.needsUpdate = true;
    return map;
  };
}

export function createRipples() {
  let level = new Float32Array(width*height), previous = new Float32Array(width*height);
  const map = normalMap(), pixels = map.image.data;
  const packed = new Uint16Array(cells.length);
  let frame;
  let fraction, remaining, pulse, lastX, lastZ, lastJet;

  function reset() {
    level.fill(0);
    previous.fill(0);
    pixels.fill(128);
    frame = '';
    map.needsUpdate = true;
    fraction = remaining = pulse = lastX = lastZ = lastJet = 0;
  }

  // Kick velocity, not height. A raised rim balances the dip to avoid
  // steadily lowering the surface under continuous flow.
  function impulse(x, z, amount, radius, dx = 0, dz = 0) {
    if (!wet(x, z)) return;
    const u = cx + x/cell, v = cz + z/cell, r = radius/cell;
    for (let j = Math.ceil(v-r); j <= v+r; j++) for (let i = Math.ceil(u-r); i <= u+r; i++) {
      const k = j*width+i;
      const d = ((i-u)**2 + (j-v)**2)/(r*r);
      if (d >= 1 || !damping[k]) continue;
      // Sliding rubber pushes a crest ahead and leaves a trough behind.
      const shape = dx || dz ? 3.5*((u-i)*dx+(v-j)*dz)/r : 1-4*d;
      const kick = .0032 * amount * (1-d)**2 * shape;
      previous[k] = level[k] + Math.max(-.009, Math.min(.009, previous[k]-level[k]+kick));
    }
    remaining = 3*hz;
  }

  // One impulse per contact: a small drip (~.3) through a full boot plant (1).
  function strike(x, z, amount = 1) {
    if (amount > 0 && Number.isFinite(amount)) {
      impulse(x, z, Math.min(2, amount), .06 + .06*Math.min(1, amount));
    }
  }

  function step() {
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n];
      const decay = damping[i];
      const laplace = level[i-1] + level[i+1] + level[i-width] + level[i+width] - 4*level[i];
      previous[i] = decay * (2*level[i] - decay*previous[i] + courant2*laplace);
    }
    const swap = previous;
    previous = level;
    level = swap;
  }

  function update(dt, impactX = 0, impactZ = 0, jetStrength = 0, drags) {
    if (!(dt > 0 && Number.isFinite(dt))) return;
    const jet = jetStrength > 0 && Number.isFinite(jetStrength) && wet(impactX, impactZ)
      ? Math.min(2, jetStrength) : 0;
    const elapsed = Math.min(6, dt*hz); // At most the game's .1 s frame budget.
    const ticks = Math.floor(fraction + elapsed + 1e-9);
    let changed = false;
    for (let tick = 1; tick <= ticks; tick++) {
      const blend = Math.min(1, (tick-fraction)/elapsed);
      if (drags?.length) for (const {x,z,dx,dz} of drags) {
        const distance = Math.hypot(dx,dz);
        if (!(distance > 0 && distance < .45)) continue;
        impulse(x+dx*(blend-1), z+dz*(blend-1), Math.min(.48, 13*distance/elapsed),
          .102, dx/distance, dz/distance);
      }
      if (jet) {
        // Follow a moving landing point through catch-up steps. Pressure
        // drives both the core flow and the cadence of breaking drops.
        const t = lastJet ? blend : 1;
        const pressure = lastJet + (jet-lastJet)*t;
        const burst = pulse <= 1e-9;
        if (burst) pulse += hz;
        pulse -= 3 + 3*pressure;
        impulse(lastX + (impactX-lastX)*t, lastZ + (impactZ-lastZ)*t, pressure*(burst ? .95 : .17), .09);
      } else pulse = 0;
      if (!remaining) continue;
      changed = true;
      if (--remaining) step();
      else {
        level.fill(0);
        previous.fill(0);
      }
    }
    fraction = Math.max(0, fraction + elapsed - ticks);
    lastX = jet ? impactX : 0;
    lastZ = jet ? impactZ : 0;
    lastJet = jet;
    if (!changed) return;
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n];
      pixels[2*i] = encode(level[i-1] - level[i+1]);
      pixels[2*i+1] = encode(level[i-width] - level[i+width]);
      packed[n] = pixels[2*i] | pixels[2*i+1] << 8;
    }
    frame = remaining ? String.fromCharCode.apply(null, packed) : '';
    map.needsUpdate = true;
  }

  reset();
  return { map, update, strike, reset, get frame() { return frame; } };
}
