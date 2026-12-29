import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { flightRecorder } from '../game/playback.mjs';
import { createShift, incident } from '../game/shift.mjs';
import { createUmbilicals } from '../game/umbilicals.mjs';

function fixture() {
  const row = new Group(), scene = new Group();
  scene.add(row);
  const wires = createUmbilicals(row), state = createShift(), job = incident(state);
  const draw = (t, dt) => wires.update(state, job, t, dt);
  draw(0, 0);
  const rack = row.children.find(mesh => mesh.position.x === .4);
  return { scene, row, rack, wires, state, draw };
}

test('picking follows the free strand, not the rack, empty loop or foreground equipment', () => {
  const { scene, row, wires, state, draw } = fixture();
  const camera = new PerspectiveCamera(42, 1.6, .055, 60);
  camera.position.set(.4, 1.19, 2.45);
  camera.lookAt(.4, 1.19, 0);
  camera.updateMatrixWorld();
  const pick = (u, v, depth) => {
    const { x, y } = new Vector3(u, v, depth).project(camera);
    return wires.pick(camera, x, y);
  };
  const left = () => pick(.304, 1.273, .164);
  assert.equal(pick(.4, .63, .19), null);
  assert.equal(pick(.4, 1.229, .19), null);
  assert.equal(pick(.431, 1.028, .19), 0);
  const screen = new Mesh(new BoxGeometry(.5, .6, .05));
  screen.position.set(.4, 1.22, .78);
  scene.add(screen);
  assert.equal(left(), null);
  screen.visible = false;
  assert.equal(left(), 0);
  wires.tug(0, 1, 0);
  draw(.1, .1);
  assert.equal(left(), null);
  assert.equal(pick(.36, 1.274, .194), 0);
  row.visible = false;
  assert.equal(pick(.36, 1.274, .194), null);
  row.visible = true;
  state.reduced = true;
  draw(.1, 0);
  assert.equal(left(), null);
});

test('a tap swings the loop visibly, then sleeps at the original pose without rebuilding the loom', () => {
  const { rack, wires, state, draw } = fixture();
  const position = rack.geometry.attributes.position, rest = position.array.slice();
  wires.tug(0);
  draw(.1, .1);
  const { start, count } = position.updateRanges[0];
  assert.ok(count < position.array.length / 10);
  assert.deepEqual(position.array.slice(0, start), rest.slice(0, start));
  assert.ok(position.array.some((v, i) => i%3 === 0 && Math.abs(v-rest[i]) > .025));
  for (let i = 2; i <= 30; ++i) draw(i/10, .1);
  assert.equal(state.loomPose, undefined);
  assert.equal(rack.geometry.attributes.position, position);
  assert.deepEqual(position.array, rest);
});

test('seeking and changing fixtures reproduces the recorded bend without steering the live solver', () => {
  const { rack, wires, state, draw } = fixture(), control = fixture();
  const recorder = flightRecorder();
  const positions = () => rack.geometry.attributes.position.array.slice();
  recorder.remember(state, 0);
  wires.tug(0, -1, .3);
  control.wires.tug(0, -1, .3);
  draw(.1, .1);
  control.draw(.1, .1);
  recorder.remember(state, .1);
  const bent = positions();
  draw(.2, .1);
  control.draw(.2, .1);
  const live = positions();
  recorder.remember(state, .2);
  recorder.open(false);
  recorder.seek(.1);
  const shot = recorder.sample();
  assert.ok(Object.isFrozen(shot.state.loomPose) && Object.isFrozen(shot.state.loomPose[0]));
  wires.update(shot.state, shot.job, shot.time, .1);
  assert.deepEqual(positions(), bent);
  wires.update({ ...shot.state, loomPose: undefined }, { ...shot.job, type:'thermal' }, 0, 0);
  wires.tug(0, 1);
  wires.update(shot.state, shot.job, shot.time, 0);
  assert.deepEqual(positions(), bent);
  draw(.2, 0);
  assert.deepEqual(positions(), live);
  draw(.25, .05);
  control.draw(.25, .05);
  assert.deepEqual(state.loomPose, control.state.loomPose);
});
