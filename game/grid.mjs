// In this island, loads are in kW and the starter cell holds 60 kJ.
const rating = 100, boost = 30, cell = 60, efficiency = .9;
const spinTime = 4, decay = 1.8, droop = .08;
const pump = { tie: 0, run: 16, surge: 56 };
const fan = { tie: 1, run: 12, surge: 44 };
const bank = { tie: 2, run: 18, surge: 13 };
const all = { tie: 2, run: 3 * bank.run, surge: 3 * bank.surge };
const loads = { pump, fan, bank1: bank, bank2: bank, bank3: bank, all };
const pilot = 4, full = pilot + pump.run + fan.run + all.run;
const lines = ['A', 'B', 'C'];

export function createGrid(random, { temp = 38, charge = 42 } = {}) {
  const echoes=[0,1,2];
  if (random) {
    for(let i=2;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [echoes[i],echoes[j]]=[echoes[j],echoes[i]];
    }
  }
  const grid = {
    version: 1, phase: 'running', event: 0,
    echoes,trips:0,loss:0,
    isolated: [false, false, false], spin: null, trip: 0,
    ties: [false, false, false], banks: 0, bypass: false, route: null,
    voltage: 0, frequency: 0, temp, charge, surge: 0,
  };
  refresh(grid);
  return grid;
}

function steady(g) {
  return pilot + (g.ties[0] ? pump.run : 0) + (g.ties[1] ? fan.run : 0) + g.banks * bank.run;
}

const limit = g => g.bypass ? rating + boost : rating;
const peak = (g, load) => Math.ceil(steady(g) + g.surge + load.run + load.surge);

// Integral of the decaying motor/rack surge. The bypass pays only for the
// area above spare generator capacity, even if one frame spans the crossing.
const surgeEnergy = (surge, t) => -surge * decay * Math.expm1(-t / decay);
const bridgeTime = (surge, spare) => surge > spare ? decay * Math.log(surge / spare) : 0;
const cellCost = (surge, spare, t) => (surgeEnergy(surge, t) - spare * t) * 100 / (cell * efficiency);

export function bypassReserve(g) {
  const surge = g.surge + all.surge, spare = rating - full;
  return Math.ceil(cellCost(surge, spare, bridgeTime(surge, spare)));
}

export function advanceGrid(g, seconds) {
  if (g.spin === null || g.phase === 'stable' || g.phase==='locked' || !Number.isFinite(seconds) || seconds <= 0) return;
  if (g.spin > 0) {
    const dt = Math.min(g.spin, seconds);
    g.spin -= dt;
    if (g.spin < 1e-9) g.spin = 0;
    seconds -= dt;
    const t = 1 - g.spin / spinTime;
    const speed = t * t * (3 - 2 * t);
    g.voltage = 480 * speed;
    g.frequency = 60 * speed;
  }

  const [water, air] = g.ties;
  const target = (water && air ? 19 : water ? 34 : air ? 35 : 38) + 3 * g.banks;
  g.temp = target + (g.temp - target) * Math.exp(-seconds / 8);

  const spare = rating - steady(g);
  if (g.bypass) {
    const t = Math.min(seconds, bridgeTime(g.surge, spare));
    g.charge -= cellCost(g.surge, spare, t);
    const capped = 60 - droop * spare;
    g.frequency = capped + (g.frequency - capped) * Math.exp(-2 * t / decay);
    g.surge *= Math.exp(-t / decay);
    seconds -= t;
  } else {
    // The charger taps 1% of unused output. No recharge while bridging.
    const unused = spare * seconds - surgeEnergy(g.surge, seconds);
    g.charge = Math.min(100, g.charge + unused * .01 * efficiency * 100 / cell);
  }

  // The governor responds with half the motor time constant. Unlike bus
  // voltage, frequency dips *after* the switch closes and recovers smoothly.
  const fade = Math.exp(-seconds / decay);
  g.frequency = 60 + (g.frequency - 60) * fade ** 2 - 2 * droop * g.surge * (fade - fade ** 2);
  g.surge *= fade;
  refresh(g);
}

function refresh(g) {
  if (g.spin === 0) g.voltage = 480 - .8 * Math.min(g.surge, rating - steady(g));
  g.demand=g.spin===0?steady(g)+g.surge:0;
  g.power = steady(g) / full * (g.voltage / 480);
  [g.stage, g.hint] = panel(g);
}

const choice = (id, label, detail, disabled = false) => ({ id, label, detail, disabled });
const wait = () => choice('wait', 'Wait 4 s', 'Advance clock');

function panel(g, display) {
  const load = (id, label, disabled) => {
    const spec = loads[id];
    const detail = display === 'nameplate' ? `${spec.run} + ${spec.surge} kW` : `${peak(g, spec)} / ${limit(g)} kW`;
    return choice(id, label, detail, disabled);
  };
  if (g.phase === 'stable') {
    const path = g.route === 'bypass' ? 'Bypass' : 'Staged start';
    return ['Hall restored', `${path} · ${Math.round(g.charge)}% reserve · ${g.trips} of 3 trips`, []];
  }
  if (g.phase==='locked') {
    return ['Protection lockout','Third overload. Restart and let each surge settle.',[]];
  }
  if (g.phase === 'tripped') {
    const remedy = g.ties[1] && g.ties[0] && !g.banks ? 'Stage the racks or arm the bypass.' : 'Let the surge fade.';
    return ['Relay tripped', `${g.trip} kW exceeded ${rating}. Last switch rejected. ${remedy}`,
      [choice('reset', 'Reset relay', 'Keep live ties')]];
  }
  if (g.spin === null) {
    const live=g.echoes.indexOf(1);
    const ready=g.isolated.every((isolated,i)=>isolated===(i!==live));
    const echoes = ['No echo', 'One echo', 'Two echoes'];
    const switches = lines.map((id, i) => choice(id, `${g.isolated[i] ? 'Restore' : 'Isolate'} ${id}`, echoes[g.echoes[i]]));
    return [ready ? 'Black start' : 'Trace lines',
      ready ? lines[live]+' is clear. Start on reserve. Spare power will recharge the cell.' :
        'One pulse went out. Isolate both faults; keep the line that echoed once.',
      [...switches, choice('start', 'Start generator', '−12% reserve', !ready)]];
  }
  if (g.spin > 0) {
    return ['Spin up', 'Generator starting. The bus opens for loads at 480 V and 60 Hz.', [wait()]];
  }
  const [water, air] = g.ties;
  if (!water || !air) {
    const next = water ? fan : pump;
    const high = peak(g, next) > rating;
    const hint = high ? 'That would exceed 100 kW. Let the first motor settle.' :
      water || air ? 'The other motor fits now. Cooling needs both water and air.' :
        'Start the pump and fan one at a time. Their peaks share a 100 kW bus.';
    return ['Start cooling', hint, [
      water ? choice('pump', 'Pump on', 'Running', true) : load('pump', 'Start pump'),
      air ? choice('fan', 'Fan on', 'Running', true) : load('fan', 'Start fan'),
      ...(water || air ? [wait()] : []),
    ]];
  }
  if (g.bypass) {
    if (!g.banks) {
      return ['Bypass armed', 'Reserve will carry the extra surge. Load all three banks together.',
        [load('all', 'Load all'), choice('release', 'Cancel bypass', 'Keep reserve')]];
    }
    const kw = Math.ceil(steady(g) + g.surge);
    return ['On bypass', 'Return the racks to the main bus when the draw falls to 100 kW.',
      [choice('release', 'Return to bus', `${kw} / ${rating} kW`, kw > rating), wait()]];
  }
  if (g.banks < 3) {
    const threshold = 30 - 2 * g.banks;
    const hot = g.temp > threshold;
    const next = g.banks + 1;
    const controls = [load(`bank${next}`, `Load bank ${next}`, hot)];
    let hint = 'Stage under 100 kW, or spend reserve for a faster 130 kW bypass.';
    if (!g.banks) {
      const cost = bypassReserve(g);
      const warm = g.temp > 27;
      if (!warm && g.charge < cost) hint = `Stage the banks or let reserve recharge to ${cost}% for the bypass.`;
      controls.push(load('all', 'Load all', hot),
        choice('bypass', 'Arm bypass', warm ? 'Cool to 27°C' : `${cost}% reserve`, warm || g.charge < cost));
    } else {
      hint = peak(g, bank) > rating ? 'Next peak exceeds 100 kW. Let the last bank settle.' :
        'Temperature and peak draw are clear for the next bank.';
    }
    if (hot) hint = `Cooling active. Let the hall reach ${threshold}°C for bank ${next}.`;
    return [hot ? 'Chill the hall' : g.banks ? `Bank ${g.banks} of 3` : 'Pick a route', hint, [...controls, wait()]];
  }
  const ready = g.voltage >= 479.5 && g.frequency >= 59.95;
  return ['Final sync', ready ? 'All three ties steady. Lock in the restored hall.' :
    'Let the last surge fade. Lock at 480 V and 60.0 Hz.',
    [choice('sync', 'Lock grid', '480 V · 60 Hz', !ready), ...(ready ? [] : [wait()])]];
}

export function gridControls(grid, display) {
  return panel(grid, display)[2];
}

export function gridAction(g, id) {
  if (!gridControls(g).some(c => c.id === id && !c.disabled)) return;
  g.event++;
  // Outage is scored per switching operation, never per wall-clock second.
  // Waiting for a transient is free, including the accessible fast-forward.
  if(!['wait','reset','bypass','release'].includes(id))g.loss+=3-g.banks;
  const line = lines.indexOf(id);
  if (line !== -1) {
    g.isolated[line] = !g.isolated[line];
  } else if (id === 'start') {
    g.charge -= 12;
    g.spin = spinTime;
  } else if (id === 'wait') {
    advanceGrid(g, 4);
    return 'ok';
  } else if (id === 'reset') {
    g.phase = 'running';
    g.trip = 0;
  } else if (id === 'bypass' || id === 'release') {
    g.bypass = id === 'bypass';
  } else if (id === 'sync') {
    g.phase = 'stable';
    g.surge = 0;
    g.frequency = 60;
  } else {
    const load = loads[id];
    const draw = peak(g, load);
    if (draw > limit(g)) {
      g.trips++;
      g.loss+=8;
      g.phase = g.trips===3?'locked':'tripped';
      g.trip = draw;
    } else {
      g.ties[load.tie] = true;
      g.surge += load.surge;
      if (load.tie === 2) {
        g.banks += load === all ? 3 : 1;
        g.route = g.bypass ? 'bypass' : 'staged';
      }
    }
  }
  refresh(g);
  if(g.phase==='locked'){
    g.power=g.voltage=g.frequency=g.demand=0;
    g.ties.fill(false);
    g.banks=0;
    return 'locked';
  }
  return g.phase === 'tripped' ? 'trip' : g.phase === 'stable' ? 'stable' : 'ok';
}
