import { advanceGrid, bypassReserve, createGrid, gridAction, gridControls } from './grid.mjs';

// Par is the lowest attainable loss plus reserve shortfall, not a route bonus.
export const drillProfiles = [
  { key: 'peak', name: 'Peak hour', temp: 38, charge: 42, reserveTarget: 6, par: 58 },
  { key: 'cold', name: 'Cold aisle', temp: 25, charge: 58, reserveTarget: 25, par: 52 },
  { key: 'heat', name: 'Heat wave', temp: 49, charge: 62, reserveTarget: 28, par: 66 },
  { key: 'low', name: 'Low cell', temp: 35, charge: 36, reserveTarget: 8, par: 58 },
];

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
  const controls = gridControls(g, 'nameplate');
  return controls.flatMap(c => {
    const { id } = c;
    if (id === 'wait') {
      const waits = [wait(g, id)];
      if (!g.spin && controls.length < 4) waits.push(wait(g, 'wait4'));
      return waits;
    }
    if (id.startsWith('bank')) {
      c.label = `Bank ${id.at(-1)} (${seconds(g, id)} s)`;
    } else if (id === 'reset') {
      c.label = `Reset (${seconds(g, id)} s)`;
    }
    return c;
  });
}

function readout(g) {
  const d = g.drill;
  if (g.phase === 'stable') {
    const reserve = Math.floor(g.charge);
    const shortfall = Math.max(0, d.reserveTarget - reserve);
    d.score = g.loss + shortfall;
    const over = d.score - d.par;
    d.grade = over <= 0 ? 'A+' : over <= 8 ? 'A' : over <= 18 ? 'B' : 'C';
    g.stage = `Hall restored · Grade ${d.grade}`;
    const route = g.route === 'bypass' ? 'Bypass' : 'Staged';
    g.hint = `${route} · ${reserve}% cell. Score ${d.score} = ${g.loss} loss + ${shortfall} shortfall.`;
  } else if (g.phase === 'locked') {
    g.hint = `Third trip at ${g.trip} kW. Restart with a new set of echoes.`;
  } else if (g.phase === 'tripped') {
    g.hint = `${g.trip} kW on a ${g.bypass ? 130 : 100} kW bus. Last switch rejected. Trip ${g.trips} of 3.`;
  } else if (g.spin === null) {
    const ready = gridControls(g).some(c => c.id === 'start' && !c.disabled);
    g.stage = `${d.name} · ${ready ? 'Feed clear' : 'Trace lines'}`;
    g.hint = ready ? 'The starter uses 12%. Spare power recharges the cell.' :
      `${g.temp}°C inlet · ${g.charge}% cell. One pulse sent. Isolate both mismatched returns.`;
  } else if (g.spin > 0) {
    g.hint = 'Switches take 1 s unless marked. Each second costs one per dark bank.';
  } else {
    const run = Math.round(g.demand - g.surge);
    const draw = `Run + inrush: ${run} + ${Math.ceil(g.demand) - run} of ${g.bypass ? 130 : 100} kW.`;
    let note;
    if (!g.ties[0] || !g.ties[1]) note = 'Cooling needs both motors.';
    else if (g.bypass) note = g.banks ? 'Main bus limit: 100 kW.' : `Cell draw: up to ${bypassReserve(g)}%.`;
    else if (g.banks === 3) note = 'Sync: 480 V and 60.0 Hz.';
    else if (!g.banks) note = 'Banks: 30°C. Bypass: 130 kW.';
    else note = `Inlet: ${g.temp.toFixed(2)}°C. Limit: ${30 - 2 * g.banks}°C.`;
    g.hint = `${draw} ${note}`;
  }
}

export function createDrill(random, profile = 'peak') {
  if (profile === 'random') {
    random ??= Math.random;
    profile = drillProfiles[Math.floor(random() * drillProfiles.length)].key;
  }
  const start = drillProfiles.find(p => p.key === profile);
  if (!start) throw new RangeError(`Unknown drill profile: ${profile}`);
  const g = createGrid(random, start);
  const { name, reserveTarget, par } = start;
  g.drill = { profile, name, reserveTarget, par, seconds: 0, score: null, grade: null };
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
