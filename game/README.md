# Cel Shift

Serve this folder as a static site. From the repository root:

```sh
python3 -m http.server 4176 --bind 127.0.0.1 --directory game
```

Open http://127.0.0.1:4176/. Tap the red alarm or choose **Go to rack**. When the technician arrives, choose **Fit seal**. The same button keeps keyboard focus throughout the shift. Use the percentage between the zoom controls to return to the original view.

`hall.mjs` draws the equipment once on an offscreen canvas. `world.mjs` moves the camera over it and draws the crew and live fault. `crew.mjs` poses the technician around a boot-level origin. All the drawings are original paths; the 37 concept PNGs stay outside the site.
