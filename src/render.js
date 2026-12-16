// Isometric watercolor-ish rendering. World units are tiles; iso() turns them
// into pixels on a 2:1 diamond grid. Ground is painted once to an offscreen canvas.
const TW = 64, TH = 32;               // tile width/height in pixels
const PAL = {
  paper: '#f3ead8', ink: '#4a3f36',
  grass: ['#b8c897', '#afc08e', '#c0cda0', '#b3c592'],
  dirt: '#d9bf98', road: '#ecdfc4', roadEdge: '#d6c4a2',
  water: '#a7c2cf', waterDeep: '#8fb0c0',
  slab: '#c7a682', slabDark: '#a88763',
  leaf: ['#93ab7f', '#86a177', '#a3b98a', '#7f9a74'],
  trunk: '#8a6a52', wall: '#f4ead6', roof: ['#d48c6e', '#b9876f', '#9fb0c4'],
  car: '#d9826b', carDark: '#b56a55', carTop: '#f6eedd',
  tier: ['#8fb3c9', '#e7a06e', '#c79bd8'],
  pad: '#f2c46d',
};

function iso(x, y, z = 0) {
  return [(x - y) * TW / 2, (x + y) * TH / 2 - z * TH];
}

function wobblyBlob(ctx, cx, cy, rx, ry, rand, wob = 0.08) {
  const ph = rand() * 6.28, k = 3 + Math.floor(rand() * 3);
  ctx.beginPath();
  for (let a = 0; a <= 6.3; a += 0.25) {
    const r = 1 + wob * Math.sin(k * a + ph) + (rand() - 0.5) * wob * 0.6;
    const px = cx + Math.cos(a) * rx * r, py = cy + Math.sin(a) * ry * r;
    a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function paperGrain(size, rand) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + rand() * 55;
    img.data[i] = v; img.data[i + 1] = v * 0.97; img.data[i + 2] = v * 0.9; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function buildArt(track) {
  const { cols, rows } = track;
  const RES = 1.25, M = 60, SLAB = 0.7;
  const OX = rows * TW / 2 + M, OY = M;
  const W = (cols + rows) * TW / 2 + 2 * M;
  const H = (cols + rows) * TH / 2 + 2 * M + SLAB * TH;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * RES); c.height = Math.ceil(H * RES);
    const g = c.getContext('2d');
    g.setTransform(RES, 0, 0, RES, OX * RES, OY * RES);
    return [c, g];
  };
  const [ground, g] = make();
  const [skids, sg] = make();
  const rand = mulberry32(track.def.seed + 11);
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

  // Floating slab sides (the diorama edge)
  const slabFace = (a, b, col) => {
    const [ax, ay] = iso(...a), [bx, by] = iso(...b);
    poly([[ax, ay], [bx, by], [bx, by + SLAB * TH], [ax, ay + SLAB * TH]]);
    g.fillStyle = col; g.fill();
    g.strokeStyle = PAL.ink; g.globalAlpha = 0.6; g.lineWidth = 1.2; g.stroke(); g.globalAlpha = 1;
  };
  slabFace([0, rows], [cols, rows], PAL.slab);
  slabFace([cols, 0], [cols, rows], PAL.slabDark);

  // Grass tiles
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      poly([iso(x, y), iso(x + 1, y), iso(x + 1, y + 1), iso(x, y + 1)]);
      g.fillStyle = PAL.grass[(x + y * 3 + Math.floor(rand() * 2)) % PAL.grass.length];
      g.fill();
    }
  }
  // Faint tile grid
  g.strokeStyle = 'rgba(74,63,54,0.07)'; g.lineWidth = 1;
  for (let i = 0; i <= cols; i++) { g.beginPath(); g.moveTo(...iso(i, 0)); g.lineTo(...iso(i, rows)); g.stroke(); }
  for (let j = 0; j <= rows; j++) { g.beginPath(); g.moveTo(...iso(0, j)); g.lineTo(...iso(cols, j)); g.stroke(); }

  // Watercolor blotches on grass
  for (let i = 0; i < 260; i++) {
    const [sx, sy] = iso(rand() * cols, rand() * rows);
    const r = 20 + rand() * 60;
    const grd = g.createRadialGradient(sx, sy, 0, sx, sy, r);
    const c = rand() < 0.5 ? '120,150,100' : '235,230,200';
    grd.addColorStop(0, `rgba(${c},0.16)`); grd.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = grd; g.beginPath(); g.ellipse(sx, sy, r, r * 0.55, 0, 0, 6.29); g.fill();
  }

  // Pond
  const pd = track.def.pond;
  if (pd) {
    const [px, py] = iso(pd.x, pd.y);
    g.fillStyle = PAL.water;
    wobblyBlob(g, px, py, pd.r * TW * 0.7, pd.r * TH * 0.7, rand, 0.1); g.fill();
    g.strokeStyle = PAL.ink; g.globalAlpha = 0.5; g.lineWidth = 1.4; g.stroke(); g.globalAlpha = 1;
    g.fillStyle = PAL.waterDeep;
    wobblyBlob(g, px + 6, py + 3, pd.r * TW * 0.4, pd.r * TH * 0.4, rand, 0.12); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const ox = px - 30 + rand() * 50, oy = py - 12 + rand() * 20;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + 12, oy); g.stroke();
    }
  }

  // Road: shoulder, surface, inked edges
  const N = track.N, xs = track.xs, ys = track.ys, txs = track.txs, tys = track.tys;
  const edge = (off) => {
    const pts = [];
    for (let i = 0; i < N; i += 2) pts.push(iso(xs[i] - tys[i] * off, ys[i] + txs[i] * off));
    return pts;
  };
  const ring = (offA, offB, fill) => {
    const a = edge(offA), b = edge(offB);
    g.beginPath();
    a.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    b.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = fill; g.fill('evenodd');
  };
  const hw = track.hw, sh = track.def.shoulder;
  ring(-(hw + sh), hw + sh, PAL.dirt);
  ring(-hw, hw, PAL.road);
  // watercolor pooling along edges
  const stroke = (off, col, w, jitter) => {
    const pts = edge(off);
    g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round';
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const jx = (rand() - 0.5) * jitter, jy = (rand() - 0.5) * jitter;
      i ? g.lineTo(x + jx, y + jy) : g.moveTo(x + jx, y + jy);
    });
    g.closePath(); g.stroke();
  };
  stroke(-hw + 0.12, 'rgba(190,165,125,0.35)', 7, 0);
  stroke(hw - 0.12, 'rgba(190,165,125,0.35)', 7, 0);
  stroke(-hw, 'rgba(74,63,54,0.75)', 1.5, 1.2);
  stroke(hw, 'rgba(74,63,54,0.75)', 1.5, 1.2);
  stroke(-(hw + sh), 'rgba(74,63,54,0.25)', 1, 1.5);
  stroke(hw + sh, 'rgba(74,63,54,0.25)', 1, 1.5);
  // dashed center line
  g.strokeStyle = 'rgba(255,250,235,0.8)'; g.lineWidth = 2;
  for (let i = 0; i < N - 6; i += 12) {
    g.beginPath(); g.moveTo(...iso(xs[i], ys[i])); g.lineTo(...iso(xs[i + 5], ys[i + 5])); g.stroke();
  }
  // road texture blotches
  for (let i = 0; i < N; i += 3) {
    const off = (rand() - 0.5) * hw * 1.6;
    const [sx, sy] = iso(xs[i] - tys[i] * off, ys[i] + txs[i] * off);
    g.fillStyle = `rgba(200,180,145,${0.05 + rand() * 0.08})`;
    g.beginPath(); g.ellipse(sx, sy, 8 + rand() * 14, 4 + rand() * 6, 0, 0, 6.29); g.fill();
  }
  // checkered start line at sample 0
  {
    const i = 0, n = 8, depth = 0.35;
    for (let k = 0; k < n; k++) {
      for (let r = 0; r < 2; r++) {
        const o1 = -hw + (2 * hw * k) / n, o2 = -hw + (2 * hw * (k + 1)) / n;
        const a1 = r * depth / 2 - depth / 2, a2 = a1 + depth / 2;
        const pt = (o, a) => iso(xs[i] - tys[i] * o + txs[i] * a, ys[i] + txs[i] * o + tys[i] * a);
        poly([pt(o1, a1), pt(o2, a1), pt(o2, a2), pt(o1, a2)]);
        g.fillStyle = (k + r) % 2 ? PAL.ink : '#fbf6ea'; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
      }
    }
  }
  // Flowers and pebbles on grass
  const flowerCols = ['#e9a7a0', '#f2d58a', '#c9b3dc', '#fbf6ea'];
  for (let i = 0; i < 900; i++) {
    const fx = rand() * cols, fy = rand() * rows;
    const ty = Math.floor(fy), tx = Math.floor(fx);
    if (track.tileDist[ty][tx] < hw + sh + 0.4) continue;
    if (pd && Math.hypot(fx - pd.x, fy - pd.y) < pd.r + 0.2) continue;
    const [sx, sy] = iso(fx, fy);
    g.fillStyle = flowerCols[Math.floor(rand() * flowerCols.length)];
    g.globalAlpha = 0.75;
    g.beginPath(); g.arc(sx, sy, 1.3 + rand() * 1.2, 0, 6.29); g.fill();
    g.globalAlpha = 1;
  }
  // Island outline
  poly([iso(0, 0), iso(cols, 0), iso(cols, rows), iso(0, rows)]);
  g.strokeStyle = PAL.ink; g.globalAlpha = 0.7; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1;
  // Paper grain over everything
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = 0.25;
  g.fillStyle = g.createPattern(paperGrain(256, rand), 'repeat');
  g.fillRect(0, 0, ground.width, ground.height);
  g.restore();

  return {
    ground, skids, sg, OX, OY, W, H, RES,
    treeSprites: [0, 1, 2, 3].map((v) => treeSprite(v)),
    cottageSprites: [0, 1, 2].map((v) => cottageSprite(v)),
    grain: paperGrain(256, mulberry32(3)),
  };
}

// Sprites are drawn at 2x. Anchor is the base point of the object.
function treeSprite(v) {
  const S = 2, w = 90, h = 120, c = document.createElement('canvas');
  c.width = w * S; c.height = h * S;
  const g = c.getContext('2d'); g.scale(S, S);
  const rand = mulberry32(100 + v * 17);
  const ax = 45, ay = 100;
  // shadow toward lower right (sun from upper left)
  g.fillStyle = 'rgba(74,63,54,0.18)';
  g.beginPath(); g.ellipse(ax + 14, ay + 2, 20, 8, 0, 0, 6.29); g.fill();
  // trunk
  g.fillStyle = PAL.trunk; g.strokeStyle = PAL.ink; g.lineWidth = 1;
  g.beginPath(); g.moveTo(ax - 3, ay); g.lineTo(ax - 2, ay - 26); g.lineTo(ax + 2, ay - 26); g.lineTo(ax + 3, ay); g.closePath();
  g.fill(); g.stroke();
  // canopy
  const tall = v === 3;
  const blobs = tall
    ? [[0, -40, 13, 16], [0, -58, 11, 14], [0, -72, 8, 10]]
    : [[-10, -38, 14, 12], [10, -40, 14, 12], [0, -52, 17, 15], [-4, -64, 11, 9]];
  blobs.forEach(([bx, by, rx, ry], i) => {
    g.fillStyle = PAL.leaf[(v + i) % PAL.leaf.length];
    wobblyBlob(g, ax + bx, ay + by, rx, ry, rand, 0.1);
    g.globalAlpha = 0.92; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = 'rgba(74,63,54,0.7)'; g.lineWidth = 1; g.stroke();
  });
  // highlight upper left
  g.fillStyle = 'rgba(255,250,225,0.3)';
  wobblyBlob(g, ax - 6, ay + (tall ? -64 : -56), 7, 5, rand, 0.15); g.fill();
  return { c, ax, ay, S };
}

function cottageSprite(v) {
  const S = 2, w = 120, h = 120, c = document.createElement('canvas');
  c.width = w * S; c.height = h * S;
  const g = c.getContext('2d'); g.scale(S, S);
  const ax = 60, ay = 95;
  const p = (x, y, z) => { const [sx, sy] = iso(x, y, z); return [ax + sx, ay + sy]; };
  const quad = (pts, fill) => {
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = fill; g.fill(); g.strokeStyle = PAL.ink; g.lineWidth = 1.1; g.stroke();
  };
  const s = 0.55, hgt = 0.9, roofH = 1.6;
  // shadow
  g.fillStyle = 'rgba(74,63,54,0.18)';
  g.beginPath(); g.moveTo(...p(-s, -s, 0)); g.lineTo(...p(s + 0.9, -s, 0)); g.lineTo(...p(s + 0.9, s + 0.5, 0)); g.lineTo(...p(-s, s, 0)); g.fill();
  // walls (two visible faces)
  quad([p(s, -s, 0), p(s, s, 0), p(s, s, hgt), p(s, -s, hgt)], '#e8dcc2');
  quad([p(-s, s, 0), p(s, s, 0), p(s, s, hgt), p(-s, s, hgt)], PAL.wall);
  // door and window
  quad([p(-0.1, s, 0), p(0.15, s, 0), p(0.15, s, 0.5), p(-0.1, s, 0.5)], '#9b7a62');
  quad([p(s, -0.3, 0.4), p(s, 0.05, 0.4), p(s, 0.05, 0.65), p(s, -0.3, 0.65)], '#a7c2cf');
  // gable roof along x axis
  const r = 0.12, roof = PAL.roof[v % PAL.roof.length];
  quad([p(-s - r, s + r, hgt), p(s + r, s + r, hgt), p(s + r, 0, roofH), p(-s - r, 0, roofH)], roof);
  quad([p(s + r, -s - r, hgt), p(s + r, s + r, hgt), p(s + r, 0, roofH)], '#e0cfae');
  // chimney
  quad([p(-0.3, -0.25, 1.2), p(-0.1, -0.25, 1.2), p(-0.1, -0.25, 1.85), p(-0.3, -0.25, 1.85)], '#b8826b');
  return { c, ax, ay, S };
}

function drawSprite(ctx, sp, x, y, scale = 1, alpha = 1) {
  const [sx, sy] = iso(x, y);
  ctx.globalAlpha = alpha;
  ctx.drawImage(sp.c, sx - sp.ax * scale, sy - sp.ay * scale, (sp.c.width / sp.S) * scale, (sp.c.height / sp.S) * scale);
  ctx.globalAlpha = 1;
}

// Car: a little extruded box with a cabin, drawn from its world footprint.
function drawCar(ctx, car) {
  const a = car.angle + car.slip;
  const ca = Math.cos(a), sa = Math.sin(a);
  const z0 = car.hop || 0;
  const K = 1.35; // car size
  const corner = (l, w, z) => iso(car.x + ca * l * K - sa * w * K, car.y + sa * l * K + ca * w * K, z * K + z0);
  const box = (L, Wd, za, zb, col, top, offL = 0) => {
    const c = [[L + offL, Wd], [L + offL, -Wd], [-L + offL, -Wd], [-L + offL, Wd]];
    // side faces facing the viewer: outward normal with positive (nx+ny)
    for (let i = 0; i < 4; i++) {
      const p1 = c[i], p2 = c[(i + 1) % 4];
      const mx = (p1[0] + p2[0]) / 2 - offL, my = (p1[1] + p2[1]) / 2;
      const nx = ca * mx - sa * my, ny = sa * mx + ca * my;
      if (nx + ny <= 0) continue;
      const pts = [corner(...p1, za), corner(...p2, za), corner(...p2, zb), corner(...p1, zb)];
      ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.fillStyle = nx - ny > 0 ? col : shade(col);
      ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1; ctx.stroke();
    }
    const tp = c.map((p) => corner(...p, zb));
    ctx.beginPath(); tp.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = top; ctx.fill(); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1; ctx.stroke();
  };
  // shadow
  const sh = [[0.6, 0.36], [0.6, -0.36], [-0.6, -0.36], [-0.6, 0.36]].map(([l, w]) => {
    const [sx, sy] = iso(car.x + ca * l - sa * w + 0.08, car.y + sa * l + ca * w + 0.08);
    return [sx, sy];
  });
  ctx.fillStyle = 'rgba(74,63,54,0.25)';
  ctx.beginPath(); sh.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
  box(0.42, 0.24, 0.04, 0.22, PAL.car, '#e49a83');
  box(0.2, 0.19, 0.22, 0.4, PAL.carTop, '#fbf6ea', -0.06);
  // headlights
  ctx.fillStyle = '#fff3c4';
  [0.15, -0.15].forEach((w) => {
    const [hx, hy] = corner(0.43, w, 0.14);
    ctx.beginPath(); ctx.arc(hx, hy, 2.8, 0, 6.29); ctx.fill();
  });
}

function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.floor(v * 0.8));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawPad(ctx, pad, t) {
  const pulse = 0.6 + 0.4 * Math.sin(t * 5 + pad.i);
  const pt = (along, side) => iso(pad.x + pad.tx * along - pad.ty * side, pad.y + pad.ty * along + pad.tx * side);
  ctx.save();
  ctx.shadowColor = PAL.pad; ctx.shadowBlur = 14 * pulse;
  // soft painted disk
  const [cx, cy] = iso(pad.x, pad.y);
  ctx.fillStyle = `rgba(242,196,109,${0.25 + 0.15 * pulse})`;
  ctx.beginPath(); ctx.ellipse(cx, cy, 52, 26, 0, 0, 6.29); ctx.fill();
  // three chevrons pointing along travel
  for (let k = 0; k < 3; k++) {
    const o = -0.6 + k * 0.45;
    const shape = [pt(o + 0.35, 0), pt(o, -0.6), pt(o - 0.17, -0.6), pt(o + 0.18, 0), pt(o - 0.17, 0.6), pt(o, 0.6)];
    ctx.beginPath(); shape.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = k === Math.floor(t * 6) % 3 ? '#fff1c9' : PAL.pad;
    ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(74,63,54,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}
