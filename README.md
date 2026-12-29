# midcreek-hero-2
The hero evolved

## Cel Shift renderer shootout

A touch-first, one-incident technology comparison for a small isometric data-hall repair game. It uses one simulation, scene description, HUD and control layout with separately loaded native Canvas 2D and PixiJS/WebGL renderers.

The renderer shootout is **off by default**. The default build contains a disabled notice, not a playable prototype. To run it locally:

```sh
npm ci
VITE_ENABLE_SHOOTOUT=true npm run dev -- --host 0.0.0.0
```

The Pixi renderer is loaded only after selecting it. The game has touch controls for starting a shift, choosing the short foot route or longer cart ramp, advancing to the rack, sealing the leak, restarting and selecting a renderer. Keyboard input is not required.

## Static build

`npm run build` writes a GitHub Pages-compatible site rooted at `/midcreek-hero-2/`. Pull requests validate the disabled build, enabled preview build and browser playthrough without publishing either. A repository owner can dispatch **Validate renderer shootout** with `enable_preview` checked to create a seven-day downloadable static preview artifact. Pull-request and owner-preview artifacts contain the playable `dist/` site plus browser captures and measurements. The separate Pages workflow is manual-only, owner-gated and requires an explicit `deploy` opt-in; it has not been run, and Pages settings are not changed.

## Reproducible cloud test loop

The project is fully sourced in this repository: gameplay and its vector scene are code, the Cel Shift concept art is checked in as design reference, and `package-lock.json` pins the build and browser-test dependencies. The scene uses code-drawn assets, so no GUI editor or image-conversion step is required. The build, test and preview need no backend or hardware GPU. From a clean Linux checkout, reproduce the CI build and touch run with:

```sh
npm ci
npm test
npm run build
npm run build:preview
npx playwright install --with-deps chromium
npm run test:browser
```

The browser test serves the preview build at the production subpath, then uses headless Chromium with SwiftShader software WebGL and emulated touch at 390×844 portrait and 844×390 landscape. For both Canvas and Pixi it taps through start, the short foot route, repair, retry on the longer cart route, and reset; it checks for page errors and overflow, saves one winning screenshot per renderer/orientation, and writes the run conditions and renderer readouts to `artifacts/captures/metrics.json`. These are repeatable software-emulation results, not physical-device, hardware-GPU, WebKit, or live Pages evidence.

GitHub Actions runs this same browser script on pull requests and uploads the playable preview build and captures as a seven-day artifact. To create a manual owner-only build artifact without deployment, dispatch **Validate renderer shootout** with `enable_preview` checked, then download `cel-shift-shootout-preview` from that workflow run. To publish, the separate **Publish Cel Shift preview to Pages** workflow requires the repository owner to opt in with `deploy` checked.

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

1. Commit the site files, including `index.html`, to `gh-pages`.
2. Open **Actions**, select **Publish GitHub Pages from gh-pages**, and select
   **Run workflow**.

The workflow stops without deploying if `gh-pages` has no `index.html`.

To publish the experimental shootout instead, the repository owner can run
**Publish Cel Shift preview to Pages** (`.github/workflows/pages.yml`) with
`deploy` checked. This publishes the enabled preview to the same Pages site.
