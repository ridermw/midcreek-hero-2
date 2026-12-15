# Cel Shift

Serve this folder as a static site. From the repository root:

```sh
python3 -m http.server 4176 --bind 127.0.0.1 --directory game
```

Open http://127.0.0.1:4176/. Switch crew with the name button. Tap the red alarm or choose **Go to rack**. Read the clue and pick a tool for each step. For example, close the valve before fitting a seal. Restore cooling, clear a hot aisle, restore power and activate remote fire suppression. Use the percentage between the zoom controls to return to the original view.

Run `node --test tests/shift.test.mjs` from the repository root for shift rules and recovery tests.

`hall.mjs` draws the equipment once on an offscreen canvas. `world.mjs` moves the camera over it and draws the crew and live fault. `crew.mjs` poses the technician around a boot-level origin. All the drawings are original paths; the 37 concept PNGs stay outside the site.
