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

`npm run build` writes a GitHub Pages-compatible site rooted at `/midcreek-hero-2/`. Pull requests validate both the disabled build and the enabled preview build without publishing either. The repository owner can run **Validate renderer shootout** with `enable_preview` checked to create a downloadable static preview artifact that expires after seven days.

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
