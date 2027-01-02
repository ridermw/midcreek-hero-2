# Midcreek Hero 2: Cel Shift

[Play Cel Shift](https://ridermw.github.io/midcreek-hero-2/) · [Field guide](game/README.md) · [Illustrated version](https://ridermw.github.io/midcreek-hero-2/?classic)

**The Long Aisle** opens in Explore. Click to look, walk past B07 or give your coworker the job with `Y`. Roll the wheel into the technician's Visor. Open `M` for the service faces, stockroom and cart. In **The Shortest Shift**, work in parallel, combine returns, and meet at the shared tray. The six calls can be finished in any order.

The shift menu also retains the original timed Practice and Energy Challenge, Heat hunt, Echo, Cascade, Relay, Black start, Grid drill and Storm watch. Use `?legacy` for the original 3D launch or `?classic` for the illustrated game.

![The B07 coolant call before and after the 3D rebuild, followed by the live helmet camera and Storm watch](artwork/after-hours.webp)

These are in-game captures. Top: the original illustrated hall and the new 3D dispatch view. Bottom: working the valve in Visor and keeping the hall online during a storm.

## Cloud build and playthrough

The full build, asset bake, mobile touch playthrough and downloadable offline build run in GitHub Actions on a clean Linux runner. No local laptop, GUI editor, physical phone or hardware GPU is required. The source scene, reference artwork, light-bake script and generated light data are in this repository. CI regenerates the light data and verifies it matches the committed files.

The reproducible CLI sequence is:

```sh
npm ci
npm run bake:light
git diff --exit-code -- game/hall-light.bin game/floor-light.bin
npm test
node --test .github/scripts/copilot-verdict.test.mjs
npm run build:preview
npm run build
npm run build:offline
npx playwright install --with-deps chromium
npm run test:browser
```

`npm run test:browser` serves the production build at `/midcreek-hero-2/` and uses only touch taps in Chromium at 390×844 portrait and 844×390 landscape. WebGL2 runs start in Explore, enter Long Aisle Practice, walk to B07 from the map, turn the valve and seat the seal. Both WebGL2 and illustrated `?classic` Canvas then complete all four Classic Practice calls, win, retry and start fresh. Portrait takes the foot route; landscape starts by cart. The offline portrait run repeats the WebGL2 sequence from `file://` with networking disabled.

CI uses pinned Playwright. For sim-lab, `SIM_LAB_PLAYWRIGHT_PATH` can point to its Playwright Core module and `CHROME_CHANNEL` selects an installed browser channel. Screenshots and metrics are written to `artifacts/captures/`. SwiftShader and emulated touch are not hardware, WebKit or live Pages evidence. JavaScript transfer sizes apply only to HTTP runs.

**Validate Cel Shift** uploads `cel-shift-offline` and `cel-shift-mobile-captures` for seven days. The owner can dispatch it with `enable_preview` checked to run full validation and produce the separate renderer-preview artifact. Only successful validation on a push to `main` can trigger automatic Pages deployment.

## Local development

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

The `Protect main` ruleset requires pull requests and blocks force pushes and
deletion of `main`. To merge a change:

1. Open a pull request into `main`.
2. Wait for Copilot. GitHub requests a Copilot review after each push.
3. Wait for `copilot-verdict`. Only the latest Copilot review of the exact head
   commit counts. An approval, "Approval recommended", or an explicit "No open
   issues" or "No new issues" verdict passes. A new push needs a new review.
4. Resolve all review conversations and update the branch if it is behind `main`.
5. Merge with **Squash and merge**. This is the only enabled merge method.

A blue "Needs a closer look" or "Requires a closer look" review passes only
with an explicit clean summary. Open findings, requests for changes, dismissed
reviews and unrecognized verdicts still block. Human comments do not override
the check. The workflow links each clean advisory in a separate follow-up
issue. Closing the issue is respected. Issue filing failures do not block a PR.
The workflow retries on later runs, including for recently closed PRs.

**Copilot review events** watches for the head review for up to ten minutes
after a PR opens or changes. It has read-only access and never checks out code.
**Copilot verdict** runs from `main` when that watch starts and finishes, and
reads the current reviews for every open PR. A five-minute schedule catches
late, edited or dismissed reviews; GitHub can delay scheduled runs.
To refresh manually, select **Actions → Copilot verdict → Run workflow**
on `main`. Run the policy tests with `node --test .github/scripts/copilot-verdict.test.mjs`.

## GitHub Pages

After a merge to `main`, **Validate Cel Shift** automatically publishes the
production game to [GitHub Pages](https://ridermw.github.io/midcreek-hero-2/).
It captures the production build before creating the separate offline file
and deploys only after validation succeeds. Pull requests and preview builds
do not trigger this deployment. Automatic and manual releases share a queue
so a late validation cannot displace a waiting release. When its turn comes,
an automatic release skips deployment if `main` has moved.

Check the **deploy** job in [Validate Cel Shift](https://github.com/ridermw/midcreek-hero-2/actions/workflows/validate.yml).
It compares the live `index.html` with the build's SHA-256 digest. This checks
the release, not gameplay. Refresh an existing tab to pick up the new version.

**Manual recovery:** Automatic releases do not update the `gh-pages` branch.
To restore a known snapshot, check its `index.html` and `assets/` first,
then run **Publish GitHub Pages from gh-pages** (`.github/workflows/pages-release.yml`).
This replaces the live game until the next deployment.

To publish the experimental shootout instead, the repository owner can run
**Publish Cel Shift preview to Pages** (`.github/workflows/pages.yml`) with
`deploy` checked. This publishes the enabled preview to the same Pages site.
