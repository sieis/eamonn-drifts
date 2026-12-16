# Eamonn Drifts

A cozy browser racing game about drifting. One track, one car, and the joy of holding a long slide through a corner and catching a boost pad on the way out.

This repo starts as a small prototype. The goal is to find out if the drift feels good before building anything else. Levels, cars and upgrades come later.

## Vision

Racing games usually reward precision. This one rewards style. Drifting charges your speed, boost spots on the track cash it in, and a clean lap feels like a dance more than a fight. The world is a hand-painted miniature, small enough to take in at a glance and pretty enough to want to lap again.

## Core loop

1. **Drive** into a corner.
2. **Drift** by turning hard while braking or holding the drift key. The longer and tighter the slide, the more drift charge you build.
3. **Release** the drift to convert charge into a short burst of speed.
4. **Hit boost spots** on the track for extra speed. Some sit on the racing line, some reward a risky drift to reach.
5. **Finish the lap**, beat your best time, try again.

Everything in the prototype exists to test whether this loop is fun.

## Prototype scope

Keep it small enough to build fast and change often.

**In**
- One short closed-loop track (30 to 45 seconds per lap)
- One car with arcade handling: grip while driving straight, slide while drifting
- Drift charge meter and release boost
- Boost pads placed on the track
- Lap timer, best lap, and a 3-lap race
- Off-track surfaces (grass, dirt) that slow the car
- Restart key for quick retries
- Runs in a desktop browser with no install

**Out (for now)**
- Opponents or AI racers
- Multiple tracks, cars, or upgrades
- Menus beyond a start screen and results screen
- Online features, saving, accounts
- Mobile and gamepad support
- Final art and audio (placeholder shapes and sounds are fine)

**Questions the prototype should answer**
- Does drifting feel controllable and satisfying?
- Is the drift boost worth the risk compared to driving clean?
- Are boost pads fun to aim for, or just speed strips?
- Does the isometric camera make corners readable at speed?

## Controls

| Action | Keys |
| --- | --- |
| Accelerate | W / Up |
| Brake / Reverse | S / Down |
| Steer | A, D / Left, Right |
| Drift | Space (hold while turning) |
| Restart race | R |
| Pause | Esc |

Controls are a first pass and will change once we feel them.

## Art direction

Hand-drawn isometric 2.5D, like a storybook illustration of a tiny world.

- **Look:** soft watercolor textures with delicate ink outlines
- **Palette:** muted pastels; warm creams, sage greens, dusty blues, faded terracotta
- **World:** tile-based landscape built from isometric pieces (road, grass, dirt, water, trees, fences, cottages)
- **Vegetation:** organic and a little uneven, nothing perfectly symmetrical
- **Light:** gentle directional shadows from a single, consistent sun angle
- **Mood:** whimsical miniature, cozy over aggressive
- **Effects:** drift trails as soft paint strokes, boost pads as glowing painted glyphs, dust puffs instead of smoke

The prototype can use flat placeholder shapes in this palette. The camera angle and tile grid should match the final style from day one, so art can drop in later without reworking the track.

## Tech approach

- Plain browser game: HTML canvas with JavaScript or TypeScript
- Isometric rendering over a 2D top-down physics model (simpler math, same feel)
- Track defined as tile data, so new layouts are cheap to make
- Handling values (grip, drift angle, charge rate, boost strength) kept in one config file for quick tuning

Framework choice is open until we start building. Keep dependencies light.

## Roadmap

Rough order. Each step starts only once the one before it feels right.

1. **Prototype:** one track, one car, drifting and boost pads (this repo's first milestone)
2. **Feel pass:** tune handling, add screen shake, sound, and particle feedback
3. **Art pass:** replace placeholders with watercolor tiles and a hand-drawn car
4. **Tracks:** two or three more layouts with distinct themes (village, forest, seaside)
5. **Cars:** a few cars with different weight, grip, and drift style
6. **Upgrades:** spend lap rewards on tires, engine, and boost capacity
7. **Challenge:** ghost replays of your best lap, then AI racers
8. **Reach:** gamepad and touch controls

## Running locally

No build step. Open `index.html` in a browser, or serve the folder (`npx serve .`) and visit the page.

Netlify deploys the repo root as-is (see `netlify.toml`).

## Code map

| File | What lives there |
| --- | --- |
| `src/config.js` | Every handling, drift, boost and surface value. Start tuning here. |
| `src/track.js` | Track layout: centerline points, pad spots, pond, cottages, tree density |
| `src/render.js` | Isometric projection, painted ground, trees, cottages, car, pads |
| `src/game.js` | Input, car physics, laps, effects, HUD |

`window.game` is exposed in the console for live poking (e.g. `TUNING.maxSpeed = 7`).
