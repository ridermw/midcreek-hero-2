# Midcreek Hero 2: Cel Shift

[Play Cel Shift](https://ridermw.github.io/midcreek-hero-2/) · [Field guide](game/README.md) · [Illustrated version](https://ridermw.github.io/midcreek-hero-2/?classic)

Dispatch Jo or Max through a data hall, walk the aisles or switch to the technician's helmet camera. Repair four systems in Practice, budget two cart charges across six Challenge calls, or hunt for a hidden fault with an infrared probe. The shift menu also includes Black start, Grid drill and Storm watch.

![The B07 coolant call before and after the 3D rebuild, followed by the live helmet camera and Storm watch](artwork/after-hours.webp)

These are in-game captures. Top: the original illustrated hall and the new 3D dispatch view. Bottom: working the valve in Visor and keeping the hall online during a storm.

## Cloud build and playthrough

The full build, asset bake, mobile touch playthrough and downloadable offline build run in GitHub Actions on a clean Linux runner. No local laptop, GUI editor, physical phone or hardware GPU is required. The source scene, reference artwork, light-bake script and generated light data are in this repository. CI regenerates the light data and verifies it matches the committed files.

The reproducible CLI sequence is:

```sh
npm ci
npm run bake:light
npm test
npm run build:preview
npm run build
npm run build:offline
npx playwright install --with-deps chromium
npm run test:browser
```

`npm run test:browser` serves the production-path build and plays all four Practice calls using touch taps in Chromium at 390×844 portrait and 844×390 landscape. It tests the WebGL2 hall under SwiftShader software rendering and the illustrated `?classic` Canvas variant, follows both foot and cart routes, repairs the systems, wins, retries and starts a fresh shift. It also opens the single-file offline build and completes a touch-only run. CI captures each variant and records browser, renderer, startup, JavaScript transfer, viewport and touch-mode details under `artifacts/captures/`. Captures distinguish SwiftShader/emulated touch from real hardware; WebKit, physical-device and live Pages checks remain separate evidence.

The **Validate Cel Shift** workflow uploads the offline HTML as the playable `cel-shift-offline` artifact and uploads browser captures separately, each retained for seven days. The repository owner can also dispatch it with `enable_preview` checked to run the same full cloud validation on a selected branch and produce the separate renderer-preview artifact. The manual owner-gated Pages workflow remains an opt-in publish path; CI validation does not deploy or change Pages settings.

```sh
npm ci
npm run dev
```

Open the local `/midcreek-hero-2/` URL printed by Vite. WebGL2 enables the 3D hall. Add `?classic` for Canvas, also used automatically if WebGL fails. Run `npm test` for game and renderer comparison tests.

For an offline copy run `npm run build:offline` and open `dist/Cel-Shift.html` directly. The **Validate Cel Shift** workflow also attaches `cel-shift-offline` to successful PR and main builds for seven days. Unzip it before opening the game.

## Cel Shift renderer shootout

A touch-first, one-incident technology comparison for a small isometric data-hall repair game. It uses one simulation, scene description, HUD and control layout with separately loaded native Canvas 2D and PixiJS/WebGL renderers.

The renderer shootout is **off by default**. To run the comparison instead of the game:

```sh
npm ci
VITE_ENABLE_SHOOTOUT=true npm run dev -- --host 0.0.0.0
```

The Pixi renderer is loaded only after selecting it. The game has touch controls for starting a shift, choosing the short foot route or longer cart ramp, advancing to the rack, sealing the leak, restarting and selecting a renderer. Keyboard input is not required.

## Static build

`npm run build && npm run preview` serves the regular production build locally. Use the printed `/midcreek-hero-2/` path. No separate asset server is needed.

`npm run build` writes the game to `dist/` for `/midcreek-hero-2/`. `npm run build:preview` writes the opt-in renderer comparison instead. Both replace the contents of `dist/`, so build the offline copy last. Pull requests validate both builds without publishing either. The repository owner can run **Validate Cel Shift** with `enable_preview` checked to create a downloadable comparison artifact that expires after seven days.

## Comparison notes

The readout reports startup time, average paint duration, and total JavaScript
payload for the selected renderer. Canvas counts the shared startup scripts.
Pixi counts the same scripts plus the scripts it loads on demand. The game
paints on interaction. Both renderers reuse the static drawing until the fault
status changes or the viewport resizes.
The readout does not measure continuous-animation frames per second.
Measurements apply to the local browser, not to all devices.

## Cel Shift artwork

![Cel Shift key art](artwork/cel-shift/key-art/04-diamond-bright.png)

[Cel Shift concept references](artwork/cel-shift/) cover technicians, animation,
equipment, data hall layouts, faults, lighting, and the game interface. The
original PNG files come from `midcreek-concept/themes/cel-shift/masters`.
The shootout uses original runtime drawings based on these references. It does
not bundle the PNG files.

## Contributing to `main`

The `Protect main` ruleset blocks direct pushes, force pushes, and deletion of
`main`. Nobody can bypass it. To merge a change:

1. Open a pull request into `main`.
2. Wait for Copilot. GitHub requests a Copilot review after each push.
3. Wait for the required `copilot-verdict` status to pass. It passes only when
   the latest Copilot review of the current head commit is a formal approval or
   an "Approval recommended" overview. A new push resets it.
4. Resolve all review conversations and update the branch if it is behind `main`.
5. Merge with **Squash and merge**. This is the only enabled merge method.

The **Copilot verdict** workflow sets this status. It runs from `main` after each
push and every 5 minutes for all open PRs. To recheck at once, open **Actions**,
select **Copilot verdict**, and select **Run workflow**.

## GitHub Pages

To publish the regular site, run **Publish GitHub Pages from gh-pages**
(`.github/workflows/pages-release.yml`) by hand. Pushes do not publish.

1. Run `npm run build` and commit the resulting `dist/index.html` and `dist/assets/` at the root of `gh-pages`. Include the worker and 3D scene chunks, not the opt-in shootout.
2. Open **Actions**, select **Publish GitHub Pages from gh-pages**, and select
   **Run workflow**.

The workflow stops without deploying if `gh-pages` has no `index.html`.

To publish the experimental shootout instead, the repository owner can run
**Publish Cel Shift preview to Pages** (`.github/workflows/pages.yml`) with
`deploy` checked. This publishes the enabled preview to the same Pages site.
