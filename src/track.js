// Track layout. The road follows a smooth loop through `points` (tile coords,
// driven in order). Everything else is laid out on a tile grid around it.
// To make a new track: copy this object, move the points, place pads.
const TRACK = {
  name: 'Meadow Loop',
  cols: 60,
  rows: 48,
  roadHalfWidth: 1.6,
  shoulder: 0.6,          // dirt edge beside the road
  points: [
    [18, 6.8], [43.2, 6.8], [50, 10.8], [51.3, 18.9], [47.2, 24.3], [37.8, 23], [31.1, 26.3],
    [32.4, 32.4], [40.5, 34.6], [47.8, 36.4], [49.4, 40.6], [44.6, 43.2], [29.7, 42.5], [16.2, 41.2],
    [8.6, 35.6], [12.2, 28.4], [20.2, 24.3], [17.6, 17.6], [8.4, 15.5], [6.8, 10.1], [10.8, 6.8],
  ],
  // at = fraction of the lap (0 to 1), offset = tiles right (+) or left (-) of center
  pads: [
    { at: 0.06, offset: 0 },
    { at: 0.24, offset: 0.9 },
    { at: 0.42, offset: -0.9 },
    { at: 0.56, offset: 0.8 },
    { at: 0.80, offset: -0.8 },
  ],
  pond: { x: 23, y: 34, r: 3.6 },
  cottages: [[27, 14], [37, 14], [55, 30], [4, 23], [46, 38]],
  treeDensity: 0.3,
  seed: 7,
};

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTrack(def) {
  // 1. Closed Catmull-Rom spline through the points
  const p = def.points, n = p.length, raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    for (let s = 0; s < 40; s++) {
      const t = s / 40, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  // 2. Resample at even spacing
  const STEP = 0.25, xs = [], ys = [];
  let carry = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = carry;
    while (d < len) {
      xs.push(a[0] + (b[0] - a[0]) * d / len);
      ys.push(a[1] + (b[1] - a[1]) * d / len);
      d += STEP;
    }
    carry = d - len;
  }
  const N = xs.length, txs = [], tys = [];
  for (let i = 0; i < N; i++) {
    const dx = xs[(i + 1) % N] - xs[(i - 1 + N) % N], dy = ys[(i + 1) % N] - ys[(i - 1 + N) % N];
    const l = Math.hypot(dx, dy) || 1;
    txs.push(dx / l); tys.push(dy / l);
  }

  const hw = def.roadHalfWidth;

  // Nearest centerline sample. With a hint, only searches nearby so the car
  // never snaps to a parallel stretch of road.
  function nearest(x, y, hint) {
    let best = -1, bd = Infinity;
    const scan = (from, to) => {
      for (let k = from; k <= to; k++) {
        const i = ((k % N) + N) % N;
        const d = (xs[i] - x) ** 2 + (ys[i] - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    };
    if (hint == null) scan(0, N - 1);
    else { scan(hint - 40, hint + 40); if (Math.sqrt(bd) > hw + 5) scan(0, N - 1); }
    const i = best;
    const side = (x - xs[i]) * -tys[i] + (y - ys[i]) * txs[i];
    return { i, d: Math.sqrt(bd), side };
  }

  const pond = def.pond;
  function surfaceAt(x, y, hint) {
    const nr = nearest(x, y, hint);
    let type;
    if (nr.d < hw) type = 'road';
    else if (nr.d < hw + def.shoulder) type = 'dirt';
    else if (pond && Math.hypot(x - pond.x, y - pond.y) < pond.r) type = 'water';
    else type = 'grass';
    return { type, i: nr.i, d: nr.d, side: nr.side };
  }

  // Pads in world space
  const pads = def.pads.map((pd) => {
    const i = Math.floor(pd.at * N) % N;
    return {
      x: xs[i] - tys[i] * pd.offset, y: ys[i] + txs[i] * pd.offset,
      tx: txs[i], ty: tys[i], i,
    };
  });

  // Solid objects: cottages and trees
  const rand = mulberry32(def.seed);
  const solids = [];
  const cottages = def.cottages
    .filter(([cx, cy]) => nearest(cx + 0.5, cy + 0.5).d > hw + 2)
    .map(([cx, cy]) => ({ kind: 'cottage', x: cx + 0.5, y: cy + 0.5, r: 0.7, v: Math.floor(rand() * 3) }));
  solids.push(...cottages);
  const tileDist = [];
  for (let ty = 0; ty < def.rows; ty++) {
    tileDist.push([]);
    for (let tx = 0; tx < def.cols; tx++) {
      const cx = tx + 0.5, cy = ty + 0.5;
      const d = nearest(cx, cy).d;
      tileDist[ty].push(d);
      if (d < hw + def.shoulder + 1.1) continue;
      if (pond && Math.hypot(cx - pond.x, cy - pond.y) < pond.r + 0.9) continue;
      if (cottages.some((c) => Math.hypot(c.x - cx, c.y - cy) < 1.6)) continue;
      const edge = tx < 2 || ty < 2 || tx > def.cols - 3 || ty > def.rows - 3;
      const chance = def.treeDensity * (edge ? 2.2 : d > 5 ? 1.2 : 0.7);
      if (rand() < chance) {
        solids.push({
          kind: 'tree', x: cx + (rand() - 0.5) * 0.5, y: cy + (rand() - 0.5) * 0.5,
          r: 0.32, v: Math.floor(rand() * 4), s: 0.85 + rand() * 0.35,
        });
      }
    }
  }

  return {
    def, N, xs, ys, txs, tys, hw, length: N * STEP,
    nearest, surfaceAt, pads, solids, tileDist,
    cols: def.cols, rows: def.rows,
    // ordered checkpoints at 1/4, 1/2, 3/4 of the lap
    checkpoints: [0.25, 0.5, 0.75].map((f) => Math.floor(f * N)),
  };
}
