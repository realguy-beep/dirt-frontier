HELLOOOO GUYSSS!!!!!!!!(IDK TUMLOG DEKHOGE KI NAI YE )
# Dirt Frontier

A 3D off-road driving game that runs in your browser (Three.js + a custom rigid-body vehicle physics engine).

## How to play
Download or clone this repo, then double-click `index.html` (Chrome / Edge / Firefox). An internet connection is needed the first time so the page can load three.js and the fonts from a CDN.

If it runs slowly: pick **Performance** (or **Low-end PC** for older laptops / Intel graphics) in the menu, plug the laptop in, turn off the browser's energy/battery saver (it caps games at 30 fps), and on a laptop with a separate GPU set the browser to "High performance" in Windows Settings → System → Display → Graphics. The game also lowers its render resolution automatically when the GPU can't keep up.

## Controls
| Key | Action |
|---|---|
| W / ↑ | Throttle |
| S / ↓ | Brake, then reverse |
| A D / ← → | Steer |
| Space | Handbrake (slide / drift) |
| Shift | Nitro |
| In the air: W/S, A/D, Q/E | Flip, spin, barrel roll |
| R | Flip upright |
| T | Back to checkpoint |
| C | Change camera (chase / far / hood / cinematic) |
| M | Mute · Esc: pause · H: hide help · F: FPS counter |

Gamepads work too: RT throttle, LT brake, left stick steer, A handbrake, X nitro.

## Content
- **5 vehicles:** Trailhawk 4x4, Goliath monster truck (4-wheel steering), Sandviper dune buggy (RWD), Rally Raider (AWD), Ironhide 6x6. Each has its own handling and six paint colours.
- **5 maps:** Pine Valley (forest and lake), Amber Dunes (desert), Frostpeak Pass (snow and ice, falling snow), Redstone Canyon (sunset mesas), Moonlit Dunes (night, headlights).
- **2 modes:** Free Roam with stunt scoring (air time, flips, rolls, spins), and Checkpoint Rush, a timed lap through 10 gates. Best times are saved per map and vehicle.

## Files
- `js/physics.js`: vehicle physics (raycast suspension, tyre friction circle, anti-roll bars, hull collisions, water, air control)
- `js/terrain.js`: procedural heightfield, carved trail, props, obstacle collisions
- `js/vehicles.js`: vehicle stats and procedural 3D models
- `js/maps.js`: biome definitions
- `js/effects.js`: sky, particles, tyre tracks, snow
- `js/audio.js`: synthesised engine, tyre and wind sound
- `js/game.js`: game loop, cameras, HUD, menus, modes
