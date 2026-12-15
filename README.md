# Cel Shift · renderer shootout

A touch-first, one-incident technology comparison for a small isometric data-hall repair game. It uses one simulation, scene description, HUD and control layout with separately loaded native Canvas 2D and PixiJS/WebGL renderers.

The renderer shootout is **off by default**. The pull-request and default builds contain a disabled notice, not a playable prototype. To run it locally:

```sh
npm ci
VITE_ENABLE_SHOOTOUT=true npm run dev -- --host 0.0.0.0
```

The Pixi renderer is loaded only after selecting it. The game has touch controls for starting a shift, choosing the short foot route or longer cart ramp, advancing to the rack, sealing the leak, restarting and selecting a renderer. Keyboard input is not required.

## Static build

`npm run build` writes a GitHub Pages-compatible site rooted at `/midcreek-hero-2/`. Pull requests validate both the disabled build and the enabled preview build without publishing either. A repository owner can explicitly dispatch **Validate renderer shootout** with `enable_preview` checked to create a seven-day downloadable static preview artifact. The separate Pages workflow is manual-only, owner-gated and requires an explicit `deploy` opt-in; it has not been run, and Pages settings are not changed.

## Visual reference and provenance

The room geometry, technician, coolant leak, palette, shadows and control-panel styling are original runtime drawings guided by the Cel Shift concept artwork in [PR #1](https://github.com/ridermw/midcreek-hero-2/pull/1), especially `artwork/cel-shift/key-art/04-diamond-bright.png`. The original PNGs are design references, not runtime assets, and are not bundled in the game. Their source is `midcreek-concept/themes/cel-shift/masters`.

## Comparison notes

The on-screen readout reports selected-renderer startup time, average paint duration and JavaScript transfer size. The shared scene is painted on interaction and static rack geometry is cached between state changes; the readout is not a continuous-animation FPS benchmark. Measurements are local-browser observations, not device-independent benchmarks. CI validates logic and both builds; a Pages deployment and real-device measurements remain separate checks.
