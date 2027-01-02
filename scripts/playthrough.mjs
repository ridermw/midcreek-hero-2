import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { faults } from "../game/shift.mjs";

const { chromium } = createRequire(import.meta.url)(process.env.SIM_LAB_PLAYWRIGHT_PATH || "playwright");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const captureDir = path.resolve(root, process.env.CELSHIFT_CAPTURE_DIR ?? "artifacts/captures");
const port = Number(process.env.CELSHIFT_PORT ?? 4173);
const baseUrl = `http://127.0.0.1:${port}/midcreek-hero-2/`;
const preview = spawn(process.execPath, [
  path.join(root, "node_modules/vite/bin/vite.js"),
  "preview",
  "--host",
  "127.0.0.1",
  "--port",
  String(port),
  "--strictPort",
], { cwd: root, stdio: "inherit" });

async function waitForPreview() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (preview.exitCode !== null) throw new Error(`Vite preview exited with ${preview.exitCode}`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch (error) {
      if (!["ECONNREFUSED", "ECONNRESET"].includes(error.cause?.code)) throw error;
    }
    await delay(250);
  }
  throw new Error(`Vite preview did not start at ${baseUrl}`);
}

async function tap(page, selector) {
  const control = page.locator(selector);
  await control.waitFor({ state: "visible" });
  await control.tap();
}

async function waitForText(page, selector, text) {
  await page.waitForFunction(({ selector, text }) =>
    document.querySelector(selector)?.textContent === text, { selector, text });
}

async function runTechnician(page) {
  await page.locator("#field").waitFor();
  assert.match(await page.locator("#district").textContent(), /^Explore/);
  await tap(page, "#menu");
  await tap(page, "#swift");
  await tap(page, "#learn");
  await page.locator("#district").filter({ hasText: /^Practice/ }).waitFor({ state: "attached" });
  await tap(page, "#hud");
  await tap(page, "#walkHere");
  // The simulation caps elapsed time per frame, even on software WebGL.
  await page.locator('[data-work="turn"]').waitFor({ timeout: 240_000 });
  for (const action of ["turn", "turn", "turn", "turn", "seal", "seatSeal"]) {
    await tap(page, `[data-work="${action}"]`);
  }
  await page.locator('[data-work="again"]').waitFor();
  await waitForText(page, "#reading b", "B07 · Resolved");
}

async function runPractice(page, route) {
  const jobs = ["coolant", "thermal", "power", "fire"];

  for (const [index, type] of jobs.entries()) {
    await tap(page, '#actions button[value="dispatch"]');
    await tap(page, `#actions button[value="${index === 0 ? route : "foot"}"]`);
    await waitForText(page, "#message small", faults[type].steps[0][0]);

    for (const [step, [clue, solution]] of faults[type].steps.entries()) {
      if (step > 0) await waitForText(page, "#message small", clue);
      await tap(page, `#actions button[value="${solution}"]`);
      if (step === 0) {
        await waitForText(page, "#message small", faults[type].steps[1][0]);
      } else {
        await page.locator(`#actions button[value="${index === jobs.length - 1 ? "again" : "next"}"]`)
          .waitFor({ state: "visible" });
      }
    }
    if (index < jobs.length - 1) await tap(page, '#actions button[value="next"]');
  }

  await waitForText(page, "#message strong", "Hall stable");
  await page.locator('#actions button[value="again"]').waitFor({ state: "visible" });
}

async function inspectRun(page, expectedRenderer, viewport) {
  const values = await page.evaluate(() => {
    const canvas = document.querySelector("#hall");
    const gl = canvas.getContext("webgl2");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    const resources = performance.getEntriesByType("resource");
    return {
      renderer: canvas.dataset.renderer,
      webglRenderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      javascriptBytes: resources
        .filter((entry) => new URL(entry.name).pathname.endsWith(".js"))
        .reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0),
      viewport: { width: innerWidth, height: innerHeight },
      document: {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      },
      touchEnabled: "ontouchstart" in window,
      mode: document.querySelector("#call").textContent,
    };
  });
  assert.equal(values.renderer, expectedRenderer);
  assert.equal(values.viewport.width, viewport.width);
  assert.equal(values.viewport.height, viewport.height);
  assert.ok(values.document.width <= viewport.width, `${values.renderer} overflows horizontally`);
  assert.ok(values.document.height <= viewport.height, `${values.renderer} overflows vertically`);
  assert.ok(values.touchEnabled, "touch input is unavailable in the emulated browser");
  return values;
}

async function testBuild(browser, target) {
  const { name, renderer, orientation, viewport, url } = target;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(90_000);
  const prefix = path.join(captureDir, `celshift-${name}-${orientation}`);
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  if (url.startsWith("file:")) {
    await context.setOffline(true);
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) errors.push(request.url());
    });
  }

  const startedAt = performance.now();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() =>
    document.querySelector("#loading")?.hidden &&
    document.querySelector("main")?.getAttribute("aria-busy") === "false",
  undefined, { timeout: 90_000 });
  const startupMs = Math.round(performance.now() - startedAt);

  if (renderer === "webgl2") {
    await runTechnician(page);
    await page.screenshot({ path: `${prefix}-b07.png` });
  }
  await tap(page, "#menu");
  await page.locator("#settings[open]").waitFor();
  if (renderer === "webgl2") await tap(page, "#guided");
  if (!await page.isChecked("#motion")) await tap(page, "#motion");
  await tap(page, "#practice");
  await page.waitForFunction(() => document.querySelector("#settings")?.open === false);
  await runPractice(page, orientation === "landscape" ? "cart" : "foot");
  const metrics = await inspectRun(page, renderer, viewport);
  await page.screenshot({
    path: `${prefix}-won.png`,
    fullPage: true,
  });

  await tap(page, '#actions button[value="again"]');
  await page.waitForFunction(() => document.querySelector("#call")?.textContent === "Practice · Call 01 / 04");
  await tap(page, "#menu");
  await page.locator("#settings[open]").waitFor();
  await tap(page, "#practice");
  await page.waitForFunction(() => document.querySelector("#settings")?.open === false);
  await page.locator('#actions button[value="dispatch"]').waitFor({ state: "visible" });
  assert.deepEqual(errors, [], `${name} ${orientation} raised browser errors`);

  await context.close();
  console.log(`PASS ${name} ${orientation}: touch-only full practice, win, retry and new shift`);
  return { name, orientation, startupMs, ...metrics };
}

let browser;
const runs = [];

try {
  await mkdir(captureDir, { recursive: true });
  await waitForPreview();
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || undefined,
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });

  for (const orientation of ["portrait", "landscape"]) {
    const viewport = orientation === "portrait"
      ? { width: 390, height: 844 }
      : { width: 844, height: 390 };
    for (const renderer of ["canvas", "webgl2"]) {
      const query = renderer === "canvas" ? "?classic" : "";
      runs.push(await testBuild(browser, {
        name: renderer === "webgl2" ? "webgl2" : "classic",
        renderer,
        orientation,
        viewport,
        url: `${baseUrl}${query}`,
      }));
    }
  }

  const offlinePath = pathToFileURL(path.join(root, "dist/Cel-Shift.html")).href;
  runs.push(await testBuild(browser, {
    name: "offline-webgl2",
    renderer: "webgl2",
    orientation: "portrait",
    viewport: { width: 390, height: 844 },
    url: offlinePath,
  }));

  await writeFile(path.join(captureDir, "metrics.json"), JSON.stringify({
    environment: {
      browser: `Chromium headless ${browser.version()}`,
      rendererBackend: "SwiftShader software WebGL",
      realDevice: false,
      livePages: false,
      touchEmulation: true,
      reducedMotion: "reduce for deterministic, accelerated in-game actions",
    },
    runs,
  }, null, 2));
} catch (error) {
  const page = browser?.contexts().at(-1)?.pages().at(-1);
  if (page && !page.isClosed()) {
    console.error(page.url(), await page.locator("body").innerText());
    await page.screenshot({ path: path.join(captureDir, "failure.png") });
  }
  throw error;
} finally {
  await browser?.close();
  preview.kill("SIGTERM");
}
