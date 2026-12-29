import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceGrid, createGrid, gridAction } from '../game/grid.mjs';
import { createDrill, drillAction, drillControls, drillProfiles } from '../game/drill.mjs';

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

test('fixtures stay deterministic; a random drill draws one profile then the line echoes', () => {
  assert.deepEqual(createDrill(), fresh());
  const keys = new Set();
  for (const [i, profile] of drillProfiles.entries()) {
    const draws = [(i + .5) / drillProfiles.length, .1, .9];
    const g = createDrill(() => draws.shift(), 'random');
    const echoes = [.1, .9];
    assert.deepEqual(g, createDrill(() => echoes.shift(), profile.key));
    assert.ok(g.stage.includes(profile.name));
    assert.ok(g.hint.includes(`${g.temp}°C`) && g.hint.includes(`${g.charge}%`));
    keys.add(g.drill.profile);
  }
  assert.equal(keys.size, drillProfiles.length);
});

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

test('a fast bypass buys lower downtime with real reserve; extra switches lower the grade', () => {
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

test('at equal outage, returning to the bus earlier preserves more reserve and improves the grade', () => {
  const loaded = play(createDrill(undefined, 'heat'), ...cooled, 'wait', 'wait', 'wait', 'bypass', 'all');
  const early = play(saved(loaded), 'wait', 'release', 'wait4', 'wait4', 'sync');
  const late = play(loaded, 'wait4', 'release', 'wait4', 'sync');
  assert.equal(early.loss, late.loss);
  assert.ok(early.charge > late.charge && early.drill.score < late.drill.score);
  assert.deepEqual([early.drill.grade, late.drill.grade], ['A+', 'A']);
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

// Uniform-cost search through the public commands. No scripted paths or par
// values guide it. Raw loss is a lower bound on every future final score.
function search(start) {
  const queue = [[[start, []]]], seen = new Set(), best = {}, fastest = {};
  for (let loss = 0; loss < queue.length; loss++) {
    if (best.staged && best.bypass && loss > Math.max(best.staged.score, best.bypass.score)) break;
    assert.ok(loss <= 90, `Missing route for ${start.drill.name}`);
    for (const [g, path] of queue[loss] ?? []) {
      const key = [g.phase, g.trips, g.isolated, g.spin, g.ties, g.banks, g.bypass,
        g.route, g.surge, g.temp, g.charge, g.frequency, g.voltage].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const open = drillControls(g).filter(c => !c.disabled);
      assert.ok(open.length, `No exit from ${g.stage}`);
      // Once the bus can carry all three banks, delaying release can only
      // postpone charging. Otherwise this zero-loss wait loop is unbounded.
      const canReturn = g.banks === 3 && open.some(c => c.id === 'release');
      for (const { id } of open) {
        if (canReturn && id !== 'release') continue;
        const next = saved(g), steps = path.concat(id);
        const outcome = drillAction(next, id);
        assert.ok(outcome);
        if (outcome === 'locked') continue;
        if (outcome !== 'stable') {
          (queue[next.loss] ??= []).push([next, steps]);
          continue;
        }
        const { route, charge } = next;
        const score = next.loss + Math.max(0, start.drill.reserveTarget - Math.floor(charge));
        assert.equal(next.drill.score, score);
        fastest[route] = Math.min(fastest[route] ?? Infinity, next.loss);
        const prior = best[route];
        if (!prior || score < prior.score || (score === prior.score && next.trips < prior.end.trips)) {
          best[route] = { score, steps, end: next };
        }
      }
    }
  }
  return { best, fastest };
}

function checkExits(g, steps) {
  for (const id of steps) {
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

test('all profiles have two recoverable routes; both speed and reserve can decide the winner', () => {
  const winners = new Set(), quickest = new Set();
  let reserveDecides = false;
  for (const { key } of drillProfiles) {
    const g = createDrill(undefined, key);
    const { best, fastest } = search(g);
    for (const route of ['staged', 'bypass']) {
      assert.ok(best[route], `${key}: no ${route} plan`);
      assert.equal(best[route].end.trips, 0);
      checkExits(saved(g), best[route].steps);
    }
    const [winner, other] = Object.values(best).sort((a, b) => a.score - b.score);
    assert.equal(winner.score, g.drill.par, key);
    assert.equal(winner.end.drill.grade, 'A+');
    assert.notEqual(other.end.drill.grade, 'A+');
    winners.add(winner.end.route);
    if (fastest.staged !== fastest.bypass) {
      const first = fastest.staged < fastest.bypass ? 'staged' : 'bypass';
      quickest.add(first);
      if (first !== winner.end.route) reserveDecides = true;
    }
  }
  assert.equal(quickest.size, 2);
  assert.equal(winners.size, 2);
  assert.ok(reserveDecides);
});
