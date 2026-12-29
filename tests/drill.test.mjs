import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceGrid, createGrid, gridAction } from '../game/grid.mjs';
import { createDrill, drillAction, drillControls } from '../game/drill.mjs';

const fresh = () => createDrill(() => .99);
const saved = g => JSON.parse(JSON.stringify(g));
const cooled = ['A', 'C', 'start', 'wait', 'pump', 'wait', 'fan', 'wait', 'wait'];
const staged = [...cooled, 'bank1', 'bank2', 'wait4', 'bank3', 'wait4', 'sync'];
const bypass = [...cooled, 'wait', 'bypass', 'all', 'wait', 'release', 'wait4', 'wait', 'sync'];

function play(g, ...ids) {
  for (const id of ids) {
    assert.equal(drillAction(g, id), id === 'sync' ? 'stable' : 'ok', `${g.stage}: ${id}`);
  }
  return g;
}

function blocked(g, id) {
  const before = saved(g);
  assert.equal(drillAction(g, id), undefined);
  assert.deepEqual(g, before);
}

test('all six pulse layouts can be solved by text alone; disabled commands cost nothing', () => {
  const layouts = new Set();
  for (const first of [.1, .5, .9]) for (const second of [.1, .9]) {
    const random = [first, second];
    const g = createDrill(() => random.shift());
    const lines = drillControls(g).slice(0, 3);
    layouts.add(lines.map(c => c.detail).join());
    const good = lines.find(c => c.detail === 'One echo');
    play(g, ...lines.map(c => c.id));
    blocked(g, 'start');
    play(g, good.id, 'start');
    blocked(g, 'pump');
    blocked(g, 'wait4');
    play(g, 'wait');
    assert.equal(g.frequency, 60);
  }
  assert.equal(layouts.size, 6);
  blocked(createGrid(), 'A');
});

function physical({ drill, stage, hint, loss, event, ...state }) {
  return state;
}

test('only commands advance the island; saves and repeated reads preserve both routes exactly', () => {
  for (const path of [staged, bypass]) {
    const g = fresh(), reference = createGrid();
    let replay = saved(g);
    for (const id of path) {
      const { banks, loss, event, drill: { seconds } } = g;
      const controls = drillControls(g);
      assert.deepEqual(drillControls(g), controls);
      assert.deepEqual(g, replay);
      assert.ok(controls.length <= 4 && controls.every(c => c.label.length <= 15 && c.detail));
      assert.ok(controls.some(c => !c.disabled && c.id === id));
      play(g, id);
      replay = saved(play(replay, id));
      assert.deepEqual(g, replay);
      const elapsed = g.drill.seconds - seconds;
      assert.ok(elapsed > 0);
      assert.equal(g.event, event + 1);
      assert.equal(g.loss, loss + (3 - banks) * elapsed);
      if (!id.startsWith('wait')) gridAction(reference, id);
      advanceGrid(reference, elapsed);
      assert.deepEqual(physical(g), physical(reference));
    }
    assert.deepEqual(drillControls(g), []);
    blocked(g, 'sync');
  }
});

test('a fast bypass buys lower downtime with real reserve; loss determines the grade', () => {
  const slow = play(fresh(), ...staged), fast = play(fresh(), ...bypass);
  assert.equal(slow.route, 'staged');
  assert.equal(fast.route, 'bypass');
  assert.ok(fast.charge < slow.charge && fast.charge >= 0);
  assert.deepEqual([fast.loss, slow.loss], [54, 64]);
  assert.deepEqual([fast.drill.grade, slow.drill.grade], ['A+', 'A']);
  const extra = play(fresh(), 'A', 'A', ...bypass);
  assert.equal(extra.loss, fast.loss + 6);
  assert.equal(extra.drill.grade, 'A');
});

test('a cool bank can still trip on residual inrush; the first two banks stay live', () => {
  const g = play(fresh(), ...cooled, 'bank1', 'bank2', 'wait');
  assert.match(g.hint, /inrush/i);
  assert.equal(drillControls(g).find(c => c.id === 'bank3').detail, '18 + 13 kW');
  assert.equal(drillAction(g, 'bank3'), 'trip');
  assert.equal(g.banks, 2);
  blocked(g, 'bank3');
  play(g, 'reset', 'bank3', 'wait4', 'sync');
  assert.equal(g.drill.grade, 'B');
});

test('two rejected transfers can recover or cancel the bypass; the third locks out', () => {
  const g = play(fresh(), ...cooled);
  for (let n = 1; n <= 2; n++) {
    assert.equal(drillAction(g, 'all'), 'trip');
    assert.equal(g.trips, n);
    assert.deepEqual(g.ties, [true, true, false]);
    play(g, 'reset');
  }
  const retry = play(saved(g), 'bypass', 'release', ...bypass.slice(cooled.length));
  assert.equal(retry.drill.grade, 'C');
  assert.equal(drillAction(g, 'all'), 'locked');
  assert.equal(g.power, 0);
  assert.deepEqual(drillControls(g), []);
  blocked(g, 'reset');
});

test('every alternative offered along either route still permits a safe finish', () => {
  for (const path of [staged, bypass]) {
    const g = fresh();
    for (const id of path) {
      for (const choice of drillControls(g)) {
        if (choice.disabled) {
          blocked(g, choice.id);
          continue;
        }
        const branch = saved(g);
        drillAction(branch, choice.id);
        for (let step = 0; branch.phase !== 'stable'; step++) {
          assert.ok(step < 40, `Stuck at ${branch.stage} after ${choice.id}`);
          const open = drillControls(branch).filter(c => !c.disabled);
          const next = open.find(c => ['start', 'reset', 'release', 'sync'].includes(c.id))
            ?? open.find(c => 'ABC'.includes(c.id) && branch.isolated['ABC'.indexOf(c.id)] === (c.detail === 'One echo'))
            ?? open.find(c => branch.surge < 1 && ['pump', 'fan', 'bank1', 'bank2', 'bank3'].includes(c.id))
            ?? open.find(c => c.id === 'wait');
          assert.ok(next, `No exit from ${branch.stage}`);
          play(branch, next.id);
        }
      }
      play(g, id);
    }
  }
});
