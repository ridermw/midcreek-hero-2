# Midcreek Hero 2: Cel Shift — Agent Instructions

## Quick Orientation

- **Stack:** Vanilla ES modules (`.mjs`), Three.js `0.184.0` (WebGL 2 3D hall), PixiJS `8.15.0` (opt-in renderer shootout), Vite `6.4.6`, Node built-in test runner (`node --test`).
- **Commands:**
  - `npm test` — unit, simulation, and renderer tests (must stay green before any commit).
  - `npm run bake:light` — regenerates baked lightmaps (`game/floor-light.bin`, `game/hall-light.bin`). Re-run whenever hall geometry, openings, or fixed luminaires change.
  - `npm run build` — production Vite build to `dist/`.
  - `npm run build:offline` — single-file offline build at `dist/Cel-Shift.html` (run last; `build` and `build:preview` overwrite `dist/`).
- **Branches & PRs:** `main` is protected (`Protect main`: squash-merge only, required `copilot-verdict` check). Always work in an isolated branch/worktree. Never push or open/poll PRs inside a long build session — hand PR shepherding off to a separate lightweight session (or use `gh event listen` / `game-lab wait-pr` instead of `sleep` polling loops).
- **Deterministic harness (`game-lab`):** When `game-lab` is available on `PATH`, use `game-lab run`, `game-lab diff`, `game-lab audio`, `game-lab score`, `game-lab keep`, `game-lab prune`, and `game-lab pack` (keeping working artifacts under `.game-lab/`, which is gitignored) instead of writing ad-hoc Playwright capture, pixel-diff, timing, or pruning scripts.

## Core `game/` Module Map (avoid re-reading unrelated files)

- **Entry & UI:** `main.mjs` (orchestrator/loop), `index.html`, `panel.css`, `probe-panel.mjs`, `watch.mjs`
- **Hall, Architecture & Lighting:** `stage.mjs` (scene setup), `architecture.mjs`, `ceiling.mjs`, `hall.mjs`, `facility.mjs`, `rack-row.mjs`, `dressing.mjs`, `radiance.mjs`, `lighting-layout.mjs`, `bounce.mjs`, `surfaces.mjs`, `inserts.mjs`, `faceplates.mjs`, `floor-light.bin`, `hall-light.bin`
- **Crew, Motion & Controls:** `rig.mjs` (large procedural 3D technician module — read only the functions you need), `crew.mjs`, `technician.mjs`, `motion.mjs`, `patrol.mjs`, `drive.mjs`, `handset.mjs`, `tools.mjs`
- **Gameplay, Incidents & Physics:** `shift.mjs`, `service.mjs`, `incidents.mjs`, `jet.mjs`, `plume.mjs`, `ripples.mjs`, `tracks.mjs`, `thermal.mjs`, `imager.mjs`, `grid.mjs`, `drill.mjs`, `switchboard.mjs`, `substation.mjs`, `weather.mjs`, `storm.mjs`, `world.mjs`
- **Camera, Replay & Audio:** `lens.mjs`, `visor.mjs`, `playback.mjs`, `capture.mjs`, `reel.mjs`, `audio.mjs` (large Web Audio synthesizer — read targeted ranges), `returns.mjs`
- **Concept references:** `artwork/cel-shift/` (do not bundle raw PNGs into `dist/`).

## Efficiency & Context Guardrails (Mandatory for Long Runs)

1. **No generic skill reloads in builders:** Do **not** invoke generic gamedev skills (`threejs-*`, `create-game-assets`, `animation-system`, `audio-design`, `game-feel`, `performance-optimization`, etc.) inside scoped builder subagents. Follow this file and the dispatch prompt only.
2. **Keep images out of the parent context:**
   - Capture inspection screenshots as **JPEG (`q=85`, `<=1280px` wide)** or stitched **2×2 / 3×2 contact sheets** — avoid full-resolution DPR-2 PNGs for intermediate checks.
   - Delegate visual inspection to **short-lived reviewer subagents** that return concise structured text findings so raw image payloads do not accumulate in the parent orchestrator's context.
3. **Rolling capture retention (`files/lab/`):** Preserve `baseline`, `best` (best-known working build), and the **last 2 candidate rounds**. Aim to keep captures under ~2 GB. After scoring, list any older raw `.png`, `.mp4`, and `.webm` files proposed for removal and their total size. Ask for approval before deleting anything. Without approval, keep the files.
4. **Right-sized parallel builders:**
   - Assign **1–2 explicit files per builder** (*"ONLY edit your named modules; no commits or pushes"*).
   - Include the exact exported API signatures the builder needs in the dispatch prompt so it does not re-read `main.mjs` or `rig.mjs`.
   - Scope each builder task to **10–15 minutes** to limit blast radius from transient upstream `500` errors.

## Review Council & Stopping Rules

- **Fresh cross-model reviewers every round:** Spawn **fresh** `rubber-duck` subagents each round (do not reuse reviewer threads past 2 rounds — reused contexts anchor on identical scores). Never fabricate 10/10 scores or hide weaknesses behind heavy bloom, fog, darkness, motion blur, or film grain.
- **Play and measure, don't just read code:** Every candidate must pass `npm test`, a headless browser run across identical fixed camera views, and a frame-time check (`<= 16.7 ms` median active play on local desktop). Revert or discard any experiment that regresses tests or frame time.
- **Audio honesty:** Note explicitly when audio was verified via decoded waveform/onset metrics rather than by ear.
- **Hard stop rule:** Stop after **3 council rounds** (or earlier if median council score improves by **< 0.5** across 2 consecutive rounds), deliver a clean offline build + before/after comparison, and pause for human playtesting.
