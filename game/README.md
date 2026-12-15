# Cel Shift

Serve this folder as a static site. From the repository root:

```sh
python3 -m http.server 4176 --bind 127.0.0.1 --directory game
```

Open http://127.0.0.1:4176/. Switch crew with the name button. Tap the red alarm or choose **Go to rack**, then take the foot route or cart ramp. Read the clue and pick a tool for each step. For example, close the valve before fitting a seal. Restore cooling, clear a hot aisle, restore power and activate remote fire suppression.

Use the menu or Escape to pause, resume or switch modes. Use the speaker to enable audio cues and the percentage between the zoom controls to reset the view. Tab and Enter operate every action. The game follows the system reduced-motion setting.

The magnifier enters inspection mode. Tap a rack face or use Previous and Next (left/right arrows) to move along the row. The outlined cabinet and pop-up meters show the selected rack. Read the four gauges from top to bottom: power, coolant, thermal margin and network. Return or Escape goes back to the current call.

Select **Tour** while inspecting a rack to visit the crew entrance, cooling plant and perimeter. Use the same navigation controls. Reset zoom to 100% to fit all station equipment between the controls. The tour does not spend shift energy.

## Challenge

Finish six shuffled calls with 32 energy. Walking costs 2 for a light kit and 6 for a heavy kit. Taking the cart costs 3 for either load, but you can only use it twice. Each correct tool costs 1 and each mistake costs 2. The final action can use the last unit. The menu remembers your best remaining energy on this browser when storage is available.

Run `node --test tests/shift.test.mjs` from the repository root for shift rules and recovery tests.

`hall.mjs` draws the equipment once on an offscreen canvas. `world.mjs` moves the camera over it and draws the crew and live fault. `motion.mjs` maps the route and work progress to joint positions. `crew.mjs` and `technician.mjs` draw the cart and the technician around a boot-level origin. All the drawings are original paths; the 37 concept PNGs stay outside the site.
