import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Group } from 'three';
import { createIncidents } from '../game/incidents.mjs';
import { createAisle, leaveWork } from '../game/long-aisle.mjs';
import { flightRecorder } from '../game/playback.mjs';
import { createRipples } from '../game/ripples.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { pickup } from '../game/spill.mjs';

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

test('a dragging sole pushes water in its direction at the same speed across frame rates', () => {
  function drag(fps) {
    const pool = createRipples();
    for (let i=1; i<=fps; i++) {
      const t=i/fps;
      pool.update(1/fps,0,0,0,[{x:-.55+.77*t, z:.13-.18*t, dx:.77/fps, dz:-.18/fps}]);
    }
    return pool;
  }
  const wake = drag(60);
  assert.ok(slope(wake,.29,-.05)[0] > 0 && slope(wake,.18,-.05)[0] < 0);
  assert.notDeepEqual(slope(wake,-.06,-.05),[0,0]);
  for (const fps of [12,30,144]) assert.deepEqual(drag(fps).map.image.data,wake.map.image.data);
});

function leak() {
  const hall = new Group(), damage = new Group(), crew = new Group(), boot = new Group();
  hall.rotation.y = 1;
  hall.position.set(3,1,4);
  crew.name = 'Technician';
  boot.name = 'Boot';
  boot.position.set(.285,.07,.715);
  crew.add(boot);
  hall.add(crew,damage);
  const state = createShift(), calls = createIncidents(damage);
  let sampler;
  function draw(t,dt,source=state) {
    calls.update(source,incident(source),t,dt);
    if (!sampler) damage.traverse(o => { sampler ??= o.material?.uniforms?.ripples; });
    return {map:sampler.value};
  }
  return {state,boot,draw,splash:calls.splashAt};
}

test('closing the collar drains the skirt into the grate but leaves a wet contact under the coupling',()=>{
  const {state,draw,splash}=leak();
  Object.assign(state,{phase:'work',step:1,progress:.2});
  draw(0,0);
  assert.ok(splash(.285,1.032));
  state.progress=.99;
  draw(.1,.1);
  assert.equal(splash(.285,1.032),false);
  assert.ok(splash(.285,.715));
  state.phase='clear';
  draw(.2,.1);
  assert.equal(splash(.285,1.032),false);
});

test('the B07 wet floor, footprints and splashes follow the shared seal through a handoff', async t => {
  // Supply the baked floor light as Vite's inline asset import does.
  const hook = registerHooks({ load(url, context, next) {
    if (!url.endsWith('/floor-light.bin?url&inline')) return next(url, context);
    const bytes = readFileSync(new URL(url), 'base64');
    return { format:'module', shortCircuit:true, source:`export default "data:;base64,${bytes}"` };
  } });
  t.after(() => hook.deregister());
  const { raisedFloor } = await import('../game/surfaces.mjs');
  const scene = new Group(), floor = raisedFloor(scene, {extensions:new Set()}, null, true);
  const shader = { uniforms:{}, vertexShader:'', fragmentShader:'' };
  scene.children[0].material.onBeforeCompile(shader);
  const state = createAisle(), { draw, splash } = leak();
  const ticket = state.aisle.tickets.coolant;
  function wet(time) {
    const job = incident(state);
    floor.update(state, job, time, false);
    draw(time, .1, state);
    const {x, y, z:radius} = shader.uniforms.wetSpot.value;
    assert.ok(Math.abs(pickup(state, job, x, y+radius) - .5) < 1e-8);
    // At 31 cm the two rejected fits keep liquid here until the partner seats the seal further.
    return splash(x, y+.31);
  }
  ticket.progress = .95;
  assert.ok(wet(0), 'turning the valve does not seat the seal');
  Object.assign(ticket, {owner:'player', step:1, progress:.8, errors:2});
  Object.assign(state, {active:'coolant', phase:'work', step:1, progress:.692});
  assert.ok(wet(.1));
  leaveWork(state);
  assert.ok(wet(.2));
  Object.assign(ticket, {owner:'partner', progress:.95});
  assert.equal(wet(.3), false);
});

test('heel and toe of the animated boot strike separately, settle under load and drag the film', () => {
  const {state,boot,draw,splash} = leak();
  state.phase = 'clear'; // Residual coolant, with the jet and drip shut off.
  assert.equal(energy(draw(0,0)),0);
  boot.rotation.x = -.3;
  boot.position.y = .063*Math.sin(.3);
  const heel = draw(1/60,1/60);
  assert.ok(slope(heel,.05,-.06)[0] < 0);
  assert.deepEqual(slope(heel,.05,.19),[0,0]);
  boot.rotation.x = boot.position.y = 0;
  assert.ok(slope(draw(2/60,1/60),.05,.19)[0] < 0);
  for (let i=1; i<=36; i++) draw(2/60+i/10,.1);
  assert.equal(energy(heel),0);
  boot.position.x += .02;
  assert.ok(slope(draw(3.65,1/60),.01,-.06)[0] < 0);
  state.reduced = true;
  assert.equal(energy(draw(3.67,1/60)),0);
  assert.equal(splash(.285,.715),false);
});

test('paused and repeated seeks show the recorded field and do not disturb the live solver', () => {
  const play = leak(), control = leak(), recorder = flightRecorder();
  const fields = [];
  for (let i=0; i<=3; i++) {
    for (const side of [play,control]) {
      if (i===1) side.splash(-.11,.73,1.45,true);
      if (i===2) side.boot.position.y = 0;
      if (i===3) side.boot.position.x += .07;
      const {map} = side.draw(i/10,.1);
      if (side===control) fields.push(map.image.data.slice());
    }
    recorder.remember(play.state,i/10);
  }
  const {map:live} = play.draw(.3,0);
  assert.notDeepEqual(fields[3],fields[2]);
  recorder.open(false);
  play.boot.position.y = .07;
  for (const i of [3,0,2,1,3,0]) {
    if (i/10!==recorder.cursor) recorder.seek(i/10);
    const shot = recorder.sample();
    const {map} = play.draw(shot.time,i===2 ? .1 : 0,shot.state);
    assert.deepEqual(map.image.data,fields[i]);
    assert.deepEqual(live.image.data,fields[3]);
    assert.equal(play.splash(.285,.715),false);
  }
  play.boot.position.y = 0;
  for (const t of [.31,.32,.4,.5,.6]) {
    const {map} = play.draw(t,.1);
    assert.equal(map,live);
    assert.deepEqual(map.image.data,control.draw(t,.1).map.image.data);
  }
});
