import { advanceGrid, createGrid, gridAction, gridControls } from './grid.mjs';

// Nameplates only. The grid still owns every interlock, trip and transient.
const ratings = { pump: '16 + 56 kW', fan: '12 + 44 kW', all: '54 + 39 kW' };

function seconds(g, id) {
  if (id === 'wait') return g.spin || 2;
  if (id === 'wait4' || id === 'reset') return 4;
  return id.startsWith('bank') ? 3 : 1;
}

function wait(g, id) {
  const time = seconds(g, id);
  return { id, label: `Wait ${time} s`, detail: `${time * (3 - g.banks)} bank-seconds`, disabled: false };
}

export function drillControls(g) {
  if (!g.drill) return [];
  const controls = gridControls(g);
  return controls.flatMap(c => {
    const { id } = c;
    if (id === 'wait') {
      const waits = [wait(g, id)];
      if (!g.spin && controls.length < 4) waits.push(wait(g, 'wait4'));
      return waits;
    }
    if (id.startsWith('bank')) {
      c.label = `Bank ${id.at(-1)} (${seconds(g, id)} s)`;
      c.detail = '18 + 13 kW';
    } else if (id === 'reset') {
      c.label = `Reset (${seconds(g, id)} s)`;
    } else if (ratings[id] && (!c.disabled || id === 'all')) {
      c.detail = ratings[id];
    }
    return c;
  });
}

function readout(g) {
  if (g.phase === 'stable') {
    const grade = g.loss <= 54 ? 'A+' : g.loss <= 64 ? 'A' : g.loss <= 76 ? 'B' : 'C';
    g.drill.grade = grade;
    g.stage = `Hall restored · Grade ${grade}`;
    const route = g.route === 'bypass' ? 'Bypass' : 'Staged';
    g.hint = `${route} · ${g.loss} dark-bank seconds · ${Math.round(g.charge)}% reserve`;
  } else if (g.phase === 'locked') {
    g.hint = `Third trip at ${g.trip} kW. Restart with a new set of echoes.`;
  } else if (g.phase === 'tripped') {
    g.hint = `${g.trip} kW on a 100 kW bus. Last switch rejected. Trip ${g.trips} of 3.`;
  } else if (g.spin === null) {
    if (gridControls(g).some(c => c.id === 'start' && !c.disabled)) {
      g.stage = 'Feed isolated';
      g.hint = 'The starter draws on reserve. Spare power recharges the cell.';
    } else {
      g.hint = 'One pulse sent. A good line returns the same count. Isolate both faults.';
    }
  } else if (g.spin > 0) {
    g.hint = 'Switches take 1 s unless marked. Each second costs one per dark bank.';
  } else {
    const run = Math.round(g.demand - g.surge);
    const draw = `Run + inrush: ${run} + ${Math.ceil(g.demand) - run} of ${g.bypass ? 130 : 100} kW.`;
    let note;
    if (!g.ties[0] || !g.ties[1]) note = 'Cooling needs both motors.';
    else if (g.bypass) note = g.banks ? 'Main bus limit: 100 kW.' : 'The cell covers excess draw.';
    else if (g.banks === 3) note = 'Sync: 480 V and 60.0 Hz.';
    else if (!g.banks) note = 'Banks: 30°C. Bypass: 130 kW.';
    else note = `Inlet: ${g.temp.toFixed(2)}°C. Limit: ${30 - 2 * g.banks}°C.`;
    g.hint = `${draw} ${note}`;
  }
}

export function createDrill(random = Math.random) {
  const g = createGrid(random);
  g.drill = { seconds: 0, grade: null };
  readout(g);
  return g;
}

export function drillAction(g, id) {
  if (!drillControls(g).some(c => c.id === id && !c.disabled)) return;
  const time = seconds(g, id);
  // Banks count as dark until the operation completes. Replace the real-time
  // game's per-switch score, including its flat trip penalty, with elapsed loss.
  const loss = g.loss + time * (3 - g.banks);
  let result = 'ok';
  if (id === 'wait' || id === 'wait4') g.event++;
  else result = gridAction(g, id);
  advanceGrid(g, time);
  g.drill.seconds += time;
  g.loss = loss;
  readout(g);
  return result;
}
