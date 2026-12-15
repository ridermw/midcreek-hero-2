import "./style.css";
import { createCanvasRenderer } from "./renderers/canvas.js";
import { advance, chooseRoute, createGame, repair, startShift } from "./simulation.js";

const enabled = __SHOOTOUT_ENABLED__;
let canvas = document.querySelector("#world");
const game = createGame();
const el = (selector) => document.querySelector(selector);
const intro = el("#intro-panel");
const startButton = el("#start-button");
const resetButton = el("#reset-button");
const deck = el("#control-deck");
const actions = el("#deck-actions");
const picker = el("#renderer-picker");
const rendererChip = el("#renderer-chip");
const missionText = el("#mission-text");
const deckLabel = el("#deck-label");
const deckReadout = el("#deck-readout");
const toast = el("#toast");
const comparePanel = el("#compare-panel");
const rackMap = el("#rack-map");
const rackMapFault = el("#rack-map-fault");
const frameValue = el("#frame-value");
const startupValue = el("#startup-value");
const bytesValue = el("#bytes-value");

let renderer;
let rendererName = "canvas";
let swappingRenderer = false;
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
  if (name === "canvas") return canvasScriptBytes;
  return getScriptResources()
    .filter((entry) => !canvasScriptUrls.has(entry.name))
    .reduce(addScriptBytes, canvasScriptBytes);
}

const getScriptResources = () => performance.getEntriesByType("resource")
  .filter((entry) => new URL(entry.name).pathname.endsWith(".js"));
const addScriptBytes = (total, entry) => total + (entry.encodedBodySize || entry.transferSize || 0);

function recordFrame(delta) {
  if (!Number.isFinite(delta) || delta <= 0) return;
  frameTimes.push(delta);
  if (frameTimes.length > 120) frameTimes.shift();
  const average = frameTimes.reduce((sum, value) => sum + value, 0) / frameTimes.length;
  const javascriptBytes = getRendererBytes(rendererName);
  frameValue.textContent = `${average.toFixed(1)} ms`;
  bytesValue.textContent = `${(javascriptBytes / 1024).toFixed(0)} KB`;
  window.__shootoutMetrics = {
    renderer: rendererName,
    startupMs: startupDuration,
    averageRenderMs: Number(average.toFixed(2)),
    frameSamples: frameTimes.length,
    javascriptBytes,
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
  const focused = document.activeElement;
  const focusInControls = focused === startButton || actions.contains(focused);
  renderer?.update(state);
  setMission();
  drawControls();
  const active = state.phase !== "start";
  intro.hidden = !enabled || active;
  deck.hidden = !enabled || !active;
  if (focusInControls && !deck.hidden) {
    const buttons = [...actions.querySelectorAll("button")];
    const next = buttons.find((button) => button.dataset.action === focused.dataset.action) ?? buttons[0];
    next?.focus();
  }
  if (enabled) comparePanel.hidden = false;
  rackMapFault.toggleAttribute("hidden", state.fixed);
  rackMap.setAttribute("aria-label", state.fixed
    ? "Rack row status map, no active coolant leaks"
    : "Rack row status map, one coolant leak active");
  el("#coolant-level").style.setProperty("--level", state.fixed ? "96%" : state.phase === "start" ? "62%" : "30%");
  document.body.dataset.phase = state.phase;
  if (window.__shootoutMetrics) {
    window.__shootoutMetrics.phase = state.phase;
    window.__shootoutMetrics.moves = state.moves;
  }
}

async function swapRenderer(nextName) {
  if (!enabled || swappingRenderer || nextName === rendererName) return;
  swappingRenderer = true;
  const buttons = [...picker.querySelectorAll("[data-renderer]")];
  const focused = buttons.find((button) => button === document.activeElement);
  for (const button of buttons) button.disabled = true;
  const previousName = rendererName;
  rendererName = nextName;
  selectRendererButton(nextName);
  frameTimes.length = 0;
  try {
    renderer?.destroy();
    renderer = undefined;
    replaceCanvasSurface();
    const startedAt = performance.now();
    if (nextName === "pixi") {
      const { createPixiRenderer } = await import("./renderers/pixi.js");
      renderer = await createPixiRenderer(canvas, recordFrame);
    } else {
      renderer = createCanvasRenderer(canvas, recordFrame);
    }
    renderer.start(state);
    await afterPaint();
    startupDuration = Math.round(performance.now() - startedAt);
    startupValue.textContent = `${startupDuration} ms`;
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
      renderer?.destroy();
      replaceCanvasSurface();
      renderer = createCanvasRenderer(canvas, recordFrame);
      renderer.start(state);
    }
  } finally {
    for (const button of buttons) button.disabled = false;
    swappingRenderer = false;
    if (focused && document.activeElement === document.body && !intro.hidden) focused.focus();
  }
}

startButton.addEventListener("click", () => {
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

resetButton.addEventListener("click", () => {
  const restoreFocus = document.activeElement === resetButton;
  state = createGame();
  update();
  if (restoreFocus) startButton.focus();
});

if (enabled) {
  picker.hidden = false;
  comparePanel.hidden = false;
  el("#disabled-notice").hidden = true;
  el("#mode-note").textContent = "Choose a renderer · touch controls only";
  rendererChip.textContent = "CANVAS 2D";
  selectRendererButton("canvas");
  const scripts = getScriptResources();
  canvasScriptUrls = new Set(scripts.map((entry) => entry.name));
  canvasScriptBytes = scripts.reduce(addScriptBytes, 0);
  const startedAt = performance.now();
  renderer = createCanvasRenderer(canvas, recordFrame);
  renderer.start(state);
  afterPaint().then(() => {
    if (swappingRenderer || rendererName !== "canvas") return;
    startupDuration = Math.round(performance.now() - startedAt);
    startupValue.textContent = `${startupDuration} ms`;
    if (window.__shootoutMetrics) window.__shootoutMetrics.startupMs = startupDuration;
  });
  window.__shootoutMetrics = {
    renderer: "canvas",
    startupMs: 0,
    averageRenderMs: null,
    frameSamples: 0,
    javascriptBytes: canvasScriptBytes,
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
