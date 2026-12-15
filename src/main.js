import "./style.css";
import { createCanvasRenderer } from "./renderers/canvas.js";
import { advance, chooseRoute, createGame, repair, startShift } from "./simulation.js";

const enabled = __SHOOTOUT_ENABLED__;
let canvas = document.querySelector("#world");
const game = createGame();
const el = (selector) => document.querySelector(selector);
const intro = el("#intro-panel");
const deck = el("#control-deck");
const actions = el("#deck-actions");
const picker = el("#renderer-picker");
const rendererChip = el("#renderer-chip");
const missionText = el("#mission-text");
const deckLabel = el("#deck-label");
const deckReadout = el("#deck-readout");
const toast = el("#toast");
const comparePanel = el("#compare-panel");
const frameValue = el("#frame-value");
const startupValue = el("#startup-value");
const bytesValue = el("#bytes-value");

let renderer;
let rendererName = "canvas";
let rendererStartedAt = 0;
let startupDuration = 0;
let canvasScriptBytes = 0;
let canvasScriptUrls = new Set();
const frameTimes = [];
let state = game;

const afterPaint = () => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(resolve));
});

function replaceCanvasSurface() {
  const replacement = document.createElement("canvas");
  replacement.id = "world";
  replacement.setAttribute("aria-label", "Isometric data hall game view");
  canvas.replaceWith(replacement);
  canvas = replacement;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("visible"), 2800);
}

function selectRendererButton(name) {
  for (const button of picker.querySelectorAll("[data-renderer]")) {
    const selected = button.dataset.renderer === name;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  }
}

function getRendererBytes(name) {
  const resources = performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith(".js"));
  if (name === "canvas") return canvasScriptBytes;
  return resources
    .filter((entry) => !canvasScriptUrls.has(entry.name))
    .reduce((total, entry) => total + (entry.encodedBodySize || entry.transferSize || 0), 0);
}

function recordFrame(delta) {
  if (!Number.isFinite(delta) || delta <= 0) return;
  frameTimes.push(delta);
  if (frameTimes.length > 120) frameTimes.shift();
  const average = frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length;
  frameValue.textContent = `${average.toFixed(1)} ms`;
  bytesValue.textContent = `${(getRendererBytes(rendererName) / 1024).toFixed(0)} KB`;
  window.__shootoutMetrics = {
    renderer: rendererName,
    startupMs: startupDuration,
    averageRenderMs: Number(average.toFixed(2)),
    frameSamples: frameTimes.length,
    javascriptBytes: getRendererBytes(rendererName),
    orientation: window.innerWidth > window.innerHeight ? "landscape" : "portrait",
    phase: state.phase,
    moves: state.moves,
  };
}

function setMission() {
  const messages = {
    start: "Facility stable · standby",
    route: "Coolant leak · choose a route",
    travel: state.route === "cart" ? "Cart ramp · move to the rack" : "Foot route · move to the rack",
    repair: "Rack reached · isolate coolant",
    won: "Line sealed · cooling restored",
  };
  missionText.textContent = messages[state.phase];
  deckLabel.textContent = state.phase === "route" ? "PICK YOUR APPROACH" : state.phase === "travel" ? "ROUTE PROGRESS" : state.phase === "repair" ? "AT THE LEAK" : state.phase === "won" ? "SHIFT COMPLETE" : "STANDBY";
  if (state.phase === "travel") {
    const total = state.route === "foot" ? 4 : 6;
    deckReadout.textContent = `${state.route === "foot" ? "FOOT PATH" : "CART RAMP"} · ${state.step}/${total} waypoints`;
  } else {
    deckReadout.textContent = ({
      route: "Pick your approach",
      repair: "Isolate the line and seal the leak",
      won: `Cooling restored in ${state.moves} moves`,
      start: "Ready when you are",
    })[state.phase] ?? "Route started";
  }
}

function actionButton(label, detail, action, tone = "neutral") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `action-button ${tone}`;
  button.dataset.action = action;
  button.innerHTML = `<span class="action-glyph" aria-hidden="true">${action === "foot" ? "↗" : action === "cart" ? "▰" : action === "advance" ? "➜" : action === "repair" ? "⌁" : "↻"}</span><span class="action-copy"><strong>${label}</strong><small>${detail}</small></span>`;
  return button;
}

function drawControls() {
  actions.replaceChildren();
  if (state.phase === "route") {
    actions.append(
      actionButton("Foot route", "4 steps · quicker", "foot", "walk"),
      actionButton("Cart ramp", "6 steps · wider", "cart", "cart"),
    );
  } else if (state.phase === "travel") {
    const total = state.route === "foot" ? 4 : 6;
    actions.append(actionButton(`Move ${state.step + 1} of ${total}`, "Advance one waypoint", "advance", "walk"));
  } else if (state.phase === "repair") {
    actions.append(actionButton("Isolate & seal", "Tap to close the coolant line", "repair", "repair"));
  } else if (state.phase === "won") {
    actions.append(actionButton("Run again", "Reset the incident", "again", "repair"));
  }
}

function update() {
  renderer?.update(state);
  setMission();
  drawControls();
  const active = state.phase !== "start";
  intro.hidden = !enabled || active;
  deck.hidden = !enabled || !active;
  if (enabled) comparePanel.hidden = false;
  el("#coolant-level").style.setProperty("--level", state.fixed ? "96%" : state.phase === "start" ? "62%" : "30%");
  document.body.dataset.phase = state.phase;
  if (window.__shootoutMetrics) {
    window.__shootoutMetrics.phase = state.phase;
    window.__shootoutMetrics.moves = state.moves;
  }
}

async function swapRenderer(nextName) {
  if (!enabled || nextName === rendererName) return;
  const previousRenderer = renderer;
  const previousName = rendererName;
  rendererName = nextName;
  selectRendererButton(nextName);
  frameTimes.length = 0;
  try {
    previousRenderer?.destroy();
    replaceCanvasSurface();
    rendererStartedAt = performance.now();
    if (nextName === "pixi") {
      const { createPixiRenderer } = await import("./renderers/pixi.js");
      renderer = await createPixiRenderer(canvas, recordFrame);
    } else {
      renderer = createCanvasRenderer(canvas, recordFrame);
      renderer.start(state);
    }
    if (nextName === "pixi") renderer.start(state);
    await afterPaint();
    startupValue.textContent = `${Math.round(performance.now() - rendererStartedAt)} ms`;
    startupDuration = Math.round(performance.now() - rendererStartedAt);
    if (window.__shootoutMetrics) window.__shootoutMetrics.startupMs = startupDuration;
    rendererChip.textContent = nextName === "pixi" ? "PIXI / WEBGL" : "CANVAS 2D";
    rendererChip.dataset.renderer = nextName;
    update();
  } catch (error) {
    rendererName = previousName;
    selectRendererButton(previousName);
    rendererChip.textContent = previousName === "pixi" ? "PIXI / WEBGL" : "CANVAS 2D";
    showToast(`Could not start ${nextName === "pixi" ? "Pixi / WebGL" : "Canvas 2D"}: ${error.message}`);
    if (previousName === "canvas") {
      replaceCanvasSurface();
      renderer = createCanvasRenderer(canvas, recordFrame);
      renderer.start(state);
    }
  }
}

el("#start-button").addEventListener("click", () => {
  state = startShift(state);
  update();
});

picker.addEventListener("click", (event) => {
  const button = event.target.closest("[data-renderer]");
  if (button) void swapRenderer(button.dataset.renderer);
});

actions.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action } = button.dataset;
  if (action === "foot" || action === "cart") state = chooseRoute(state, action);
  if (action === "advance") state = advance(state);
  if (action === "repair") {
    state = repair(state);
    if (state.phase === "won") showToast("COOLANT ISOLATED · RACK TEMPERATURE NORMAL");
  }
  if (action === "again") state = startShift(state);
  update();
});

el("#reset-button").addEventListener("click", () => {
  state = createGame();
  update();
});

if (enabled) {
  picker.hidden = false;
  comparePanel.hidden = false;
  el("#disabled-notice").hidden = true;
  el("#mode-note").textContent = "Choose a renderer · touch controls only";
  rendererChip.textContent = "CANVAS 2D";
  selectRendererButton("canvas");
  renderer = createCanvasRenderer(canvas, recordFrame);
  rendererStartedAt = performance.now();
  renderer.start(state);
  afterPaint().then(() => {
    startupDuration = Math.round(performance.now() - rendererStartedAt);
    startupValue.textContent = `${startupDuration} ms`;
    if (window.__shootoutMetrics) window.__shootoutMetrics.startupMs = startupDuration;
    const scripts = performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith(".js"));
    canvasScriptUrls = new Set(scripts.map((entry) => entry.name));
    canvasScriptBytes = scripts.reduce((total, entry) => total + (entry.encodedBodySize || entry.transferSize || 0), 0);
    bytesValue.textContent = `${(getRendererBytes(rendererName) / 1024).toFixed(0)} KB`;
    if (window.__shootoutMetrics) window.__shootoutMetrics.javascriptBytes = getRendererBytes(rendererName);
  });
  window.__shootoutMetrics = {
    renderer: "canvas",
    startupMs: 0,
    averageRenderMs: null,
    frameSamples: 0,
    javascriptBytes: 0,
    orientation: window.innerWidth > window.innerHeight ? "landscape" : "portrait",
    phase: state.phase,
    moves: 0,
  };
} else {
  intro.hidden = true;
  el("#disabled-notice").hidden = false;
  rendererChip.textContent = "SHOOTOUT OFF";
  const context = canvas.getContext("2d");
  context.fillStyle = "#132331";
  context.fillRect(0, 0, canvas.width, canvas.height);
}

update();
