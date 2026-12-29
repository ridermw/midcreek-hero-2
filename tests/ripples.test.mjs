import test from 'node:test';
import assert from 'node:assert/strict';
import { createRipples } from '../game/ripples.mjs';

// Sample the packed normal as the floor material does, in local metres.
function slope({ map }, x, z) {
  const { data, width, height } = map.image;
  const column = Math.floor((.5 + x/2.16)*width);
  const row = Math.floor((.5 + z/1.4)*height);
  const i = 2*(row*width+column);
  return [(data[i]-128)/512, (data[i+1]-128)/512];
}

const energy = ({ map }) => map.image.data.reduce((sum, value) => sum + (value-128)**2, 0);

test('a strike dents the surface locally, travels in metres along both axes, then settles', () => {
  const pool = createRipples();
  assert.equal(energy(pool), 0);
  pool.strike(-.25, .11, 1);
  pool.update(1/60);
  assert.ok(slope(pool, -.29, .11)[0] > 0 && slope(pool, -.21, .11)[0] < 0);
  assert.ok(slope(pool, -.25, .07)[1] > 0 && slope(pool, -.25, .15)[1] < 0);
  assert.deepEqual(slope(pool, -.05, .11), [0, 0]);
  assert.deepEqual(slope(pool, -.25, .31), [0, 0]);
  for (let i = 1; i < 18; i++) pool.update(1/60);
  assert.ok(Math.abs(slope(pool, -.05, .11)[0]) > .01);
  assert.ok(Math.abs(slope(pool, -.25, .31)[1]) > .01);
  const travelling = energy(pool);
  for (let i = 0; i < 6; i++) pool.update(.1);
  assert.ok(energy(pool) < travelling/4);
  for (let i = 0; i < 30; i++) pool.update(.1);
  assert.equal(energy(pool), 0);
  const version = pool.map.version;
  pool.update(.1);
  assert.equal(pool.map.version, version);
});

test('a sweeping jet and repeated drops agree across catch-up and fractional frames', () => {
  function run(fps, pressure = 1) {
    const pool = createRipples();
    pool.update(1/60, -.25, -.14, .7*pressure);
    for (let i = 0; i < fps; i++) {
      if (i === fps/3 || i === 2*fps/3) pool.strike(-.4, .12, .42);
      const t = (i+1)/fps;
      pool.update(1/fps, -.25+.55*t, -.14+.19*t, (.7+.6*t)*pressure);
    }
    return pool;
  }
  const full = run(60);
  assert.ok(energy(full) > 2*energy(run(60, .25)));
  assert.ok(Math.abs(slope(full, .33, .05)[0]) > Math.abs(slope(full, -.22, -.14)[0]));
  for (const fps of [12, 30, 144]) assert.deepEqual(run(fps).map.image.data, full.map.image.data);
});

test('both side lobes accept independent hits; dry corners and invalid inputs do not splash', () => {
  const pool = createRipples();
  pool.strike(.84, -.43, 1);
  pool.strike(1.2, 0, 1);
  pool.strike(0, 0, Infinity);
  pool.update(.1, NaN, 0, 1);
  assert.equal(energy(pool), 0);
  pool.strike(-.73, .05, 1);
  pool.update(1/60);
  assert.ok(slope(pool, -.69, .05)[0] < 0);
  assert.deepEqual(slope(pool, .77, .05), [0, 0]);
  pool.strike(.73, .05, .5);
  pool.update(1/60);
  assert.ok(slope(pool, .77, .05)[0] < 0);
  assert.ok(slope(pool, -.69, .05)[0] < 0);
});

test('stalls are bounded and reset clears velocity, partial time and jet phase in place', () => {
  const pool = createRipples(), fresh = createRipples();
  const { map } = pool, { data } = map.image;
  pool.update(1e6, 0, .1, 1);
  fresh.update(.1, 0, .1, 1);
  assert.deepEqual(data, fresh.map.image.data);
  pool.strike(.2, 0, 1);
  pool.update(1/120);
  pool.reset();
  assert.equal(pool.map, map);
  assert.equal(map.image.data, data);
  for (const dt of [0, -1, NaN, Infinity, 1/120]) pool.update(dt, 0, .1, 1);
  assert.equal(energy(pool), 0);
  pool.update(5.5/60, 0, .1, 1);
  assert.deepEqual(data, fresh.map.image.data);
});
