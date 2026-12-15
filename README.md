# midcreek-hero-2
The hero evolved

## Cel Shift artwork

![Cel Shift key art](artwork/cel-shift/key-art/04-diamond-bright.png)

[Cel Shift concept references](artwork/cel-shift/) cover technicians, animation,
equipment, data hall layouts, faults, lighting, and the game interface. The
original PNG files come from `midcreek-concept/themes/cel-shift/masters`.
These images are design references, not game assets.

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

The site publishes from the `gh-pages` branch only when someone starts the
**Publish GitHub Pages from gh-pages** workflow
(`.github/workflows/pages-release.yml`) by hand. Pushes do not publish.

1. Commit the site files, including `index.html`, to `gh-pages`.
2. Open **Actions**, select **Publish GitHub Pages from gh-pages**, and select
   **Run workflow**.

The workflow stops without deploying if `gh-pages` has no `index.html`.
