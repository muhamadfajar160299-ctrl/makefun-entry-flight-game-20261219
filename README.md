# Solstice Reef — Volcanic Archipelago Flight

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/muhamadfajar160299-ctrl/makefun-entry-flight-game-20261219/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/muhamadfajar160299-ctrl/makefun-entry-flight-game-20261219/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

A 3D flight game over a volcanic archipelago at golden hour, built for the
[make.fun best flight game competition](https://make.fun/c/best-flight-game-20261219-1200).

Thread the ember rings around Mt Ember, drop cargo on the caldera shelf at
midday, then bring her home to Runway 09 at dusk. Three flyable airframes
(prop tourer, jet trainer, bush plane), a lift/drag/stall flight model with
ground effect, lit instruments (attitude ball, compass tape, reef chart,
speed/altitude tapes), procedural WebAudio engine and wind, and a fully
procedural world: volcano with a glowing caldera, reef shallows with shore
foam and sun glitter, jungle, a harbour village, a lighthouse and boats.

## Play

Serve the `game/` folder with any static HTTP server and open `index.html`
in desktop Chrome. No network requests; everything is in the repository.

- **Mouse** steers, **W/S** pitch, **A/D** roll, **Q/E** rudder
- **Shift/Ctrl** throttle, **F** flaps, **G** gear, **Space** drop cargo
- **C** camera (chase / cockpit / orbit), **P** pause, **R** respawn

## Layout

- `game/` — the static game (hand-written WebGL2 engine, no libraries)
- `screenshots/` — renders of the game itself
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`

MIT licensed. More competitions at [make.fun](https://make.fun).
