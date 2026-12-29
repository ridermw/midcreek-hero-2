// advanceStorm(s, dtSeconds) and stormAction(s, id) mutate and return s.
// brief → warning → decision → outage → recovery (three fronts) → won/lost.
// Clock runs in warning/outage/recovery only. "skip" stops at the next choice or result.
// stage: 1–3; time, remaining: elapsed watch / remaining phase seconds.
// forecast: [{seconds, heat}]; flywheel, charge, service, score: 0–100.
// par is the highest winning score for the entire forecast.
// power is the utility feed (not server output); event is the current status heading.

const warning = 4, recovery = 4, limit = 40, minimum = 80;
const wheel = 12; // Stored energy in battery percentage points.
const policies = {
  coast: { label: '3 on · Coast', draw: 6, hint: 'All banks live. The cold water is warming up.' },
  cool: { label: '3 on · Cool', draw: 8, hint: 'All banks live. Pumps draw extra reserve.' },
  shed: { label: '2 on · Shed', draw: 4, hint: 'One bank idle until utility power returns.' },
};

// A charged rotor keeps turning while the operator considers an order.
// Integrate speed = sqrt(E/Emax) over the visible interval, not the
// dispatch clock: a skipped cut must not teleport the rotor.
export function wheelTurns(before, after, seconds) {
  const a = Math.sqrt(before / 100), b = Math.sqrt(after / 100);
  return a + b ? seconds * 2 / 3 * (a + b - a * b / (a + b)) : 0;
}

function reset(forecast, par = 0) {
  return {
    forecast, par, work: forecast.reduce((n, f) => n + 3 * f.seconds, 0),
    phase: 'brief', stage: 1, time: 0, remaining: 0, origin: null, plan: null,
    power: 1, live: [1, 1, 1], charge: 100, flywheel: 100, temp: 22, rain: .15, flash: 0,
    loss: 0, service: 100, score: 0, grade: '',
    event: 'Storm watch',
    hint: `Cuts: ${forecast.map(f => f.seconds).join(' / ')} s. Keep 80% service. Time stops for orders.`,
  };
}

export function createStorm(random = Math.random) {
  // One short, one medium and one long cut, in an unknown order.
  const forecast = [5, 8, 11].map(base => ({
    seconds: base + Number(random() >= .5), heat: random() < .5 ? 26 : 34,
  }));
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [forecast[i], forecast[j]] = [forecast[j], forecast[i]];
  }
  const s = reset(forecast);
  s.par = bestScore(fork(s));
  return s;
}

const front = s => s.forecast[s.stage - 1];
const service = (s, loss) => 100 * (1 - loss / s.work);
const approach = (from, target, t, tau) => target + (from - target) * Math.exp(-t / tau);

// Solve from the start of the phase, including an exact stop at either relay.
// Previews and live dispatch use the same curves, even over a skipped outage.
function dispatch(s, id) {
  const { heat, seconds } = front(s);
  const { draw } = policies[id];
  const target = id === 'cool' ? (22 + heat) / 2 : heat + (id === 'shed' ? 14 : 32);
  const empty = (s.charge + s.flywheel * wheel / 100) / draw;
  const hot = target > limit ? 17 * Math.log((target - s.temp) / (target - limit)) : Infinity;
  const duration = Math.min(seconds, empty, hot);
  const trip = duration === empty ? 'Battery empty' : duration === hot ? 'Heat trip' : '';
  return { id, draw, target, duration, trip };
}

function bridge(base, plan, t) {
  const left = base.flywheel * wheel / 100 - plan.draw * t;
  return {
    flywheel: Math.max(0, left * 100 / wheel),
    charge: Math.max(0, base.charge + Math.min(0, left)),
    temp: approach(base.temp, plan.target, t, 17),
    loss: base.loss + (plan.id === 'shed' ? t : 0),
  };
}

function enter(s, phase, duration = 0) {
  const { time, charge, flywheel, temp, loss } = s;
  s.phase = phase;
  s.origin = duration ? { time, charge, flywheel, temp, loss, duration } : null;
  s.remaining = duration;
  s.flash = 0;
}

function warn(s) {
  enter(s, 'warning', warning);
  s.event = `Grid alert · ${front(s).seconds} s cut`;
  s.hint = 'Flywheel first, then battery. An empty cell or 40°C shuts the hall.';
}

function decide(s) {
  enter(s, 'decision');
  const { seconds, heat } = front(s);
  const later = s.forecast.slice(s.stage).map(f => f.seconds).join(' / ');
  const kept = Math.floor(service(s, s.loss + seconds));
  s.event = `Paused · ${seconds} s cut · ${heat}°C outside`;
  s.hint = `Cell / inlet after cut. Shedding leaves ${kept}% service (need 80%).` +
    (later ? ` Next: ${later} s.` : '');
}

function finish(s, trip) {
  if (trip) {
    s.live = [0, 0, 0];
    const unserved = s.forecast.slice(s.stage - 1).reduce((n, f) => n + f.seconds, 0);
    s.loss += 3 * (unserved - s.plan.duration);
    s.service = service(s, s.loss);
  }
  const won = !trip && s.service >= minimum;
  enter(s, won ? 'won' : 'lost');
  s.score = Math.round(.8 * s.service + .2 * s.charge);
  const deficit = s.par - s.score;
  s.grade = !won ? 'F' : deficit === 0 ? 'A+' : deficit <= 3 ? 'A' : deficit <= 7 ? 'B' : 'C';
  s.event = trip || (won ? `Storm passed · ${s.grade}` : 'Service missed');
  if (trip === 'Heat trip') s.hint = '40°C shut the hall. Cool earlier or shed a bank.';
  else if (trip) s.hint = 'The battery ran dry. Shed a bank on a long cut.';
  else s.hint = `${Math.floor(s.service)}% service · ${s.charge}% cell. ` +
    (won ? `Score ${s.score}/100.` : 'Keep at least 80% service.');
}

function next(s) {
  if (s.phase === 'warning') return decide(s);
  if (s.phase === 'outage') {
    if (s.plan.trip) return finish(s, s.plan.trip);
    enter(s, 'recovery', recovery);
    s.plan = null;
    s.power = 1;
    s.live = [1, 1, 1];
    s.event = 'Utility restored';
    s.hint = 'All three banks live. Cooling and recharging.';
  } else if (s.stage < 3) {
    s.stage++;
    warn(s);
  } else finish(s);
}

export function advanceStorm(s, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return s;
  while (dt > 0 && s.remaining > 0) {
    const step = dt + 1e-9 >= s.remaining ? s.remaining : dt;
    dt -= step;
    s.remaining -= step;
    const base = s.origin, t = base.duration - s.remaining;
    s.time = base.time + t;
    if (s.phase === 'outage') {
      Object.assign(s, bridge(base, s.plan, t));
      s.service = service(s, s.loss);
      s.flash = Math.max(0, 1 - 3 * t);
      if (!s.flywheel) s.event = 'On battery';
    } else {
      const rising = s.phase === 'warning';
      const intensity = rising ? t / warning : s.remaining / recovery;
      s.rain = .15 + (.35 + .04 * front(s).seconds) * intensity;
      s.flash = rising ? Math.max(0, .6 - 4 * Math.abs(t - 1.5)) : 0;
      s.power = 1 - .3 * s.flash;
      s.temp = approach(base.temp, 22, t, 11);
      s.charge = Math.min(100, base.charge + 1.75 * t);
      s.flywheel = Math.min(100, base.flywheel + 25 * t);
    }
    if (!s.remaining) next(s);
  }
  return s;
}

const button = (id, label, detail) => ({ id, label, detail, disabled: false });

export function stormControls(s) {
  if (s.phase === 'brief') return [button('start', 'Start watch', 'Three fronts')];
  if (s.phase === 'decision') {
    return Object.entries(policies).map(([id, { label }]) => {
      const plan = dispatch(s, id);
      const after = bridge(s, plan, plan.duration);
      return button(id, label, plan.trip || `${after.charge}% · ${after.temp.toFixed(1)}°C`);
    });
  }
  if (s.remaining) {
    const final = s.stage === 3 && s.phase !== 'warning';
    return [button('skip', 'Fast-forward', final ? 'To result' : 'To next order')];
  }
  return [button('retry', 'Try again', 'Same storm')];
}

export function stormAction(s, id) {
  if (!stormControls(s).some(c => c.id === id)) return s;
  if (id === 'start') warn(s);
  else if (id === 'skip') advanceStorm(s, 60);
  else if (id === 'retry') Object.assign(s, reset(s.forecast, s.par));
  else {
    s.plan = dispatch(s, id);
    enter(s, 'outage', s.plan.duration);
    s.power = 0;
    s.flash = 1;
    if (id === 'shed') s.live[s.stage - 1] = 0;
    s.event = 'Flywheel bridge';
    s.hint = policies[id].hint;
  }
  return s;
}

// Only the bank vector is changed in place. Forecast, plan and origin are read-only.
const fork = s => ({ ...s, live: [...s.live] });

function toDecision(s) {
  if (s.phase === 'brief') stormAction(s, 'start');
  if (s.remaining) stormAction(s, 'skip');
  return s.phase === 'decision';
}

function bestScore(s) {
  if (!toDecision(s)) return s.phase === 'won' ? s.score : 0;
  let best = 0;
  for (const { id, disabled } of stormControls(s)) {
    if (!disabled) best = Math.max(best, bestScore(stormAction(fork(s), id)));
  }
  return best;
}

// Order IDs from the next decision, stopping at the first gap or result.
// Each {stage, phase, service, charge, temp} samples the cut before recharge.
// phase is recovery, or won/lost with score and grade from the actual finish.
export function previewStorm(s, remainingOrders = []) {
  const sim = fork(s), cuts = [];
  toDecision(sim);
  for (const id of remainingOrders) {
    if (sim.phase !== 'decision') break;
    stormAction(sim, id);
    if (sim.phase !== 'outage') break;
    advanceStorm(sim, sim.remaining);
    const { stage, phase, service, charge, temp } = sim;
    const cut = { stage, phase, service, charge, temp };
    if (!toDecision(sim)) Object.assign(cut, { phase: sim.phase, score: sim.score, grade: sim.grade });
    cuts.push(cut);
  }
  return cuts;
}
