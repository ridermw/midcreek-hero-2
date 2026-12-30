# Cel Shift field guide

[Play in the browser](https://ridermw.github.io/midcreek-hero-2/) or run `npm ci` and `npm run dev` from the repository root. Open the printed `/midcreek-hero-2/` URL. Vite resolves the modules and worker; serving the source folder with a plain file server will not do that. For a single file, run `npm run build:offline` and open `dist/Cel-Shift.html` directly.

## First call

Turn on the speaker for sound. Choose Jo or Max, tap the red alarm or **Go to rack**, and pick **On foot**. At B07, close the valve before fitting the seal. Watch the pressure needle drop and the last of the water hit the tiles. Try the same repair with **Visor** (`H`) and **Manual tools** enabled in the pause menu.

The four Practice calls cover cooling, airflow, power and remote suppression. Fire routes use the outer aisle to reach the exit console, not the burning rack. Practice has unlimited retries. **New shift** replaces the current run; **Resume** does not.

### Owner build: walk the shift

Run `OWNER_TECHNICIAN=1 npm run dev` or `OWNER_TECHNICIAN=1 npm run build:offline`. The build flag defaults to off. It is not a URL setting or an access control. The 3D canvas reports `data-control="technician"` in direct Practice and Challenge. For automatic travel, select **Guided travel** in the menu and start a new shift. Other modes and Canvas use the original controls.

Walk with WASD or the pad before or after dispatch. Drag or use Left/Right to turn. Use Q/E to tilt. Shift-drag to orbit in third person. C or the zoom percentage recenters the camera. H switches to the helmet. Floor (F) still sends the other technician to survey the hall.

Try **Listen** with sound on. Follow the pulse along the front of the row. Walk past the fault to sample both sides and widen the lock band. Turn back, select **Dispatch**, then **On foot**. A **Cart kit** requires a stop at the parked cart. Face it and press R to collect the powered kit. Follow the bearing to the cabinet or the remote fire console. Turn toward the work point and step close. Press R or **Engage**. Walk away between steps to disengage. Re-engage without paying for the route again.

At B07, select **Manual tools** beside the tool choices or in the menu. Turn the valve grip and watch the pressure fall. Wait for **Valve closed**. Press the seal down between the two guides. The percentage shows how far the seal has moved into the coupling. Alternatively, hold Space for each tool. Release on mint. Select **Quick tools** at the fitting to return to timed locks. Earn one mark for correct tools without Trace and one for both locks.

With the leak ahead, listen for the high spray hiss. Turn your back to hear more of the low pipe sound. The cabinet muffles the leak from the rear aisle. Closing the valve stops both sounds. Use the **Listen** direction display without sound.

## Controls

| Action | Controls |
| --- | --- |
| Dispatch or select an action | Tap the button, press its number (`1` to `4`), or use Tab and Enter. |
| Pause or return | Menu or Escape. Escape backs out of inspection, Floor, replay or a dialog first. |
| Inspect or tour | Magnifier, then tap a rack or use Left and Right. **Tour** visits the entrance, cooling plant and perimeter. Neither costs energy. |
| Change the view | Drag to orbit, use the zoom buttons or wheel, and tap the percentage to recenter. |
| Trace | `T` highlights systems. Inspect the active fault with Trace on for a diagnosis at the cost of that call's direct mark. |
| Floor (3D) | `F` enters and leaves the aisle. Move with WASD or the pad. Drag to look, use Left/Right to turn and Q/E to tilt. `L` switches the lamp. Sample the alarm to widen its Challenge lock band without spending a mark. |
| Visor (3D) | `H` toggles the technician's helmet view. The technician follows the selected route. Use Floor instead to walk freely. |
| Timed repair | Pick the tool, then press Lock or Space when the marker reaches the mint band. The step completes even if you miss. |
| Manual repair | Drag the projected grip in the indicated direction, or hold the action button or Space. Release in the mint band. Let go early to regrip. Enter on the tool button advances in steps. Auto finishes without a lock. |
| Untimed repair | Select **Setpoint** before each tool and choose a value using the clue. Untimed is automatic with system reduced motion. |

## Marks and diagnostics

Each call earns one mark for correct choices without Trace assistance, plus one for calibrating both steps. Any setpoint puts the Challenge result in **Setpoints**, separate from **Timed**. Local records are optional; a blocked storage API does not prevent play.

**Challenge** gives you 32 energy and two cart charges for six shuffled calls. Walking costs 2 for a light kit and 6 for a heavy one. A cart ride costs 3, a correct tool 1 and a mistake 2. Only the last correct step can spend the final unit. Save cart rides for heavy kits.

Read the measurements, not the button positions. After isolation, collar play over 0.5 mm indicates a loose clamp; otherwise replace the seal. A filter drop over 100 Pa calls for a new filter; otherwise clear the vent. Use the feed with voltage. For setpoints, match the logged pressure or live supply, set the inlet 4 degrees below cutoff, and use zero for an isolated bus.

**Heat hunt** hides the alarm. Send a pulse through four cabinets, then compare the same tray across the row. Select a cabinet by tapping it or using the arrows. `T` switches the infrared and visible views. The graph shows the response over time and the text gives the measured change. Tag the cabinet matching the clue and perform the repair. A wrong tag costs the direct mark; repeating the sweep does not.

## Power scenarios

- **Black start** is real-time practice with no grade. Isolate the two lines that did not return exactly one echo. Start the generator, cool the hall, then stage the banks or spend reserve on the bypass. Watch inrush, not just steady demand. Return to the main bus and sync at 480 V and 60 Hz. Three trips end either grid mode.
- **Grid drill** runs on commands, not wall time. Each second costs one point for each dark bank. Each percentage point below the scenario's reserve target at sync costs one more. Lower is better. Peak hour, Cold aisle, Heat wave and Low cell each have their own par.
- **Storm watch** has three cuts. The wheel bridges each loss of utility power before the battery takes over. Coast, cool all banks or shed one. Keep the inlet below 40 degrees Celsius, avoid an empty cell and deliver at least 80% of service. The score weights service 80% and final battery charge 20%. A+ means the best attainable score for this forecast. **Plan** rehearses orders without dispatching them; opening it moves this forecast and retries to the Planned record. Start a new storm for Solo. Fast-forward stops at the next order or result.

## Replay and compatibility

Open the menu and select **Replay** to review up to 18 seconds. Scrub or play at quarter, half or full speed. In 3D, `C` cycles Follow, Trackside, Cutaway and Visor. **Back** resumes the live shift. Save a PNG or, on compatible browsers, **Make clip** and save the MP4 or WebM. Clips start at the playhead (or rewind at the end) and last up to 18 real seconds. Enable sound before replay for synthesized game audio where supported. The game does not capture the microphone, browser chrome or desktop. Leaving replay cancels an unfinished take.

WebGL2 draws the 3D hall. The [illustrated Canvas version](https://ridermw.github.io/midcreek-hero-2/?classic) is also available with `?classic` and takes over if WebGL is unavailable. The shift rules and control buttons still work; free movement, first-person views and direct 3D grips require WebGL. These are fictional game mechanics, not facility operating procedures.

## Renderer notes

`shift.mjs`, `grid.mjs`, `drill.mjs`, `storm.mjs` and `thermal.mjs` own the gameplay rules. `main.mjs` handles input and coordinates the renderers. `stage.mjs` assembles original procedural geometry and materials; `world.mjs` draws the illustrated fallback. `audio.mjs` synthesizes the game mix. No reference photography or external sound libraries are loaded at runtime.

The lighting combines a baked diffuse probe volume and per-row floor visibility with real-time shadows, local light sources and planar reflections. Floating-point framebuffer support enables the additional screen-space and volume passes. Run `npm run bake:light` when changing the shared light layout or bake geometry, and commit both regenerated files (`game/hall-light.bin` and `game/floor-light.bin`). The committed data is sufficient for ordinary builds. Run `npm test` for the simulation and renderer checks.
