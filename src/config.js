// All handling and race values live here. Tweak, save, refresh.
// Distances are in tiles, time in seconds, angles in radians.
const TUNING = {
  laps: 3,
  countdown: 3,

  // Driving
  maxSpeed: 6,          // top speed on road
  reverseMax: 2.5,
  accel: 7,
  brake: 14,
  coastDrag: 2,       // slowdown with no pedal
  steerSpeed: 2.7,      // turn rate at full steering
  steerRefSpeed: 2.2,     // below this speed steering is weaker
  grip: 12,             // how fast velocity follows the nose (higher = tighter)

  // Drifting (hold Space while steering)
  drift: {
    minSpeed: 3,        // must be this fast to start a drift
    grip: 7,            // lower = more slide
    turnRate: 1.9,      // base turn rate while drifting
    tightMult: 1.5,     // steering into the drift
    wideMult: 0.5,      // steering out of the drift
    slipAngle: 0.45,    // how far the body swings out (visual)
    speedLoss: 0.45,     // speed lost per second while drifting
    chargeRate: 0.55,   // charge gained per second
    maxCharge: 1.1,
    tiers: [0.3, 0.65, 1.0],     // charge needed for tier 1, 2, 3
    boostSpeed: [7.2, 7.9, 8.6],
    boostTime: [0.5, 0.8, 1.1],
  },

  // Boost pads
  pad: { speed: 8.6, time: 1.0, radius: 0.85 },
  boostAccel: 16,
  overspeedDrag: 2.2,     // how fast extra speed bleeds off after a boost

  // Surfaces: speed = top speed multiplier, drag = overspeed bleed, grip, charge = drift charge multiplier
  surfaces: {
    road:  { speed: 1.0,  drag: 1, grip: 1.0, charge: 1.0 },
    dirt:  { speed: 0.78, drag: 2, grip: 0.8, charge: 0.8 },
    grass: { speed: 0.55, drag: 3, grip: 0.7, charge: 0.5 },
    water: { speed: 0.32, drag: 5, grip: 0.5, charge: 0.0 },
  },

  // Camera
  zoom: 1.15,
  lookAhead: 0.35,
};
