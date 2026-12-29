import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceGrid, createGrid, gridAction, gridControls } from '../game/grid.mjs';

const saved = grid => JSON.parse(JSON.stringify(grid));

function press(grid, id, outcome = 'ok') {
  const controls = gridControls(grid);
  assert.ok(controls.length <= 4 && controls.every(c => c.label.length <= 15 && c.detail));
  assert.ok(controls.some(c => c.id === id && !c.disabled), `${grid.stage}: ${id} unavailable`);
  const before = grid.event;
  assert.equal(gridAction(grid, id), outcome, id);
  assert.equal(grid.event, before + 1);
  assert.ok(grid.power >= 0 && grid.power <= 1);
}

function blocked(grid, id) {
  const before = saved(grid);
  assert.equal(gridAction(grid, id), undefined);
  assert.deepEqual(grid, before);
}

function play(grid, ...actions) {
  for (const id of actions) press(grid, id);
  return grid;
}

function running() {
  return play(createGrid(), 'A', 'C', 'start', 'wait');
}

test('the one-echo line must stay connected; only a valid start spends reserve', () => {
  const g = createGrid();
  const initial = g.charge;
  advanceGrid(g, 3600);
  assert.equal(g.power, 0);
  play(g, 'C', 'B', 'A');
  blocked(g, 'start');
  assert.equal(g.charge, initial);
  play(g, 'B', 'start');
  const remaining = g.charge;
  assert.ok(remaining < initial);
  blocked(g, 'start');
  blocked(g, 'pump');
  advanceGrid(g, 2);
  assert.ok(g.frequency > 0 && g.frequency < 60);
  assert.equal(g.charge, remaining);
  advanceGrid(g, 2);
  assert.equal(g.voltage, 480);
  assert.equal(g.frequency, 60);
  assert.equal(g.charge, remaining);
});

test('motor inrush sags voltage before frequency and leaves less spare energy for the cell', () => {
  const g = running(), idle = saved(g);
  press(g, 'pump');
  const dip = g.voltage;
  assert.ok(dip < idle.voltage);
  assert.equal(g.frequency, idle.frequency);
  advanceGrid(g, 1);
  advanceGrid(idle, 1);
  assert.ok(g.voltage > dip && g.frequency < idle.frequency);
  assert.ok(g.charge < idle.charge);
  const low = g.frequency;
  advanceGrid(g, 120);
  assert.ok(g.frequency > low && g.temp > 30);
  assert.equal(g.charge, 100);
  blocked(g, 'bank1');
  press(g, 'fan');
  blocked(g, 'bank1');
  advanceGrid(g, 5);
  assert.ok(g.temp < 30);
  press(g, 'bank1');
});

test('a trip rejects only the new switch, even after a long pause or save', () => {
  const g = play(running(), 'fan');
  press(g, 'pump', 'trip');
  assert.equal(g.phase, 'tripped');
  assert.deepEqual(g.ties, [false, true, false]);
  blocked(g, 'pump');
  advanceGrid(g, 3600);
  const restored = play(saved(g), 'reset', 'pump', 'wait');
  press(restored, 'all', 'trip');
  assert.deepEqual(restored.ties, [true, true, false]);
  play(restored, 'reset', 'bank1');
  assert.equal(restored.phase, 'running');
});

test('staged pickup must respect residual surge, not just the steady load', () => {
  const g = play(running(), 'pump', 'wait', 'fan');
  advanceGrid(g, 120);
  const cold = g.temp;
  press(g, 'bank1');
  const partial = g.power;
  press(g, 'bank2');
  assert.ok(g.power > partial);
  press(g, 'bank3', 'trip');
  assert.equal(g.banks, 2);
  play(g, 'reset', 'wait', 'wait', 'bank3');
  blocked(g, 'sync');
  advanceGrid(g, 8);
  assert.ok(g.temp > cold && g.temp < 30);
  press(g, 'sync', 'stable');
  assert.equal(g.power, 1);
});

test('a single long frame and a resumed 60 Hz run pay the same bypass energy', () => {
  const g = play(running(), 'pump');
  advanceGrid(g, 1.6);
  press(g, 'fan');
  advanceGrid(g, 7);
  assert.ok(g.temp < 27);
  blocked(g, 'bypass');
  press(g, 'wait');
  const initial = g.charge;
  play(g, 'bypass', 'release', 'bypass', 'all');
  assert.equal(g.charge, initial);
  blocked(g, 'release');
  advanceGrid(g, .3);
  assert.ok(g.charge < initial);
  const resumed = saved(g);
  const mid = resumed.charge;
  advanceGrid(g, 8);
  // At full load 14 kW remain for transients; integrate the unmet draw
  // independently and compare with energy delivered by the 90%-efficient cell.
  let delivered = 0;
  for (let i = 0; i < 480; i++) {
    const before = Math.max(0, resumed.surge - 14);
    advanceGrid(resumed, 1 / 60);
    delivered += (before + Math.max(0, resumed.surge - 14)) / 120;
  }
  for (const key of ['charge', 'voltage', 'frequency', 'temp', 'power']) {
    assert.ok(Math.abs(resumed[key] - g[key]) < 1e-9, key);
  }
  const paid = g.charge;
  advanceGrid(g, 3600);
  assert.ok(g.charge >= 0 && g.charge === paid);
  assert.ok(delivered > 0 && Math.abs((mid - paid) * .6 * .9 - delivered) < .001);
  press(g, 'release');
  press(g, 'sync', 'stable');
});

test('both paths can finish without live animation; bypass is quicker but costs reserve', () => {
  const cooled = play(running(), 'pump', 'wait', 'fan', 'wait');
  const staged = play(saved(cooled), 'bank1', 'wait', 'bank2', 'wait', 'wait', 'bank3', 'wait', 'wait');
  const fast = play(cooled, 'wait', 'bypass', 'all', 'wait', 'release', 'wait', 'wait');
  for (const g of [staged, fast]) {
    press(g, 'sync', 'stable');
    assert.deepEqual(g.ties, [true, true, true]);
    assert.equal(g.phase, 'stable');
    assert.deepEqual(gridControls(g), []);
    const end = saved(g);
    advanceGrid(g, 3600);
    assert.deepEqual(g, end);
  }
  assert.ok(staged.charge > fast.charge);
  assert.ok(staged.event > fast.event);
  assert.ok(fast.loss < staged.loss);
});

test('the displayed single echo is the working feed, independent of its socket',()=>{
  const positions=new Set();
  for(const first of [.1,.49,.9])for(const second of [.1,.9]){
    const random=[first,second];
    const grid=createGrid(()=>random.shift());
    const choices=gridControls(grid).slice(0,3);
    const live=choices.find(c=>c.detail==='One echo');
    positions.add(live.id);
    for(const c of choices)if(c!==live)press(grid,c.id);
    press(grid,'start');
    const loss=grid.loss;
    press(grid,'wait');
    advanceGrid(grid,10);
    assert.equal(grid.loss,loss);
  }
  assert.equal(positions.size,3);
});

test('rejection preserves live circuits twice, then locks out cleanly on the third overload',()=>{
  const grid=play(running(),'pump');
  for(let n=1;n<3;n++){
    const previous=grid.loss;
    press(grid,'fan','trip');
    assert.ok(grid.loss>previous);
    assert.equal(grid.trips,n);
    assert.ok(grid.ties[0]);
    press(grid,'reset');
  }
  press(grid,'fan','locked');
  const frozen=saved(grid);
  advanceGrid(grid,300);
  blocked(grid,'reset');
  assert.deepEqual(grid,frozen);
  assert.equal(grid.power,0);
  assert.ok(!grid.ties.some(Boolean));
});
