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
| C | Change camera (chase / far / hood / cinematic / driver seat / drone; drag to look around the cabin. Drone: WASD fly, E/Q up/down, Shift fast, drag to look, the car waits) |
| M | Mute · Esc: pause · H: hide help · F: FPS counter |
| Z (hold) | Let air out of the tyres (for mud, sand, snow bogs) |
| V (hold) | Pump the tyres back up |
| B | Change radio station |
| N | Next song |
| X | Drop the current delivery job (Expedition) |

Gamepads work too: RT throttle, LT brake, left stick steer, A handbrake, X nitro, D-pad down/up tyre pressure.

## Content
- **7 vehicles:** Trailhawk 4x4, Goliath monster truck (4-wheel steering), Sandviper dune buggy (RWD), Rally Raider (AWD), Ironhide 6x6, Highway Hauler (a hand-painted lorry with a wooden cargo bed, horns and tassels) and Pebble (a round bubble rover on fat balloon tyres). Each has its own handling, six paint colours and a driver you can see through the windows, who looks into turns and works the wheel.
- **8 big maps (about 1.5 km across) + Random World:** Pine Valley (forest and lake), Amber Dunes (desert), Frostpeak Pass (snow and ice, falling snow), Redstone Canyon (sunset mesas), Moonlit Dunes (night, headlights), Autumn Highlands (fall forest, river), Ashfall Badlands (volcano, lava pools), Granite Crags (packed with round boulders, sharp shards, blocky slabs and spires; the trail threads a stone forest of tall pillars, squeezes through a narrow rock gorge, and crosses pale granite slabs, with extra-rocky stretches). Every map mixes round, sharp and slab rocks. **Random World** generates brand-new terrain, biome and sun position from a random seed; click it again for another world.
- **Speed blur:** the screen edges blur as you pass about 65 km/h.
- **3 modes:**
  - **Free Roam:** stunt scoring (air time, flips, rolls, spins).
  - **Checkpoint Rush:** a timed lap through 10 gates. Best times are saved per map and vehicle. Pick a rival car under the mode buttons to race an AI driver (or none to race the clock); beating it pays +150 credits.
  - **Expedition:** open-world deliveries. Stop inside a teal outpost ring to take a job, then haul the cargo to another outpost. Fragile cargo loses value when you crash or land hard, and arriving fast earns a bonus. Find the purple viewpoints on hilltops for extra credits.
- **Bridges:** wooden plank bridges (steel ones in the desert, canyon, snow, moon and volcano biomes) carry the trail over rivers, lakes, lava and deep gaps. Most maps have a few; some Random Worlds have none.
- **Look:** a soft, painterly open-world style: smooth, big rolling hills on every map (dunes, snow, canyon and volcano included), lush grass that sways in the wind and flattens under your tyres, fluffy round trees, mossy boulders, layered hazy hills on the horizon, puffy clouds and a warm colour grade. Switch to *Realistic look* under Graphics for cracked, banded rock, dusty paintwork, sunlight glowing through leaves, clear lakes with mirror reflections and rippling light on the bed, contact shadows, sun shafts, low-lying dust and glowing lights and nitro (Performance skips reflections and contact shadows; Low-end PC keeps only the surface detail). Grass is drawn on Quality and Performance; Low-end PC skips it.
- **Cozy countryside:** a campfire camp at the start, cottages with smoking chimneys and windows that glow at night, wooden fences and signposts along the trail, hay bales, wildflower meadows, butterflies, bird flocks overhead and fireflies after dark. Birdsong, a soft breeze and night crickets play quietly under everything and dip when the radio is on. Warm, rounded menus and a gentler chase camera.
- **Random trails and landmarks:** every map plans its own trail loop: off-centre and lumpy rather than a circle, routed between random waypoints with a terrain-aware pathfinder so it follows the contours, skirts lakes and avoids doubling back on itself. Each map also has its own landmarks that the trail passes: a fire lookout tower and a lake jetty in Pine Valley, a sandstone arch you drive through and a palm oasis in Amber Dunes, an alpine hut and a radio mast in Frostpeak Pass, a rock arch and a windpump in Redstone Canyon, a lantern-lit observatory and an arch in Moonlit Dunes, a windmill with turning sails and a stone circle in Autumn Highlands, a ruined watchtower and smoking vents in Ashfall Badlands. Click the selected map again for a brand-new trail (best times are kept per trail).
- **Detailed cars, inside and under:** every vehicle has a real cabin: dashboard with backlit speedo and rev counter whose needles move, warning lamps, radio screen, air vents, glovebox and grab handle, a centre console with gear stick, 4WD lever, handbrake and cup holders, padded seats with headrests, seat belts or race harnesses, door cards, pedals, a rear-view mirror, a roll cage in the rally car, camping gear in the back of the Trailhawk and a marigold garland in the lorry. Underneath: frame rails, oil sump, gearbox, transfer case, skid plate, fuel tank, exhaust and muffler, plus axles, diffs, coil springs, shocks, tie rods and driveshafts that move with the suspension. Door shut lines, handles, fuel caps and tow hooks outside. Press C until "Driver seat cam" to sit inside.
- **Bogs and tyre pressure:** every map has bog patches (mud, soft sand, deep snow, clay or ash) on the trail and off-road. At normal pressure (32 psi) you sink and get stuck; hold Z to air down to about 11 psi for more grip and less sinking, then hold V to pump back up, because soft tyres handle badly and drag on hard ground.
- **Garage:** credits from deliveries, viewpoints, races and stunts buy Engine, Tyres and Nitro upgrades (3 levels each).
- **Radio:** Maestro FM (classical: Beethoven, Grieg, Pachelbel, Petzold, Mozart), Highway Dhaba FM (original desi truck-route music: dhol bhangra, tumbi, harmonium, bansuri, tabla), Bassline 101 (bass / EDM), Trailside Lo-Fi, and **My Music**, which plays songs or whole folders you pick from your own PC. My Music songs are saved in the browser, so they're still there next time (shuffle and remove buttons included). All built-in music is synthesised in the browser.

## Files
- `js/physics.js`: vehicle physics (raycast suspension, tyre friction circle, anti-roll bars, hull collisions, water, air control)
- `js/rival.js`: AI rival driver for Checkpoint Rush
- `js/terrain.js`: procedural heightfield, painterly ground shader, carved trail, bridges, trees and rocks, horizon hills, obstacle collisions
- `js/vehicles.js`: vehicle stats, procedural 3D models and drivers
- `js/maps.js`: biome definitions
- `js/effects.js`: sky, particles, tyre tracks, snow
- `js/look.js`: stylised colour grade, clouds and the GPU-placed grass
- `js/realism.js`: the realistic look (surface, water and paint shaders; reflections, ambient occlusion, bloom, sun shafts, haze)
- `js/interior.js`: cabin kit (dash, gauges, console, seats, belts, cage, cargo) and the moving underside
- `js/landmarks.js`: per-map landmarks, where they go and how they are built
- `js/cozy.js`: campsite, cottages, fences, signposts, hay bales, butterflies, birds and fireflies
- `js/audio.js`: synthesised engine, tyre and wind sound
- `js/radio.js`: radio stations, music synthesiser, your own songs
- `js/expedition.js`: Expedition mode (outposts, deliveries, viewpoints)
- `js/game.js`: game loop, cameras, HUD, menus, modes
