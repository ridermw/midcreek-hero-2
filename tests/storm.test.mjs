import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceStorm, createStorm, previewStorm, stormAction, stormControls, wheelTurns } from '../game/storm.mjs';

const hot = () => createStorm(() => .99);
const orders = ['coast', 'cool', 'shed'];
const routes = orders.flatMap(a => orders.flatMap(b => orders.map(c => [a, b, c])));

test('the wheel runs at decision time and follows stored energy through discharge and recharge', () => {
  const s = hot();
  stormAction(s, 'start');
  stormAction(s, 'skip');
  const before = structuredClone(s);
  assert.equal(wheelTurns(100, 100, .5), .5);
  assert.deepEqual(s, before);
  stormAction(s, 'cool');
  let revolutions = 0;
  for (let i = 0; i < 90; i++) {
    const from = s.flywheel;
    advanceStorm(s, 1 / 60);
    revolutions += wheelTurns(from, s.flywheel, 1 / 60);
  }
  assert.ok(Math.abs(revolutions - 1) < 1e-9);
  assert.equal(wheelTurns(0, 0, 4), 0);
  assert.equal(wheelTurns(0, 100, 4), 8 / 3);
});

function forecast(mask, a, b) {
  const draws = Array.from({ length: 6 }, (_, i) => mask & (1 << i) ? .75 : .25);
  draws.push((a + .5) / 3, (b + .5) / 2);
  return createStorm(() => draws.shift());
}

function run(s, route, step) {
  stormAction(s, 'start');
  for (let i = 0; i <= route.length; i++) {
    if (step) while (s.remaining) advanceStorm(s, step);
    else stormAction(s, 'skip');
    if (s.phase !== 'decision') return s;
    stormAction(s, route[i]);
  }
  assert.fail('Missing result');
}

test('briefing and orders hold indefinitely, even when a long frame spans a warning', () => {
  const s = hot();
  const before = structuredClone(s);
  stormAction(s, 'coast');
  advanceStorm(s, 100);
  assert.deepEqual(s, before);
  stormAction(s, 'start');
  for (let stage = 1; stage <= 3; stage++) {
    assert.equal(s.phase, 'warning');
    assert.equal(s.stage, stage);
    assert.ok(s.event.includes(String(s.forecast[stage - 1].seconds)));
    const start = structuredClone(s);
    for (const dt of [NaN, Infinity, 0, -1]) advanceStorm(s, dt);
    stormAction(s, 'shed');
    assert.deepEqual(s, start);
    advanceStorm(s, 1.5);
    assert.ok(s.flash > 0 && s.rain > start.rain && s.power < 1);
    advanceStorm(s, 1000);
    assert.equal(s.phase, 'decision');
    assert.equal(s.time, start.time + start.remaining);
    const paused = structuredClone(s);
    advanceStorm(s, 1e6);
    stormAction(s, 'skip');
    assert.deepEqual(s, paused);
    const controls = stormControls(s);
    assert.ok(controls.length <= 4 && controls.every(c => c.label && c.detail && !c.disabled));
    stormAction(s, orders[stage - 1]);
    advanceStorm(s, s.remaining);
    assert.equal(s.phase, 'recovery');
    const locked = structuredClone(s);
    stormAction(s, 'coast');
    assert.deepEqual(s, locked);
    advanceStorm(s, s.remaining);
  }
  assert.equal(s.phase, 'won');
});

test('flywheel bridges the cut, then load, cooling and reserve carry to the next front', () => {
  const s = hot();
  stormAction(s, 'start');
  stormAction(s, 'skip');
  const [coast, cool, shed] = stormControls(s).map(({ id, detail }) => {
    const g = structuredClone(s);
    stormAction(g, id);
    assert.equal(g.power, 0);
    advanceStorm(g, 1);
    assert.ok(g.flywheel > 0 && g.flywheel < 100);
    assert.equal(g.charge, s.charge);
    assert.equal(g.live.filter(Boolean).length, id === 'shed' ? 2 : 3);
    advanceStorm(g, 3);
    assert.equal(g.flywheel, 0);
    assert.ok(g.charge < s.charge);
    advanceStorm(g, g.remaining);
    assert.equal(g.power, 1);
    assert.deepEqual(g.live, [1, 1, 1]);
    assert.ok(detail.includes(g.charge + '%') && detail.includes(g.temp.toFixed(1)));
    return g;
  });
  assert.ok(coast.temp > shed.temp && shed.temp > cool.temp);
  assert.ok(shed.charge > coast.charge && coast.charge > cool.charge);
  assert.ok(shed.service < cool.service && cool.service === coast.service);
  const peak = coast.temp, low = coast.charge;
  for (const g of [coast, cool, shed]) stormAction(g, 'skip');
  assert.ok(coast.temp < peak && coast.temp > cool.temp);
  assert.ok(coast.charge > low && coast.charge > cool.charge);
  assert.equal(coast.flywheel, 100);
});

test('thermal, reserve and service losses are distinct; retry restores the same watch', () => {
  for (const [id, cause] of [['coast', 'Heat trip'], ['cool', 'Battery empty'], ['shed', 'Service missed']]) {
    const s = run(hot(), [id, id, id]);
    assert.equal(s.phase, 'lost');
    assert.equal(s.event, cause);
    assert.equal(s.grade, 'F');
    if (id === 'coast') assert.equal(s.temp, 40);
    if (id === 'cool') assert.equal(s.charge, 0);
    if (id === 'shed') assert.ok(s.service < 80);
    else assert.deepEqual(s.live, [0, 0, 0]);
    const terminal = structuredClone(s);
    advanceStorm(s, 100);
    assert.deepEqual(s, terminal);
    stormAction(s, 'retry');
    assert.deepEqual(s, hot());
    assert.equal(run(s, orders).phase, 'won');
  }
});

test('small frames, long frames and fast-forward agree through every trip and finish', () => {
  for (const route of routes) {
    const skipped = run(hot(), route);
    for (const dt of [1 / 144, .37, 60]) assert.deepEqual(run(hot(), route, dt), skipped);
  }
});

test('plan readings match each live cut before recharging, including trips and the final grade', () => {
  for (const route of routes) {
    const s = hot(), before = structuredClone(s);
    const cuts = previewStorm(s, route);
    assert.deepEqual(s, before);
    stormAction(s, 'start');
    for (let i = 0; i < route.length; i++) {
      stormAction(s, 'skip');
      assert.deepEqual(previewStorm(s, Object.freeze(route.slice(i))), cuts.slice(i));
      stormAction(s, route[i]);
      advanceStorm(s, s.remaining);
      const { stage, phase, service, charge, temp } = s;
      if (phase === 'recovery' && stage < 3) {
        assert.deepEqual(cuts[i], { stage, phase, service, charge, temp });
        continue;
      }
      if (phase === 'recovery') stormAction(s, 'skip');
      assert.deepEqual(cuts[i], { stage, phase: s.phase, service, charge, temp, score: s.score, grade: s.grade });
      assert.equal(cuts.length, i + 1);
      assert.deepEqual(previewStorm(s, orders), []);
      break;
    }
  }
});

test('preview never supplies an order, skips a gap or replaces a committed cut', () => {
  const s = hot(), cuts = previewStorm(s, orders);
  assert.deepEqual(previewStorm(s, []), []);
  assert.deepEqual(previewStorm(s, ['coast']), cuts.slice(0, 1));
  assert.deepEqual(previewStorm(s, ['coast', 'skip', 'shed']), cuts.slice(0, 1));
  stormAction(s, 'start');
  advanceStorm(s, 2);
  assert.deepEqual(previewStorm(s, orders), cuts);
  stormAction(s, 'skip');
  stormAction(s, 'coast');
  advanceStorm(s, 1.5);
  const live = structuredClone(s);
  assert.deepEqual(previewStorm(s, orders.slice(1)), cuts.slice(1));
  assert.deepEqual(s, live);
});

test('holding either service or reserve equal rewards preserving more of the other', () => {
  const saved = run(forecast(0, 2, 1), ['coast', 'coast', 'shed']);
  const spent = run(forecast(0, 2, 1), ['coast', 'cool', 'shed']);
  assert.equal(saved.service, spent.service);
  assert.ok(saved.charge > spent.charge && saved.score > spent.score);
  assert.notEqual(saved.grade, spent.grade);

  const oneCut = run(forecast(63, 0, 0), ['cool', 'shed', 'coast']);
  const twoCuts = run(forecast(63, 0, 0), ['shed', 'cool', 'shed']);
  assert.equal(oneCut.charge, twoCuts.charge);
  assert.ok(oneCut.service > twoCuts.service && oneCut.score > twoCuts.score);
  assert.notEqual(oneCut.grade, twoCuts.grade);
  for (const s of [saved, spent, oneCut, twoCuts]) assert.equal(s.phase, 'won');
});

test('every generated storm has an attainable par and multiple solutions, but no universal dispatch', t => {
  // Exhaust the duration and heat draws and both shuffle draws.
  const forecasts = new Set(), leaders = new Set(), grades = new Map();
  const common = new Set(routes);
  let fewest = Infinity, most = 0, lowestBest = 100, highestBest = 0;
  for (let mask = 0; mask < 64; mask++) for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
    const start = forecast(mask, a, b);
    const key = JSON.stringify(start.forecast);
    assert.ok(!forecasts.has(key));
    forecasts.add(key);
    const wins = [];
    for (const route of routes) {
      const s = run(structuredClone(start), route);
      assert.equal(s.par, start.par);
      if (s.phase === 'lost') {
        assert.equal(s.grade, 'F');
        common.delete(route);
        continue;
      }
      assert.equal(s.phase, 'won');
      assert.ok(s.time >= 40 && s.time <= 60 && s.service >= 80);
      assert.ok(s.charge > 0 && s.charge <= 100 && s.temp < 40);
      const idle = s.forecast.reduce((n, f, i) => n + (route[i] === 'shed' ? f.seconds : 0), 0);
      assert.equal(s.loss, idle);
      wins.push({ route, score: s.score, grade: s.grade });
    }
    assert.ok(wins.length >= 2, key);
    const best = Math.max(...wins.map(w => w.score));
    assert.equal(start.par, best, key);
    for (const { route, score, grade } of wins) {
      const deficit = best - score;
      if (!deficit) leaders.add(route[0]);
      assert.equal(grade === 'A+', deficit === 0);
      if (grades.has(deficit)) assert.equal(grade, grades.get(deficit));
      grades.set(deficit, grade);
    }
    fewest = Math.min(fewest, wins.length);
    most = Math.max(most, wins.length);
    lowestBest = Math.min(lowestBest, best);
    highestBest = Math.max(highestBest, best);
  }
  const scale = [...grades].sort(([a], [b]) => a - b).map(([, grade]) => grade);
  assert.deepEqual(scale.filter((grade, i) => grade !== scale[i - 1]), ['A+', 'A', 'B', 'C']);
  assert.deepEqual([lowestBest, highestBest], [71, 83]);
  t.diagnostic(`${forecasts.size} forecasts · ${fewest}–${most} winning routes · par ${lowestBest}–${highestBest}`);
  assert.equal(common.size, 0);
  assert.deepEqual(leaders, new Set(orders));
});
