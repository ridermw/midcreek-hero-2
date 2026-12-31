# Cel Shift field guide

[Play in the browser](https://ridermw.github.io/midcreek-hero-2/) or run `npm ci` and `npm run dev` from the repository root. Open the printed `/midcreek-hero-2/` URL. Vite resolves the modules and worker; serving the source folder with a plain file server will not do that. For a single file, run `npm run build:offline` and open `dist/Cel-Shift.html` directly.

## The Long Aisle

You start as Jo with Max nearby. Nothing counts down in **Explore**. Go wherever you like. In the menu, choose the technician for a new shift; the other person becomes your coworker. **Resume** keeps the live shift. Choosing **Explore**, **Practice** or **The Shortest Shift** starts fresh.

Click the canvas once to look around. That click never walks or uses a tool. Walk to the hissing B07 coupling. The red wheel turns under your hand, and the needle and spray follow it. Drag right to turn, or use separate taps. Release, look around, or leave the rack; the valve doesn't unwind. With the flow stopped, compare collar play with **0.5 mm**: above the limit means a loose clamp, otherwise look inside the seal. Choose the part, then seat it with a downward drag or tap. There is no timing window. These are fictional fixtures, not maintenance instructions.

| Action | Long Aisle controls |
| --- | --- |
| Move | `WASD`, up/down or the thumb pad. Shift for brisk travel; the menu also has a Brisk walk switch. Moving cancels an assisted approach, not completed work. |
| Look | Captured mouse, drag, left/right, `Q` down and `E` up. Adjust sensitivity and invert Y in the menu. Escape releases the mouse before backing out. Click again to recapture. Choose **Drag look** to decline capture. |
| Camera | Wheel, `+`/`−` or the two touch buttons move the camera in/out. `H` swaps Visor with the previous boom distance. A wall only shortens the available distance. Browser zoom remains available. |
| Work | Click while captured, tap a displayed verb, press its number, or `Space` for the first one. Select a loose lead and then its matching number **and symbol** at A12; no button needs to stay held. A wrong socket leaves the lead loose. |
| Instruments | `T` toggles Trace, `L` the lamp. `R` faces the pin or nearby work. Trace never costs a mark in the Long Aisle. |
| Travel | `M` opens the map. Select a destination to pin the service side. **Walk there** or `G` follows a walkable route. With a cart, use **Guide cart**, then walk from the parking spot. `O` is overhead Command: click the floor to walk, pan with WASD or drag, zoom with the wheel, `R` centers, `Esc` returns. |
| Partner | `V` or **Radio** opens the orders. `Y` delegates, `C` checks, `K` brings the cart, `N` asks for help, `P` shows one step, `J` takes work back, `F` reports status. Pin a call to send the other technician there without following. Moving with an open radio does not change the displayed assignment. **With me**, **Cancel order**, **Bring a spare**, exchanges and returns are on the radio. |
| Cart | Approach its handle. `Space` or **Take cart** takes it; **Park cart** or `Space` brakes. Either person can push the one cart. The narrow break in A and D near the west end is for people, not wheels. |
| Pause | **Menu** or Escape after leaving the active control. Local storage is optional. Mute from the speaker; separate effects and workshop music levels are in the menu. Captions work without audio. Local radio speech is optional only on browsers offering a local English voice. |

**Practice** starts at the selected symptom. The radio offers a hint, demonstration or takeover. After a demonstration, try the next step or repeat the demonstrated step on eligible fixtures. At G08 one person braces and the other slides. Choose **I'll support** on the radio to swap roles before joining. Parts rest on the trolley shelf while your hands are occupied. Stepping away leaves the tray on its guides. Come back to continue. At B05, act only at the remote EXIT panel.

**The Shortest Shift** starts with the entire work board. Walk out with WASD or close it, choose your own order, and revisit the map as often as you like. The yellow latch needs catching and seating; the cable panel needs four links. For the two red calls, take an HDD and PSU from Storage. Carry two items or load up to four on the cart. If both hands are full, stage a matching spare before removing the failure. In either order, seat the new part and send the failed HDD to DBD or the failed PSU to green recycling. Service can come back before the ticket closes. A wrong return leaves the part in your hand. Ask the other person to fetch, swap nearby and take returns.

Finishing wins. The recap compares both technicians' travel with one feasible route, **not** the shortest possible solution. At most 112%, 130% and 150% of par earn +3, +2 and +1 respectively. Elapsed time is informational. Use **Trails** for the two paths or **Replay deal** for identical starting conditions. The record is separate from the original energy and calibration records.

## Original shifts

Choose **Classic Practice** or **Energy Challenge** in the menu, or launch `?legacy` to use the original control scheme below. `?guided` starts the original assisted travel mode. `F` is Floor here, not crew status. `C` and `V` keep their scenario functions. In Echo and Heat hunt, `T` controls the acoustic and infrared views.

Turn on the speaker for sound. Choose Jo or Max, select **Dispatch** and **On foot**, then walk to B07. Press `R` to face the objective and `Space` to work when close. Close the valve before fitting the seal. Watch the pressure needle drop and the last of the water hit the tiles. Try the same repair with **Visor** (`H`) and **Manual tools** enabled in the pause menu.

The four Practice calls cover cooling, airflow, power and remote suppression. Fire routes use the outer aisle to reach the exit console, not the burning rack. Practice has unlimited retries. **New shift** replaces the current run; **Resume** does not.

### Original controls

| Action | Controls |
| --- | --- |
| Dispatch or select an action | Tap the button, press its number (`1` to `4`), or use Tab and Enter. |
| Pause or return | Menu or Escape. Escape backs out of Command, inspection, Floor, replay or a dialog first. |
| Inspect or tour | Magnifier, then tap a rack or use Left and Right. **Tour** visits the entrance, cooling plant and perimeter. Neither costs energy. |
| Walk (3D) | Click the floor on desktop, use WASD or the pad, even before dispatch. Drag to look or use Left/Right to turn and Q/E to tilt. `L` toggles the lamp. Walk away between tools to leave the fixture without losing a completed step. |
| Command (desktop, on foot) | Click your technician or press `O` for an overhead view. A mint ring marks the selected technician. Click a tile or rack to walk there; a gold ring marks the destination. WASD or dragging pans the camera independently. Scroll to zoom, press `R` to recenter, or `Esc` to stop and return to direct control. |
| Field cart | Face the handle and press `Space` to take it. Steer into the mint parking area, brake with `Space`, then approach the fixture on foot. |
| Change the view | `H` switches between shoulder and Visor on the move. `M` opens the map, instruments and zoom controls. For automatic routes, enable **Guided travel** before starting a new Practice or Challenge. |
| Trace | `T` highlights systems. Inspect the active fault with Trace on for a diagnosis at the cost of that call's direct mark. |
| Floor (3D) | `F` enters and leaves the aisle. Move with WASD or the pad. Drag to look, use Left/Right to turn and Q/E to tilt. `L` switches the lamp. Sample the alarm to widen its Challenge lock band without spending a mark. |
| Timed repair | Pick the tool, then press Lock or Space when the marker reaches the mint band. Or grab the moving tool's ring to take over by hand for this call. Turn the valve clockwise; reverse to reset your grip without reopening the line. Auto hands the work back. To operate the suppression plunger by hand, take over at isolation or enable Manual tools first. |
| Manual repair | Drag the projected grip in the indicated direction, or hold the action button or Space. Release in the mint band. Let go early to regrip. Enter on the tool button advances in steps. Auto finishes without a lock. |
| Untimed repair | Select **Setpoint** before each tool and choose a value using the clue. Untimed is automatic with reduced motion. |

Travel and repairs animate by default, even if your device requests reduced motion. Turn on **Menu → Repair controls → Reduce motion** to skip those animations. The game remembers this choice when your browser allows local storage. For animations without a timing challenge, turn on **Untimed** alone.

For a mouse-only approach, select **Dispatch → On foot**, click the technician, then click the alarm marker. Once the marker turns mint, click it again or select **Repair**. Walking up to a rack never starts work by itself.

## Marks and diagnostics

Each call earns one mark for correct choices without Trace assistance, plus one for calibrating both steps. Any setpoint puts the Challenge result in **Setpoints**, separate from **Timed**. Local records are optional; a blocked storage API does not prevent play.

**Energy Challenge** gives you 32 energy and two cart charges for six shuffled calls. Walking costs 2 for a light kit and 6 for a heavy one. A cart ride costs 3, a correct tool 1 and a mistake 2. Only the last correct step can spend the final unit. Save cart rides for heavy kits. If a route or another mistake risks exhausting the reserve, **Borrow** covers the shortfall before commitment. A run using relief never writes to the ranked records.

Read the measurements, not the button positions. After isolation, collar play over 0.5 mm indicates a loose clamp; otherwise replace the seal. A filter drop over 100 Pa calls for a new filter; otherwise clear the vent. Use the feed with voltage. For setpoints, match the logged pressure or live supply, set the inlet 4 degrees below cutoff, and use zero for an isolated bus.

**Heat hunt** hides the alarm. Send a pulse through four cabinets, then compare the same tray across the row. Select a cabinet by tapping it or using the arrows. `T` switches the infrared and visible views. The graph shows the response over time and the text gives the measured change. Tag the cabinet matching the clue and perform the repair. A wrong tag costs the direct mark; repeating the sweep does not.

## Field shifts (3D)

**Echo shift:** Place a receiver with `Space`, walk at least 1.6 m along the row, then place the second. Compare the rings, approach the cabinet at their intersection and face it to verify. `T` toggles the waves. The meter works without sound.

**Cascade:** Three faults share a clock. Select water, heat or cell with `Z`, `X` or `C`. The valve stops the leak, the seal restores cooling, and the fan cools the room but draws charge. Use `V` to shed or restore load, even mid-repair. Untimed play advances the plant on travel and tool use instead of wall time.

**Relay:** In Cascade, record yourself repairing B07. Swap technicians and fix B09 and B03 alongside your first performance. Retrying the second pass preserves that recording. You control the load on this pass.

**Squall:** Toggle before solo or Relay. Utility power cuts at 9 plant seconds and returns at 23. Try shedding load first, then B07, B09 and B03. Check the map for the forecast under both loads. The cell recharges only with B09 and the grid online.

## Power scenarios

- **Black start** is real-time practice with no grade. Isolate the two lines that did not return exactly one echo. Start the generator, cool the hall, then stage the banks or spend reserve on the bypass. Watch inrush, not just steady demand. Return to the main bus and sync at 480 V and 60 Hz. Three trips end either grid mode.
- **Grid drill** runs on commands, not wall time. Each second costs one point for each dark bank. Each percentage point below the scenario's reserve target at sync costs one more. Lower is better. Peak hour, Cold aisle, Heat wave and Low cell each have their own par.
- **Storm watch** has three cuts. The wheel bridges each loss of utility power before the battery takes over. Coast, cool all banks or shed one. Keep the inlet below 40 degrees Celsius, avoid an empty cell and deliver at least 80% of service. The score weights service 80% and final battery charge 20%. A+ means the best attainable score for this forecast. **Plan** rehearses orders without dispatching them; opening it moves this forecast and retries to the Planned record. Start a new storm for Solo. Fast-forward stops at the next order or result.

## Replay and compatibility

Open **Menu → Replay** to revisit up to 18 seconds. Scrub or play at quarter, half or full speed. In direct play, **Auto cut** (`D`) picks shots from your recorded actions. Tap or move the pointer to reveal the controls. `C` returns to manual cycling: Follow, Trackside, Cutaway, Visor, Detail and, in Relay, Crew and Lead cam. **Back** resumes the live shift.

Save a PNG or, on compatible browsers, choose **Make clip** and save the MP4 or WebM. Clips start at the playhead (or rewind at the end) and last up to 18 real seconds. Select 1× to fit the full take. Enable sound before replay for synthesized game audio where supported. The game does not capture the microphone, browser chrome or desktop. Pausing or seeking ends a take; leaving replay cancels an unfinished one.

WebGL2 draws the 3D hall. The [illustrated Canvas version](https://ridermw.github.io/midcreek-hero-2/?classic) is also available with `?classic` and takes over if WebGL is unavailable. The shift rules and control buttons still work; free movement, first-person views and direct 3D grips require WebGL. These are fictional game mechanics, not facility operating procedures.

## Renderer notes

`aisle-layout.mjs` supplies addresses, collision boxes, light rails, service positions and routes to both actors. `long-aisle.mjs`, `fieldwork.mjs` and `field-route.mjs` manage the shared shift, transaction rules and reference deal. `field-controls.mjs` and `main.mjs` coordinate input. The original `shift.mjs`, `grid.mjs`, `drill.mjs`, `storm.mjs` and `thermal.mjs` rules remain separate. `stage.mjs` assembles the shared 3D scene; `world.mjs` draws the illustrated fallback. The Long Aisle requires WebGL2; the original illustrated game remains playable without it.

### Sources and reproduction

The district, storage, fixture and marker art is original procedural work in `district*.mjs` and `field-fixtures.mjs`, using the existing Cel Shift fabrication, return faces, materials and local concept references. No concept or facility photographs are shipped. `rig.mjs` uses phase-fit movement derived from Quaternius Universal Animation Library (CC0 1.0, [source](https://quaternius.com/packs/universalanimationlibrary.html)), via the owner's `bevy-concept-world/assets/characters/quaternius/UAL1_Standard.glb`. The technician GLBs from `dc-technician-godot/assets/` were studied, not bundled. Run `node scripts/measure-motion.mjs` for the rig, add `--field` for integrated contacts, or pass local GLB filenames for clip diagnostics.

`audio.mjs` and `workshop/sound.mjs` combine synthesized machinery with licensed original MidCreek workshop audio. See [recording sources, omitted tracks and rebuild](workshop/SOURCES.txt), [manifest](workshop/provenance.json), and **Workshop credits** in the game. The two synchronized layers are not `game_ok`. No microphone, external audio server or network speech service is needed.

`node scripts/measure-aisle.mjs` prints the connected area on a common 5 cm raster. Pass an existing output directory for scaled SVG maps. The original gross figure reconstructs a wall envelope from the standing limits plus 40 cm on each edge, not the decorative floor plane. The conservative new ratio excludes the storage room.

The lighting combines a baked diffuse probe volume and per-row floor visibility with real-time shadows, local light sources and planar reflections. Floating-point framebuffer support enables the additional screen-space and volume passes. Run `npm run bake:light` when changing the shared light layout or bake geometry, and commit both regenerated files (`game/hall-light.bin` and `game/floor-light.bin`). The committed data is sufficient for ordinary builds. Run `npm test` for the simulation and renderer checks.

After building offline, run `NODE_PATH="$HOME/.cache/game-lab/node_modules" CHROME_CHANNEL=chrome node --test tests/*.browser.mjs` for direct control, touch, camera, legacy repair and native audio regressions. The tests use game-lab's Playwright installation. Omit `CHROME_CHANNEL` to use Playwright's Chromium.
