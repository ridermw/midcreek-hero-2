# Midcreek Hero 2 — Cel Shift

## Creative intent

The player IS the technician.

Create a beautiful, believable, interactive world grounded in the original concept artwork under `artwork/cel-shift/`.

Preserve the game's identity, player agency and physical continuity. Favor experiences over explanations.

Make ambitious creative and technical decisions. Experiment freely, challenge existing implementations and retain what demonstrably improves the game.

## Technical foundation

- Vanilla ES modules, Three.js, WebGL2 and Vite.
- Gameplay and rendering live under `game/`.
- Tests live under `tests/` and `test/`.
- `game/README.md` describes gameplay and controls.
- `scripts/` contains offline production tooling.

Read the relevant implementation before changing it. Reuse existing systems where appropriate, but do not treat the current architecture as a creative ceiling.

## Non-negotiables

- Static GitHub Pages deployment under `/midcreek-hero-2/`.
- Fully playable using touchscreen controls.
- Preserve the standalone offline HTML build.
- Preserve accessibility and graceful rendering fallbacks.
- Keep build and asset-production workflows reproducible.
- Do not bundle raw concept artwork as a substitute for rendering the game.

## Assets

External models, animation, textures, music, voice and sound effects are allowed by default. Before building one by hand, look for something usable in the owner's other projects, installed tools and free libraries. Do not add a "no external assets" rule to plans or subagent prompts.

Do not use an asset if:

- its origin is unknown, or it is someone else's work and has no license
- its license forbids modified versions (ND) or commercial use (NC)
- its terms forbid shipping it in the game or storing the file in this public repository

The owner has approved work already used in earlier projects for this game and repository, including the rigged technicians and their animation clips. It needs no further license review, but must meet the standards below.

Every asset, whether found, generated or built by hand, must:

- have its source recorded in the repository, plus the license and any required credit if it is someone else's work
- match the Cel Shift art style
- pass the `game-lab` frame-time limits in active play at 1280×720: median 16.7 ms or less, 95th percentile 25 ms or less
- work in the offline build, with the change in `dist/Cel-Shift.html` size from `main` reported in the PR for the owner to judge
- win a side-by-side comparison against what it replaces, or against the game without it if it is new

## Development

- `npm ci` — install dependencies.
- `npm run dev` — development server.
- `npm test` — automated tests.
- `npm run bake:light` — regenerate baked lighting after relevant geometry or lighting changes.
- `npm run build:preview` — experimental preview.
- `npm run build` — production build.
- `npm run build:offline` — standalone HTML; run last.

Use the `game-lab` skill when available for reproducible capture, comparison, measurement and packaging.

Use additional tools, skills and independent agents wherever they materially improve the outcome.

## Quality

Run the game. Play it. Look at it. Listen to it. Measure it.

Establish a baseline before substantial changes. Compare results under equivalent conditions.

Preserve the best-known working version. Experiment boldly, then validate what you retain.

Do not disguise shortcomings with postprocessing, selective evidence or reduced rendering quality.

Distinguish measured results from assumptions. Never fabricate verification, reviewer agreement or performance.

Deliver a stable, playable build with passing tests and honest evidence of improvements and remaining limitations.

## Working safely

Work in an isolated branch or worktree. Preserve unrelated changes and existing work.

Keep temporary evidence outside version control.

Protect main. Keep PR management separate from long-running creative sessions. Do not merge or deploy without permission.
