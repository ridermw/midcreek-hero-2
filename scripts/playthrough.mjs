import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const captureDir = path.resolve(root, process.env.SHOOTOUT_CAPTURE_DIR ?? "artifacts/captures");
const port = Number(process.env.SHOOTOUT_PORT ?? 4173);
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

async function playRoute(page, route) {
  await tap(page, "#start-button");
  await tap(page, `[data-action="${route}"]`);
  const waypoints = route === "foot" ? 4 : 6;
  for (let step = 0; step < waypoints; step += 1) {
    await tap(page, '[data-action="advance"]');
  }
  await page.waitForFunction(() => window.__shootoutMetrics?.phase === "repair");
  await tap(page, '[data-action="repair"]');
  await page.waitForFunction(() => window.__shootoutMetrics?.phase === "won");
}

let browser;
const measurements = [];

try {
  browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  await mkdir(captureDir, { recursive: true });
  await waitForPreview();

  for (const [orientation, viewport] of [
    ["portrait", { width: 390, height: 844 }],
    ["landscape", { width: 844, height: 390 }],
  ]) {
    for (const renderer of ["canvas", "pixi"]) {
      const context = await browser.newContext({
        viewport,
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      await page.goto(baseUrl, { waitUntil: "networkidle" });
      assert.equal(await page.title(), "Cel Shift · Renderer shootout");
      assert.equal(await page.locator("#disabled-notice").isVisible(), false);
      assert.equal(await page.locator("#compare-panel").isVisible(), true);

      if (renderer === "pixi") {
        await tap(page, '[data-renderer="pixi"]');
        await page.waitForFunction(() =>
          window.__shootoutMetrics?.renderer === "pixi" &&
          window.__shootoutMetrics?.startupMs > 0
        );
      } else {
        await page.waitForFunction(() => window.__shootoutMetrics?.startupMs > 0);
      }

      await playRoute(page, "foot");
      await page.screenshot({
        path: path.join(captureDir, `celshift-${renderer}-${orientation}-won.png`),
        fullPage: true,
      });
      const metrics = await page.evaluate(() => ({
        ...window.__shootoutMetrics,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        touchEnabled: "ontouchstart" in window,
        documentWidth: document.documentElement.scrollWidth,
        documentHeight: document.documentElement.scrollHeight,
      }));
      assert.equal(metrics.renderer, renderer);
      assert.equal(metrics.phase, "won");
      assert.ok(metrics.startupMs > 0);
      assert.ok(metrics.javascriptBytes > 0);
      assert.ok(metrics.averageRenderMs > 0);
      assert.ok(metrics.touchEnabled);
      assert.ok(metrics.documentWidth <= viewport.width, `${renderer} ${orientation} overflows horizontally`);
      assert.ok(metrics.documentHeight <= viewport.height, `${renderer} ${orientation} overflows vertically`);
      measurements.push({ renderer, orientation, route: "foot", ...metrics });

      await tap(page, '[data-action="again"]');
      await page.waitForFunction(() => window.__shootoutMetrics?.phase === "route");
      await tap(page, '[data-action="cart"]');
      for (let step = 0; step < 6; step += 1) await tap(page, '[data-action="advance"]');
      await page.waitForFunction(() => window.__shootoutMetrics?.phase === "repair");
      await tap(page, '[data-action="repair"]');
      await page.waitForFunction(() => window.__shootoutMetrics?.phase === "won");
      assert.deepEqual(pageErrors, []);

      await tap(page, "#reset-button");
      await page.waitForFunction(() => window.__shootoutMetrics?.phase === "start");
      assert.equal(await page.locator("#control-deck").isVisible(), false);
      await context.close();
      console.log(`PASS ${renderer} ${orientation}: touch start, foot win, retry/cart win, reset`);
    }
  }

  await writeFile(path.join(captureDir, "metrics.json"), JSON.stringify({
    environment: {
      browser: "Chromium headless",
      rendererBackend: "SwiftShader software WebGL",
      realDevice: false,
      livePages: false,
      touchEmulation: true,
    },
    runs: measurements,
  }, null, 2));
} finally {
  await browser?.close();
  preview.kill("SIGTERM");
}
