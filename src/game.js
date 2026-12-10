// Game loop, input, car physics, race state, HUD.
(() => {
  const T = TUNING;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const track = buildTrack(TRACK);
  const art = buildArt(track);

  // ---------- Input ----------
  const keys = {};
  const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    if (!keys[e.code]) onPress(e.code);
    keys[e.code] = true;
  });
  addEventListener('keyup', (e) => { keys[e.code] = false; });
  canvas.addEventListener('pointerdown', () => {
    window.focus();
    if (game.state === 'title' || game.state === 'results') reset('countdown');
  });
  addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    if (game.state === 'race') game.paused = true;
  });

  function readInput() {
    if (game.autopilot) return game.autopilot(game);
    const k = keys;
    return {
      up: !!(k.KeyW || k.ArrowUp),
      down: !!(k.KeyS || k.ArrowDown),
      steer: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0),
      drift: !!k.Space,
    };
  }

  function onPress(code) {
    if (code === 'KeyR') return reset('countdown');
    if (code === 'Escape' && game.state === 'race') { game.paused = !game.paused; return; }
    if ((code === 'Enter' || code === 'Space') && (game.state === 'title' || game.state === 'results')) reset('countdown');
  }

  // ---------- State ----------
  const game = {
    state: 'title', paused: false, time: 0, autopilot: null,
    track, best: null, car: null, race: null, particles: [], cam: null,
  };
  window.game = game; // handy for console tuning and tests

  function newCar() {
    const i = 4;
    const angle = Math.atan2(track.tys[i], track.txs[i]);
    return {
      x: track.xs[i], y: track.ys[i], angle, slip: 0, slipTarget: 0,
      speed: 0, vx: 0, vy: 0, hop: 0, hopV: 0,
      drifting: false, driftDir: 0, charge: 0,
      boost: 0, boostSpeed: 0, boostTier: 0,
      idx: i, prevIdx: i, surface: 'road', padCool: new Map(), wheels: null,
    };
  }

  function reset(state) {
    game.state = state;
    game.paused = false;
    game.car = newCar();
    game.race = { t: 0, countdown: T.countdown, lap: 1, lapStart: 0, laps: [], cp: 0 };
    game.particles = [];
    art.sg.save(); art.sg.setTransform(1, 0, 0, 1, 0, 0);
    art.sg.clearRect(0, 0, art.skids.width, art.skids.height); art.sg.restore();
    const [cx, cy] = iso(game.car.x, game.car.y);
    game.cam = { x: cx, y: cy };
  }
  reset('title');

  // ---------- Physics ----------
  function step(dt) {
    const c = game.car, race = game.race;
    let inp = { up: false, down: false, steer: 0, drift: false };
    if (game.state === 'countdown') {
      race.countdown -= dt;
      if (race.countdown <= 0) { game.state = 'race'; race.t = 0; }
    } else if (game.state === 'race') {
      inp = readInput();
      race.t += dt;
    } else if (game.state === 'results') {
      inp = { up: false, down: false, steer: 0, drift: false };
    } else return; // title: frozen

    const surf = track.surfaceAt(c.x, c.y, c.idx);
    c.prevIdx = c.idx; c.idx = surf.i; c.surface = surf.type;
    const S = T.surfaces[surf.type];
    const D = T.drift;

    // drift start / end
    if (!c.drifting && inp.drift && inp.steer !== 0 && c.speed > D.minSpeed) {
      c.drifting = true; c.driftDir = Math.sign(inp.steer); c.charge = 0; c.hopV = 2.2;
    }
    if (c.drifting && (!inp.drift || c.speed < D.minSpeed * 0.6)) endDrift(c, !inp.drift);

    // steering
    if (c.drifting) {
      const rel = inp.steer * c.driftDir; // 1 = tighten, -1 = widen
      const mult = rel > 0 ? D.tightMult : rel < 0 ? D.wideMult : 1;
      c.angle += c.driftDir * D.turnRate * mult * dt;
      c.slipTarget = c.driftDir * (D.slipAngle + rel * 0.15);
      c.charge = Math.min(D.maxCharge, c.charge + dt * D.chargeRate * (rel > 0 ? 1.4 : rel < 0 ? 0.7 : 1) * S.charge);
      c.speed -= D.speedLoss * dt;
    } else {
      const amt = Math.min(1, Math.abs(c.speed) / T.steerRefSpeed);
      c.angle += inp.steer * T.steerSpeed * amt * Math.sign(c.speed || 1) * dt;
      c.slipTarget = inp.steer * 0.08 * amt;
    }
    c.slip += (c.slipTarget - c.slip) * Math.min(1, dt * 10);

    // speed
    let top = T.maxSpeed * S.speed;
    if (c.boost > 0) {
      c.boost -= dt;
      top = Math.max(top, c.boostSpeed * (surf.type === 'road' ? 1 : 0.8));
      c.speed = Math.min(top, c.speed + T.boostAccel * dt);
    }
    if (inp.up) {
      if (c.speed < top) c.speed = Math.min(top, c.speed + T.accel * dt * (1 - 0.6 * Math.max(0, c.speed) / top));
    } else if (inp.down) {
      if (c.speed > 0.05) c.speed = Math.max(0, c.speed - T.brake * dt);
      else c.speed = Math.max(-T.reverseMax, c.speed - T.accel * 0.5 * dt);
    } else {
      c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), T.coastDrag * dt);
    }
    if (c.speed > top) c.speed = Math.max(top, c.speed - ((c.speed - top) * S.drag + T.overspeedDrag) * dt);

    // velocity chases the nose; low grip = slide
    const g = (c.drifting ? D.grip : T.grip) * S.grip;
    const k = Math.min(1, g * dt);
    c.vx += (Math.cos(c.angle) * c.speed - c.vx) * k;
    c.vy += (Math.sin(c.angle) * c.speed - c.vy) * k;
    c.x += c.vx * dt; c.y += c.vy * dt;

    // little hop when a drift starts
    c.hopV -= 30 * dt; c.hop = Math.max(0, c.hop + c.hopV * dt);
    if (c.hop === 0) c.hopV = 0;

    collide(c);
    pads(c);
    effects(c, inp, dt);
    if (game.state === 'race') laps(c);
  }

  function endDrift(c, released) {
    const D = T.drift;
    let tier = 0;
    D.tiers.forEach((th, i) => { if (c.charge >= th) tier = i + 1; });
    if (released && tier > 0) {
      const spd = D.boostSpeed[tier - 1];
      if (c.boost <= 0 || spd >= c.boostSpeed) { c.boostSpeed = spd; c.boostTier = tier; }
      c.boost = Math.max(c.boost, D.boostTime[tier - 1]);
      burst(c, PAL.tier[tier - 1], 14);
    }
    c.drifting = false; c.driftDir = 0; c.charge = 0;
  }

  function collide(c) {
    const R = 0.38;
    for (const s of track.solids) {
      const dx = c.x - s.x, dy = c.y - s.y;
      if (Math.abs(dx) > 1.2 || Math.abs(dy) > 1.2) continue;
      const d = Math.hypot(dx, dy), min = R + s.r;
      if (d < min && d > 0) {
        const nx = dx / d, ny = dy / d;
        c.x = s.x + nx * min; c.y = s.y + ny * min;
        const vn = c.vx * nx + c.vy * ny;
        if (vn < 0) {
          // lose speed in proportion to how head-on the hit was, then slide off
          const v = Math.hypot(c.vx, c.vy) || 1, impact = -vn / v;
          c.vx -= 1.3 * vn * nx; c.vy -= 1.3 * vn * ny;
          c.speed *= 1 - 0.6 * impact;
          if (impact > 0.3) { if (c.drifting) endDrift(c, false); bump(c, 5); }
        }
      }
    }
    const pad = 0.4;
    if (c.x < pad || c.y < pad || c.x > track.cols - pad || c.y > track.rows - pad) {
      c.x = Math.min(track.cols - pad, Math.max(pad, c.x));
      c.y = Math.min(track.rows - pad, Math.max(pad, c.y));
      c.speed *= 0.5; c.vx *= -0.3; c.vy *= -0.3;
      if (c.drifting) endDrift(c, false);
    }
  }

  function pads(c) {
    for (const p of track.pads) {
      const cool = c.padCool.get(p) || 0;
      if (game.time < cool) continue;
      if (Math.hypot(c.x - p.x, c.y - p.y) < T.pad.radius) {
        c.boostSpeed = Math.max(c.boost > 0 ? c.boostSpeed : 0, T.pad.speed);
        c.boost = Math.max(c.boost, T.pad.time);
        c.boostTier = 0;
        c.speed = Math.max(c.speed, T.maxSpeed);
        c.padCool.set(p, game.time + 1);
        burst(c, PAL.pad, 18);
      }
    }
  }

  function laps(c) {
    const race = game.race, N = track.N, cps = track.checkpoints;
    if (race.cp < cps.length) {
      const target = cps[race.cp];
      const ahead = (c.idx - target + N) % N;
      if (ahead < N * 0.1) race.cp++;
    }
    const crossed = c.prevIdx > N * 0.75 && c.idx < N * 0.25;
    if (crossed && race.cp === cps.length) {
      const lapTime = race.t - race.lapStart;
      race.laps.push(lapTime);
      if (game.best == null || lapTime < game.best) game.best = lapTime;
      race.lapStart = race.t; race.cp = 0;
      if (race.lap >= T.laps) { game.state = 'results'; if (c.drifting) endDrift(c, false); }
      else race.lap++;
    }
  }

  // ---------- Effects ----------
  function burst(c, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = 1 + Math.random() * 2;
      game.particles.push({ x: c.x, y: c.y, z: 0.2, vx: Math.cos(a) * s + c.vx * 0.3, vy: Math.sin(a) * s + c.vy * 0.3, vz: 1.5 + Math.random(), life: 0.6, max: 0.6, size: 2.5, color, spark: true });
    }
  }
  function bump(c, n) {
    for (let i = 0; i < n; i++) puff(c.x, c.y, '#efe4cc', 0.7);
  }
  function puff(x, y, color, life) {
    game.particles.push({ x, y, z: 0.05, vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6, vz: 0.4, life, max: life, size: 5 + Math.random() * 4, color });
  }

  function effects(c, inp, dt) {
    const a = c.angle + c.slip, ca = Math.cos(a), sa = Math.sin(a);
    const wheels = [0.23, -0.23].map((w) => [c.x - ca * 0.4 - sa * w, c.y - sa * 0.4 + ca * w]);
    const marking = c.drifting || (inp.down && c.speed > 3);
    if (marking && c.wheels) {
      const g = art.sg;
      g.strokeStyle = c.drifting && c.charge >= T.drift.tiers[0]
        ? hexA(PAL.tier[tierOf(c) - 1], 0.22) : 'rgba(90,75,70,0.16)';
      g.lineWidth = 3; g.lineCap = 'round';
      for (let i = 0; i < 2; i++) {
        g.beginPath(); g.moveTo(...iso(...c.wheels[i])); g.lineTo(...iso(...wheels[i])); g.stroke();
      }
    }
    c.wheels = marking ? wheels : null;

    if ((c.drifting || c.surface !== 'road') && Math.abs(c.speed) > 2 && Math.random() < dt * 25) {
      const w = wheels[Math.random() < 0.5 ? 0 : 1];
      puff(w[0], w[1], c.surface === 'water' ? '#d7e6ec' : c.surface === 'grass' ? '#d9e3c3' : '#efe4cc', 0.6);
    }
    if (c.drifting && tierOf(c) > 0 && Math.random() < dt * 40) {
      const w = wheels[c.driftDir > 0 ? 0 : 1];
      game.particles.push({ x: w[0], y: w[1], z: 0.05, vx: -ca * 2 + (Math.random() - 0.5), vy: -sa * 2 + (Math.random() - 0.5), vz: 1.5, life: 0.3, max: 0.3, size: 2, color: PAL.tier[tierOf(c) - 1], spark: true });
    }
    if (c.boost > 0 && Math.random() < dt * 50) {
      const col = c.boostTier ? PAL.tier[c.boostTier - 1] : PAL.pad;
      game.particles.push({ x: c.x - ca * 0.45, y: c.y - sa * 0.45, z: 0.15, vx: -ca * 1.5, vy: -sa * 1.5, vz: 0.2, life: 0.35, max: 0.35, size: 4, color: col });
    }
    for (const p of game.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z = Math.max(0, p.z + p.vz * dt);
      if (p.spark) p.vz -= 6 * dt;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
  }

  function tierOf(c) {
    let t = 0;
    T.drift.tiers.forEach((th, i) => { if (c.charge >= th) t = i + 1; });
    return t;
  }
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // ---------- Render ----------
  let dpr = 1, vw = 0, vh = 0;
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = innerWidth; vh = innerHeight;
    canvas.width = vw * dpr; canvas.height = vh * dpr;
    canvas.style.width = vw + 'px'; canvas.style.height = vh + 'px';
  }
  addEventListener('resize', resize); resize();

  function render() {
    const c = game.car;
    const zoomBase = T.zoom * Math.min(1.5, Math.max(0.7, vh / 800));
    const zoom = zoomBase * (1 - 0.08 * Math.min(1, Math.max(0, c.speed) / T.pad.speed));
    const [tx, ty] = iso(c.x + c.vx * T.lookAhead, c.y + c.vy * T.lookAhead);
    game.cam.x += (tx - game.cam.x) * 0.12; game.cam.y += (ty - game.cam.y) * 0.12;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, vw, vh);
    ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.35;
    ctx.fillStyle = ctx.createPattern(art.grain, 'repeat'); ctx.fillRect(0, 0, vw, vh);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;

    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (vw / 2 - game.cam.x * zoom), dpr * (vh / 2 - game.cam.y * zoom));
    ctx.drawImage(art.ground, -art.OX, -art.OY, art.ground.width / art.RES, art.ground.height / art.RES);
    ctx.drawImage(art.skids, -art.OX, -art.OY, art.skids.width / art.RES, art.skids.height / art.RES);
    for (const p of track.pads) drawPad(ctx, p, game.time);

    // depth-sorted objects within view
    const halfW = vw / 2 / zoom + 120, halfH = vh / 2 / zoom + 160;
    const items = [];
    for (const s of track.solids) {
      const [sx, sy] = iso(s.x, s.y);
      if (Math.abs(sx - game.cam.x) > halfW || Math.abs(sy - game.cam.y) > halfH) continue;
      items.push(s);
    }
    items.push({ kind: 'car', x: c.x, y: c.y });
    items.sort((a, b) => a.x + a.y - (b.x + b.y));
    // things standing in front of the car fade so it never disappears
    const [carX, carY] = iso(c.x, c.y);
    const fade = (it) => {
      if (it.x + it.y <= c.x + c.y) return 1;
      const [sx, sy] = iso(it.x, it.y);
      return Math.abs(sx - carX) < 45 && sy - carY < 110 ? 0.35 : 1;
    };
    for (const it of items) {
      if (it.kind === 'tree') drawSprite(ctx, art.treeSprites[it.v], it.x, it.y, it.s, fade(it));
      else if (it.kind === 'cottage') drawSprite(ctx, art.cottageSprites[it.v], it.x, it.y, 1, fade(it));
      else drawCar(ctx, c);
    }
    for (const p of game.particles) {
      const [px, py] = iso(p.x, p.y, p.z);
      const f = p.life / p.max;
      ctx.globalAlpha = p.spark ? f : f * 0.55;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(px, py, p.spark ? p.size : p.size * (1.6 - f), 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    hud();
  }

  // ---------- HUD ----------
  const FONT = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
  function fmt(t) {
    if (t == null) return '-:--.--';
    const m = Math.floor(t / 60), s = t - m * 60;
    return `${m}:${s.toFixed(2).padStart(5, '0')}`;
  }
  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(251,246,234,0.88)';
    ctx.strokeStyle = 'rgba(74,63,54,0.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  }
  function text(str, x, y, size, align = 'left', color = PAL.ink, style = '') {
    ctx.font = `${style} ${size}px ${FONT}`; ctx.textAlign = align; ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function hud() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const race = game.race, c = game.car;
    if (game.state !== 'title') {
      panel(16, 16, 200, 96);
      text(`Lap ${Math.min(race.lap, T.laps)} / ${T.laps}`, 30, 44, 22, 'left', PAL.ink, 'italic');
      const lapT = game.state === 'race' ? race.t - race.lapStart : game.state === 'results' ? race.laps[race.laps.length - 1] : 0;
      text(fmt(lapT), 30, 72, 20);
      text(`best ${fmt(game.best)}`, 30, 98, 15, 'left', '#7a6a5c');

      // drift meter
      const mw = 260, mx = vw / 2 - mw / 2, my = vh - 46;
      panel(mx - 10, my - 26, mw + 20, 50);
      text('drift', mx, my - 8, 14, 'left', '#7a6a5c', 'italic');
      const fill = c.drifting ? c.charge / T.drift.maxCharge : 0;
      const tier = c.drifting ? tierOf(c) : 0;
      ctx.fillStyle = 'rgba(74,63,54,0.12)'; ctx.fillRect(mx, my, mw, 12);
      ctx.fillStyle = tier ? PAL.tier[tier - 1] : '#cbbfae';
      ctx.fillRect(mx, my, mw * fill, 12);
      ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1;
      T.drift.tiers.forEach((th, i) => {
        const x = mx + (mw * th) / T.drift.maxCharge;
        ctx.beginPath(); ctx.moveTo(x, my - 3); ctx.lineTo(x, my + 15); ctx.stroke();
        ctx.fillStyle = PAL.tier[i]; ctx.beginPath(); ctx.arc(x, my - 7, 3, 0, 6.29); ctx.fill();
      });
      ctx.strokeRect(mx, my, mw, 12);
      text(`${Math.max(0, Math.round(c.speed * 12))} mph`, mx + mw, my - 8, 14, 'right', '#7a6a5c');
    }

    if (game.state === 'title') {
      overlay();
      text('Eamonn Drifts', vw / 2, vh / 2 - 70, 56, 'center', PAL.ink, 'italic');
      text(TRACK.name, vw / 2, vh / 2 - 30, 20, 'center', '#7a6a5c', 'italic');
      const lines = [
        'W / Up  accelerate      S / Down  brake',
        'A D / Left Right  steer',
        'Hold Space while turning to drift. Let go to boost.',
        'Golden pads give a free burst of speed.',
        'R restart      Esc pause',
      ];
      lines.forEach((l, i) => text(l, vw / 2, vh / 2 + 15 + i * 26, 17, 'center'));
      text('Click or press Enter to race', vw / 2, vh / 2 + 170, 22, 'center', PAL.car, 'italic');
    }
    if (game.state === 'countdown') {
      const n = Math.ceil(race.countdown);
      text(String(n), vw / 2, vh / 2 - 60, 90, 'center', PAL.ink, 'italic');
    }
    if (game.state === 'race' && race.t < 0.8) {
      ctx.globalAlpha = 1 - race.t / 0.8;
      text('Go!', vw / 2, vh / 2 - 60, 90, 'center', PAL.car, 'italic');
      ctx.globalAlpha = 1;
    }
    if (game.state === 'race' && race.lap === T.laps && race.t - race.lapStart < 2 && race.laps.length) {
      text('Final lap', vw / 2, 70, 28, 'center', PAL.car, 'italic');
    }
    if (game.paused) {
      overlay();
      text('Paused', vw / 2, vh / 2, 48, 'center', PAL.ink, 'italic');
      text('Esc to resume', vw / 2, vh / 2 + 36, 18, 'center');
    }
    if (game.state === 'results') {
      overlay();
      const total = race.laps.reduce((a, b) => a + b, 0);
      text('Finished', vw / 2, vh / 2 - 100, 52, 'center', PAL.ink, 'italic');
      race.laps.forEach((l, i) => text(`Lap ${i + 1}   ${fmt(l)}`, vw / 2, vh / 2 - 45 + i * 28, 20, 'center', l === Math.min(...race.laps) ? PAL.car : PAL.ink));
      text(`Total ${fmt(total)}     Best lap ${fmt(game.best)}`, vw / 2, vh / 2 + 55, 20, 'center');
      text('Press Enter to race again', vw / 2, vh / 2 + 105, 22, 'center', PAL.car, 'italic');
    }
  }
  function overlay() {
    ctx.fillStyle = 'rgba(243,234,216,0.72)'; ctx.fillRect(0, 0, vw, vh);
  }

  // ---------- Loop ----------
  const DT = 1 / 120;
  let last = performance.now(), acc = 0;
  function frame(now) {
    const elapsed = Math.min(0.1, (now - last) / 1000); last = now;
    if (!game.paused) {
      acc += elapsed;
      while (acc >= DT) { step(DT); game.time += DT; acc -= DT; }
    }
    render();
    requestAnimationFrame(frame);
  }
  game.step = (seconds) => { for (let t = 0; t < seconds; t += DT) { step(DT); game.time += DT; } };
  game.reset = reset;
  requestAnimationFrame(frame);
})();
