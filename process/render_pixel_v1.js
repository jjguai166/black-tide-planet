// ============================================================ rendering
const VW = CFG.VIEW_W, VH = CFG.VIEW_H;
// Perspective camera looking straight down at the player: D = distance from the planet centre (in radii),
// limb = on-screen radius of the planet's edge in pixels. A close camera gives the "tiny planet" curvature.
const CAM_D0 = CFG.CAM_DIST, LIMB0 = CFG.LIMB_PX;
const CAM = { D: CAM_D0, f: 1, limb: LIMB0, limbZ: 1 / CAM_D0 };
function setCam(D, limb) { CAM.D = D; CAM.limb = limb; CAM.f = limb * Math.sqrt(D * D - 1); CAM.limbZ = 1 / D; }
const SCALE0 = LIMB0 * Math.sqrt(CAM_D0 * CAM_D0 - 1) / (CAM_D0 - 1);   // pixels per unit length under the player
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
const img = ctx.createImageData(VW, VH), buf = new Uint32Array(img.data.buffer);
const LUTN = 4096, LUT = new Float32Array(LUTN + 2);
for (let k = 0; k <= LUTN + 1; k++) LUT[k] = (Math.atan(Math.min(1, k / LUTN * 2 - 1)) / HALF_PI + 0.5) * N;
const NOISE = new Uint8Array(4096); { const r = mulberry32(777); for (let i = 0; i < 4096; i++) NOISE[i] = (r() * 256) | 0; }
const PJ = { x: 0, y: 0, z: 0, s: 1 };

function renderWorld(t) {
  const R = G.R, r0 = R[0], r1 = R[1], r2 = R[2], r3 = R[3], r4 = R[4], r5 = R[5], r6 = R[6], r7 = R[7], r8 = R[8];
  const cx = VW / 2, cy = VH / 2, inv = 1 / CAM.f, D = CAM.D, D2 = D * D, D2m1 = D2 - 1, limb = CAM.limb, glowR2 = (limb + 9) * (limb + 9), zr = 1 / (1 - 1 / D), TEX = 6, phase = (t * 24) | 0, blink = ((t * 8) | 0) & 1, hl = LUTN * 0.5;
  let p = 0;
  for (let y = 0; y < VH; y++) {
    const vy = -(y + 0.5 - cy) * inv, vy2 = vy * vy;
    for (let x = 0; x < VW; x++, p++) {
      const u = (x + 0.5 - cx) * inv, A = u * u + vy2 + 1, disc = D2 - A * D2m1;
      if (disc < 0) {
        const px = x + 0.5 - cx, py = y + 0.5 - cy, r2 = px * px + py * py;
        if (r2 < glowR2) { const gl = 1 - (Math.sqrt(r2) - limb) / 9, q = gl * gl; buf[p] = 0xff000000 | ((24 + 130 * q) << 16) | ((11 + 120 * q) << 8) | (8 + 40 * q); }
        else buf[p] = NOISE[(x * 31 + y * 57 + ((x * y) >> 3)) & 4095] > 251 ? 0xffd8e0e8 : 0xff180b08;
        continue;
      }
      const tt = (D - Math.sqrt(disc)) / A, vx = tt * u, vyy = tt * vy, vz = D - tt;
      const wx = r0 * vx + r3 * vyy + r6 * vz, wy = r1 * vx + r4 * vyy + r7 * vz, wz = r2 * vx + r5 * vyy + r8 * vz;
      const ax = wx < 0 ? -wx : wx, ay = wy < 0 ? -wy : wy, az = wz < 0 ? -wz : wz;
      let f, a, b;
      if (ax >= ay && ax >= az) { f = wx > 0 ? 0 : 1; a = wy / ax; b = wz / ax; }
      else if (ay >= az) { f = wy > 0 ? 2 : 3; a = wz / ay; b = wx / ay; }
      else { f = wz > 0 ? 4 : 5; a = wx / az; b = wy / az; }
      const ci = LUT[((a + 1) * hl) | 0], cj = LUT[((b + 1) * hl) | 0];
      let i = ci | 0, j = cj | 0; if (i >= N) i = N - 1; if (j >= N) j = N - 1;
      const idx = f * NN + j * N + i, fu = ci - i, fv = cj - j;
      const tu = (fu * TEX) | 0, tv = (fv * TEX) | 0, h = NOISE[(idx * 37 + tu * 11 + tv * 17) & 4095];
      let r = CR[idx], g = CG[idx], bl = CB[idx];
      if (IMM[idx]) { r = 92; g = 98; bl = 114; if ((tu + tv) & 1) { r += 16; g += 16; bl += 16; } }
      else if (h < 64) { r -= 9; g -= 9; bl -= 9; } else if (h > 200) { r += 9; g += 10; bl += 8; }
      let blk = BLACK[idx];
      if (!blk) { const inf = INF[idx]; if (inf > 0) { const k = INFK[idx], c = k === 0 ? fu : k === 1 ? 1 - fu : k === 2 ? fv : 1 - fv; if (c < inf * 1.3 - h * 0.0012) blk = 1; } }
      if (blk) {
        r = 13; g = 7; bl = 19;
        if (h > 238) { r = 46; g = 23; bl = 68; } else if (((h * 7 + phase) & 255) > 251) { r = 104; g = 54; bl = 150; } else if (h < 44) { r = 5; g = 2; bl = 9; }
      } else if (fu < 0.045 || fv < 0.045) { r = (r * 215) >> 8; g = (g * 215) >> 8; bl = (bl * 215) >> 8; }
      const wt = WEBT[idx];
      if (wt > 0 && !(wt < 2 && blink)) {
        const du = fu < 0.5 ? 0.5 - fu : fu - 0.5, dv = fv < 0.5 ? 0.5 - fv : fv - 0.5, m = du > dv ? du : dv, dd = du > dv ? du - dv : dv - du;
        if (du < 0.035 || dv < 0.035 || dd < 0.04 || (m > 0.175 && m < 0.225) || (m > 0.375 && m < 0.425)) {
          if (WTOUCH[idx]) { r = 150; g = 148; bl = 166; } else { r = 238; g = 240; bl = 248; }
        }
      }
      const s = (84 + 172 * (vz - CAM.limbZ) * zr) | 0;
      buf[p] = 0xff000000 | (((bl * s) >> 8) << 16) | (((g * s) >> 8) << 8) | ((r * s) >> 8);
    }
  }
  ctx.putImageData(img, 0, 0);
}
function proj(x, y, z) {
  const R = G.R, vz = R[6] * x + R[7] * y + R[8] * z, w = CAM.f / (CAM.D - vz);
  PJ.z = vz; PJ.s = w / SCALE0;
  PJ.x = VW / 2 + w * (R[0] * x + R[1] * y + R[2] * z);
  PJ.y = VH / 2 - w * (R[3] * x + R[4] * y + R[5] * z);
}

// ------------------------------------------------------------ pixel sprites
function mkSprite(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const o = {
    r: (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); },
    p: (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); },
    e: (cx, cy, rx, ry, col) => { g.fillStyle = col; for (let y = -ry; y <= ry; y++) { const hw = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry + 0.01))) + 0.5); g.fillRect(cx - hw, cy + y, hw * 2 + 1, 1); } },
    d: (cx, cy, rad, col) => o.e(cx, cy, rad, rad, col),
    map: (x0, y0, rows, col, col2) => { rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const ch = row[x]; if (ch === '#') o.p(x0 + x, y0 + y, col); else if (ch === '+') o.p(x0 + x, y0 + y, col2 || '#fff'); } }); },
  };
  fn(o); return c;
}
const SP = {};
function rocketSprite(pal, rust) {
  return mkSprite(24, 40, o => {
    for (let y = 0; y < 10; y++) { const hw = Math.round(1 + y * 0.52); o.r(12 - hw, y, hw * 2, 1, pal.nose); }
    o.r(6, 10, 12, 22, pal.body); o.r(7, 10, 2, 22, pal.hi); o.r(16, 10, 2, 22, pal.shade);
    o.r(6, 24, 12, 3, pal.nose); o.d(12, 17, 3, pal.dark); o.d(12, 17, 2, pal.win); o.p(11, 16, pal.hi);
    for (let y = 24; y < 35; y++) { const w = Math.round((y - 24) * 0.6); o.r(6 - w, y, w, 1, pal.nose); o.r(18, y, w, 1, pal.nose); }
    o.r(8, 32, 8, 4, pal.dark); o.r(9, 36, 6, 2, pal.shade);
    if (rust) { const r = mulberry32(5); for (let i = 0; i < 26; i++) o.r(6 + ((r() * 11) | 0), 10 + ((r() * 21) | 0), 1 + ((r() * 2) | 0), 1 + ((r() * 2) | 0), r() < 0.5 ? '#3a2018' : '#b06a3a'); o.r(13, 20, 4, 5, '#15100f'); o.r(8, 27, 3, 3, '#15100f'); }
  });
}
function buildSprites() {
  const SH = 'rgba(0,0,0,0.33)';
  SP.tree = [
    mkSprite(22, 32, o => { o.e(11, 29, 7, 2, SH); o.r(10, 16, 3, 13, '#2c2038'); o.r(10, 16, 1, 13, '#4a3760'); o.d(11, 11, 9, '#0c4654'); o.d(10, 10, 8, '#136b7c'); o.d(8, 8, 5, '#1f9a94'); o.d(7, 6, 2, '#62dcc6'); o.p(14, 13, '#ff6fb0'); o.p(6, 14, '#ff6fb0'); o.p(13, 6, '#ff9fd0'); o.p(16, 9, '#ff6fb0'); }),
    mkSprite(22, 32, o => { o.e(11, 29, 6, 2, SH); o.r(10, 11, 2, 18, '#3a2a4a'); o.r(10, 11, 1, 18, '#5a4470'); o.e(11, 10, 10, 5, '#571f68'); o.e(11, 9, 9, 4, '#8f3c9c'); o.e(9, 7, 5, 2, '#c56cc6'); o.p(6, 9, '#fff'); o.p(13, 7, '#fff'); o.p(16, 10, '#ffd0ff'); o.p(10, 11, '#ffd0ff'); o.r(3, 14, 17, 1, '#34123f'); }),
    mkSprite(22, 32, o => { o.e(11, 29, 6, 2, SH); o.r(10, 14, 2, 15, '#243848'); for (let y = 0; y < 16; y++) { const hw = Math.round(1 + y * 0.42); o.r(11 - hw, 2 + y, hw * 2, 1, y % 5 === 4 ? '#0d5a66' : '#1b8f8a'); } for (let y = 0; y < 14; y++) o.p(10 - Math.round(y * 0.3), 3 + y, '#58e0c0'); }),
  ];
  SP.bush = [
    mkSprite(22, 17, o => { o.e(11, 15, 9, 2, SH); o.d(6, 10, 5, '#0f4034'); o.d(16, 10, 5, '#0f4034'); o.d(11, 8, 6, '#0f4034'); o.d(6, 9, 4, '#1a7052'); o.d(16, 9, 4, '#1a7052'); o.d(11, 7, 5, '#1a7052'); o.d(10, 5, 2, '#3cc088'); o.p(5, 7, '#3cc088'); o.p(15, 7, '#3cc088'); o.p(8, 11, '#ff5fa2'); o.p(14, 12, '#ff5fa2'); o.p(12, 8, '#ff9fc8'); o.p(4, 11, '#ff5fa2'); o.p(17, 10, '#ff5fa2'); }),
    mkSprite(22, 17, o => { o.e(11, 15, 9, 2, SH); o.d(6, 10, 5, '#3a1c58'); o.d(16, 10, 5, '#3a1c58'); o.d(11, 8, 6, '#3a1c58'); o.d(6, 9, 4, '#6a3a94'); o.d(16, 9, 4, '#6a3a94'); o.d(11, 7, 5, '#6a3a94'); o.d(10, 5, 2, '#a878d8'); o.p(8, 11, '#ffe06a'); o.p(14, 12, '#ffe06a'); o.p(12, 8, '#ffe06a'); o.p(2, 8, '#d8c8ff'); o.p(19, 7, '#d8c8ff'); o.p(11, 1, '#d8c8ff'); }),
  ];
  SP.fence = mkSprite(30, 20, o => { o.r(1, 17, 28, 2, SH); for (const x of [3, 13, 23]) { o.r(x, 2, 4, 16, '#cfc7b2'); o.r(x, 2, 1, 16, '#f6f0de'); o.r(x + 3, 2, 1, 16, '#948c76'); o.r(x - 1, 1, 6, 2, '#f6f0de'); } o.r(0, 6, 30, 2, '#b3ab95'); o.r(0, 8, 30, 1, '#7d7662'); o.r(0, 12, 30, 2, '#b3ab95'); o.r(0, 14, 30, 1, '#7d7662'); });
  SP.deco = [null,
    mkSprite(10, 10, o => { o.r(4, 5, 1, 4, '#2fb080'); o.p(4, 2, '#ff7fc0'); o.p(3, 3, '#ff7fc0'); o.p(5, 3, '#ff7fc0'); o.p(4, 4, '#ff7fc0'); o.p(4, 3, '#ffe06a'); o.p(5, 7, '#2fb080'); }),
    mkSprite(10, 10, o => { o.r(4, 6, 2, 3, '#d8e8e0'); o.e(5, 5, 3, 2, '#22b8b0'); o.r(3, 4, 4, 1, '#6ff6e0'); o.p(4, 3, '#b8fff2'); }),
    mkSprite(10, 10, o => { o.r(2, 5, 1, 4, '#36c898'); o.r(4, 3, 1, 6, '#58e0b0'); o.r(6, 4, 1, 5, '#36c898'); o.r(8, 6, 1, 3, '#2a9a78'); }),
    mkSprite(10, 10, o => { o.e(5, 7, 3, 2, '#5c5a70'); o.r(3, 6, 3, 1, '#8a88a0'); o.e(8, 8, 1, 1, '#4a485c'); }),
  ];
  const ICON = {
    speed: ['....##..', '...##...', '..##....', '.######.', '....##..', '...##...', '..##....', '.#......'],
    rate: ['#...#...', '.#...#..', '..#...#.', '...#...#', '..#...#.', '.#...#..', '#...#...', '........'],
    life: ['#######.', '.#...#..', '..#.#...', '...#....', '..#.#...', '.#+++#..', '#######.', '........'],
    heal: ['........', '...##...', '...##...', '.######.', '.######.', '...##...', '...##...', '........'],
    purify: ['...#....', '..###...', '..###...', '.#####..', '.##+##..', '.#####..', '..###...', '........'],
    power: ['...#....', '#..#..#.', '.#.#.#..', '..###...', '#######.', '..###...', '.#.#.#..', '#..#..#.'],
  };
  const ICOL = { speed: '#ffd23f', rate: '#c8d4ff', life: '#7fe0ff', heal: '#ff5a6e', purify: '#57f2c0', power: '#ff9a2e' };
  SP.item = {}; SP.itemCol = ICOL;
  for (const k in ICON) SP.item[k] = mkSprite(16, 16, o => { o.d(8, 8, 7, ICOL[k]); o.d(8, 8, 6, '#15131f'); o.map(4, 4, ICON[k], ICOL[k]); });
  SP.part = [
    mkSprite(18, 18, o => { const c = '#aeb8c8'; o.d(9, 9, 6, c); o.r(8, 1, 3, 3, c); o.r(8, 14, 3, 3, c); o.r(1, 8, 3, 3, c); o.r(14, 8, 3, 3, c); o.r(3, 3, 2, 2, c); o.r(13, 3, 2, 2, c); o.r(3, 13, 2, 2, c); o.r(13, 13, 2, 2, c); o.d(9, 9, 4, '#8792a6'); o.d(9, 9, 2, '#22252e'); o.p(6, 6, '#fff'); o.p(7, 5, '#fff'); }),
    mkSprite(18, 18, o => { o.r(6, 1, 6, 5, '#97a3b8'); o.r(6, 1, 1, 5, '#d0d8e6'); o.r(5, 6, 8, 2, '#e0a030'); for (let y = 8; y < 15; y++) { const hw = Math.round(3 + (y - 8) * 0.65); o.r(9 - hw, y, hw * 2, 1, '#6f7a8e'); o.p(9 - hw, y, '#a8b2c4'); } o.r(5, 15, 8, 2, '#22252e'); o.r(7, 15, 4, 1, '#ff8a2e'); }),
    mkSprite(18, 18, o => { o.r(8, 1, 2, 2, '#e8443a'); o.r(7, 3, 4, 2, '#e8443a'); o.r(6, 5, 6, 8, '#eef0f6'); o.r(6, 5, 1, 8, '#fff'); o.r(11, 5, 1, 8, '#b8c0d0'); o.r(8, 7, 2, 2, '#49c8f0'); o.r(4, 10, 2, 5, '#e8443a'); o.r(12, 10, 2, 5, '#e8443a'); o.r(7, 13, 4, 2, '#555c6c'); o.r(8, 15, 2, 2, '#ffb43f'); }),
    mkSprite(18, 18, o => { o.r(3, 5, 12, 9, '#7c8798'); o.r(3, 5, 12, 1, '#b4bfd0'); o.r(3, 13, 12, 1, '#4d5665'); o.r(3, 5, 1, 9, '#9aa6b8'); o.p(4, 6, '#22252e'); o.p(13, 6, '#22252e'); o.p(4, 12, '#22252e'); o.p(13, 12, '#22252e'); for (let i = 0; i < 5; i++) o.p(6 + i, 11 - i, '#c8d2e2'); o.r(8, 2, 2, 3, '#7c8798'); }),
    mkSprite(18, 18, o => { o.r(3, 3, 4, 12, '#2f9fd0'); o.r(3, 11, 12, 4, '#2f9fd0'); o.r(4, 3, 1, 9, '#8fd8f4'); o.r(5, 12, 10, 1, '#8fd8f4'); o.r(6, 3, 1, 8, '#1b6f98'); o.r(7, 14, 8, 1, '#1b6f98'); o.r(2, 2, 6, 2, '#f0c040'); o.r(14, 10, 2, 6, '#f0c040'); }),
  ];
  const crt = (f) => mkSprite(16, 16, o => { o.e(8, 14, 5, 1, SH); o.d(8, 8, 5, '#b04cb8'); o.d(8, 9, 3, '#e59be0'); o.r(5, 5, 2, 3, '#fff'); o.r(9, 5, 2, 3, '#fff'); o.p(6, 6, '#111'); o.p(10, 6, '#111'); o.p(5, 2, '#b04cb8'); o.p(4, 1, '#ffe06a'); o.p(11, 2, '#b04cb8'); o.p(12, 1, '#ffe06a'); if (f) { o.r(5, 13, 2, 2, '#6a2472'); o.r(10, 12, 2, 2, '#6a2472'); } else { o.r(5, 12, 2, 2, '#6a2472'); o.r(10, 13, 2, 2, '#6a2472'); } });
  SP.crt = [crt(0), crt(1)];
  SP.rocket = rocketSprite({ body: '#f2f4fa', hi: '#ffffff', shade: '#b8c0d0', nose: '#e8443a', win: '#4fd0ff', dark: '#2a2f3a' }, false);
  SP.wreck = rocketSprite({ body: '#8a5a3c', hi: '#a8744e', shade: '#5e3a26', nose: '#6e3526', win: '#26343a', dark: '#1e1a1c' }, true);
}

// ------------------------------------------------------------ characters
function drawBug(x, y, face, phase, moving, hurt) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-face); ctx.scale(1.15, 1.15);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(-1, 0, 12, 9, 0, 0, 6.2832); ctx.fill();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? '#b4631f' : '#2a1206'; ctx.lineWidth = pass ? 0.9 : 2;
    for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 4; i++) {
      const ax = 5 - i * 2.5, ay = s * 2.4, base = [0.75, 1.25, 1.8, 2.35][i];
      const sw = moving ? Math.sin(phase + (i % 2 ? Math.PI : 0) + (s > 0 ? 0 : Math.PI)) * 0.3 : 0;
      const a1 = (base + sw) * s, kx = ax + Math.cos(a1) * 6.5, ky = ay + Math.sin(a1) * 6.5;
      const a2 = a1 + (i < 2 ? -0.55 : 0.55) * s, fx2 = kx + Math.cos(a2) * 6, fy2 = ky + Math.sin(a2) * 6;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(kx, ky); ctx.lineTo(fx2, fy2); ctx.stroke();
    }
  }
  let g = ctx.createRadialGradient(-8.5, -1.5, 1, -6.5, 0, 8); g.addColorStop(0, '#ffcc66'); g.addColorStop(0.5, '#d47a1c'); g.addColorStop(1, '#6a2f08');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-6.5, 0, 7, 5.3, 0, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = 'rgba(70,28,4,0.6)'; ctx.lineWidth = 0.9;
  for (const sx of [-10, -7.2, -4.4]) { ctx.beginPath(); ctx.moveTo(sx, -4); ctx.quadraticCurveTo(sx + 1.5, 0, sx, 4); ctx.stroke(); }
  g = ctx.createRadialGradient(1.5, -1, 0.5, 2.5, 0, 5); g.addColorStop(0, '#f0a040'); g.addColorStop(1, '#8a4410');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(2.5, 0, 4.6, 3.8, 0, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#5a2608'; ctx.beginPath(); ctx.ellipse(7.2, 0, 2.6, 2.8, 0, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = '#2a1206'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(9.2, -1.1); ctx.lineTo(11.3, -0.4); ctx.moveTo(9.2, 1.1); ctx.lineTo(11.3, 0.4); ctx.stroke();
  ctx.fillStyle = '#b6f8ff'; for (const e of [[8.6, -1.1, 0.9], [8.6, 1.1, 0.9], [7.5, -2.4, 0.7], [7.5, 2.4, 0.7]]) { ctx.beginPath(); ctx.arc(e[0], e[1], e[2], 0, 6.2832); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(-8.5, -2, 2.4, 1.1, -0.4, 0, 6.2832); ctx.fill();
  if (hurt) { ctx.fillStyle = 'rgba(255,30,40,0.55)'; ctx.beginPath(); ctx.ellipse(-1, 0, 12, 7, 0, 0, 6.2832); ctx.fill(); }
  ctx.restore();
}
function blobPath(x, y, size, t, seed, dir, stretch) {
  const n = 11, pts = [];
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.2832;
    let rad = size * (10.5 + 2.6 * Math.sin(t * 2.3 + k * 2.1 + seed) + 1.6 * Math.sin(t * 3.7 + k * 4.3 + seed * 2));
    rad *= 1 + stretch * Math.max(0, Math.cos(a - dir));
    pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.86]);
  }
  ctx.beginPath();
  for (let k = 0; k < n; k++) { const p = pts[k], q = pts[(k + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (k === 0) ctx.moveTo((pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2); ctx.quadraticCurveTo(p[0], p[1], mx, my); }
  ctx.closePath();
}
function drawSlime(x, y, size, t, seed, dir, webbed, corroding) {
  ctx.save();
  // slime trail
  ctx.fillStyle = 'rgba(6,3,10,0.75)';
  for (let i = 0; i < 4; i++) { const a = dir + Math.PI + (i - 1.5) * 0.45, l = size * (12 + 5 * Math.sin(t * 1.7 + i * 2 + seed)); ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.86, size * 3.2, size * 2.2, a, 0, 6.2832); ctx.fill(); }
  // tendrils
  ctx.strokeStyle = '#07040c'; ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) { const a = dir + i * 0.5, l = size * (15 + 4 * Math.sin(t * 5 + i * 1.9 + seed)); ctx.lineWidth = size * 2.6; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * size * 6, y + Math.sin(a) * size * 6); ctx.quadraticCurveTo(x + Math.cos(a + 0.3 * Math.sin(t * 3 + i)) * l * 0.8, y + Math.sin(a + 0.3 * Math.sin(t * 3 + i)) * l * 0.8, x + Math.cos(a) * l, y + Math.sin(a) * l * 0.9); ctx.stroke(); }
  // body
  blobPath(x, y, size, t, seed, dir, 0.22);
  const g = ctx.createRadialGradient(x - 3 * size, y - 4 * size, 1, x, y, 14 * size); g.addColorStop(0, '#2a1838'); g.addColorStop(0.45, '#0e0816'); g.addColorStop(1, '#030106');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#3a1858'; ctx.lineWidth = 1; ctx.stroke();
  // oily sheen
  ctx.strokeStyle = 'rgba(150,100,210,0.75)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x - 1 * size, y - 1 * size, 7.5 * size, 3.5, 4.6); ctx.stroke();
  ctx.strokeStyle = 'rgba(120,200,120,0.35)'; ctx.beginPath(); ctx.arc(x + 1 * size, y + 1 * size, 6 * size, 0.4, 1.3); ctx.stroke();
  // pustules
  for (let i = 0; i < 5; i++) {
    const ph = (t * 0.55 + i * 0.37 + seed) % 1, bx = x + Math.cos(i * 2.4 + seed) * 6.5 * size, by = y + Math.sin(i * 2.4 + seed) * 5 * size;
    if (ph < 0.85) { const r = ph * 3.6 * size; ctx.fillStyle = '#1c0f2a'; ctx.strokeStyle = '#5a3a8a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(bx, by, r, 0, 6.2832); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(200,170,255,0.7)'; ctx.fillRect(bx - r * 0.4, by - r * 0.5, 1, 1); }
    else { ctx.fillStyle = '#7a56a8'; for (let k = 0; k < 5; k++) { const a = k * 1.26, d = (ph - 0.85) * 40 * size; ctx.fillRect(bx + Math.cos(a) * d, by + Math.sin(a) * d, 1, 1); } }
  }
  // eyes
  const eyes = [[-3.5, -3, 2.7], [4, -2.5, 1.9], [0.5, 3, 2.2], [-6, 2, 1.4], [6.5, 2.5, 1.1]];
  for (let i = 0; i < eyes.length; i++) {
    const e = eyes[i], ex = x + e[0] * size, ey = y + e[1] * size, er = e[2] * size;
    ctx.fillStyle = '#b9b45e'; ctx.beginPath(); ctx.arc(ex, ey, er, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(150,40,40,0.8)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(ex - er, ey); ctx.lineTo(ex, ey + er * 0.3); ctx.stroke();
    const pa = t * (0.9 + i * 0.6) + i * 2; ctx.fillStyle = '#08040a'; ctx.beginPath(); ctx.arc(ex + Math.cos(pa) * er * 0.4, ey + Math.sin(pa) * er * 0.4, er * 0.45, 0, 6.2832); ctx.fill();
  }
  // mouth
  const mo = 1.2 + 1.1 * Math.abs(Math.sin(t * 3.1 + seed)), mx = x + 1.5 * size, my = y + 6.3 * size;
  ctx.fillStyle = '#5a0d1c'; ctx.beginPath(); ctx.ellipse(mx, my, 4.2 * size, mo * size, 0.1, 0, 6.2832); ctx.fill();
  ctx.fillStyle = '#e8e2c8'; for (let k = -2; k <= 2; k++) ctx.fillRect(mx + k * 1.6 * size - 0.5, my - mo * size, 1, Math.max(1, mo * size * 0.7));
  if (corroding) { ctx.fillStyle = 'rgba(170,255,140,0.8)'; for (let k = 0; k < 4; k++) ctx.fillRect(x + Math.cos(dir + (k - 1.5) * 0.4) * 14 * size + Math.sin(t * 20 + k) * 2, y + Math.sin(dir + (k - 1.5) * 0.4) * 12 * size - ((t * 14 + k * 3) % 6), 1, 1); }
  if (webbed) { ctx.strokeStyle = 'rgba(245,245,255,0.9)'; ctx.lineWidth = 1; for (let k = 0; k < 4; k++) { const a = k * 0.8 + seed; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 12 * size, y + Math.sin(a) * 10 * size); ctx.lineTo(x - Math.cos(a) * 12 * size, y - Math.sin(a) * 10 * size); ctx.stroke(); } }
  ctx.restore();
}
function drawSplit(x, y, t, k, sc) { // k: split progress 0→1
  const off = (4 + k * 15) * sc, bulge = (1 + 0.25 * Math.sin(k * 20) * (1 - k)) * sc;
  ctx.strokeStyle = '#0a0610'; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) { ctx.lineWidth = Math.max(0.6, 3.2 * (1 - k)); ctx.beginPath(); ctx.moveTo(x - off * 0.6, y + i * 4); ctx.quadraticCurveTo(x, y + i * 4 + 3 * Math.sin(t * 9 + i) + 5 * k, x + off * 0.6, y + i * 4); ctx.stroke(); }
  drawSlime(x - off, y, 1.25 * bulge, t, 1.3, Math.PI, false, false);
  drawSlime(x + off, y, 1.25 * bulge, t + 3, 4.1, 0, false, false);
  ctx.fillStyle = '#7a56a8'; for (let i = 0; i < 8; i++) ctx.fillRect(x + Math.sin(i * 7.1 + t * 13) * 5, y + Math.cos(i * 3.3 + t * 11) * 8, 1, 1);
}

// ------------------------------------------------------------ per-frame drawing
function smooth(v) { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); }
let TNOW = 0;
function render(t) {
  TNOW = t;
  const st = G.state;
  if (st === 'title') setCam(4.5, 128);
  else if (st === 'launch' || st === 'win') { const k = smooth((G.launchT - 2.6) / 4.6); setCam(CAM_D0 + (5 - CAM_D0) * k, LIMB0 + (96 - LIMB0) * k); }
  else setCam(CAM_D0, LIMB0);
  const zoomed = CAM.D > CAM_D0 + 0.4, minZ = CAM.limbZ + 0.03;
  let shx = 0, shy = 0;
  if (st === 'launch' && G.launchT > 0.5 && G.launchT < 4) { shx = (Math.random() - 0.5) * 3; shy = (Math.random() - 0.5) * 3; }
  renderWorld(t);
  ctx.save(); ctx.translate(Math.round(shx), Math.round(shy));
  const R = G.R, list = [];
  const sprite = (sp, sx, sy, s, baseOff) => { const w = sp.width * s, h = sp.height * s; ctx.drawImage(sp, Math.round(sx - w / 2), Math.round(sy + baseOff * s - h), Math.round(w), Math.round(h)); };
  for (let c = 0; c < NC; c++) {
    const o = OBJ[c], d = DECO[c]; if (!o && !d) continue;
    if (R[6] * CX[c] + R[7] * CY[c] + R[8] * CZ[c] < minZ) continue;
    proj(CX[c], CY[c], CZ[c]); const sx = PJ.x, sy = PJ.y, sc = PJ.s;
    if (sx < -24 || sx > VW + 24 || sy < -12 || sy > VH + 40) continue;
    if (o) list.push({ y: sy + 6, f: () => {
      const sp = o === TREE ? SP.tree[OVAR[c] % 3] : o === BUSH ? SP.bush[OVAR[c] & 1] : SP.fence;
      sprite(sp, sx, sy, sc, o === FENCE ? 9 : 8);
      if (o !== FENCE && WEBT[c] > 0 && !(WEBT[c] < 2 && ((t * 8) | 0) & 1)) {
        const h = sp.height * sc, w = sp.width * sc, y0 = sy + 8 * sc - h; ctx.strokeStyle = 'rgba(240,242,250,0.92)'; ctx.lineWidth = 1;
        ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(sx - w / 2, y0 + h * (k + 0.5) / 4); ctx.lineTo(sx + w / 2, y0 + h * (k + 1.2) / 4 - h * 0.3); ctx.moveTo(sx - w / 2 + w * k / 4, y0); ctx.lineTo(sx - w / 2 + w * (k + 1) / 4, y0 + h); } ctx.stroke();
      }
    } });
    else if (!zoomed && !BLACK[c]) list.push({ y: sy, f: () => sprite(SP.deco[d], sx, sy, sc, 5) });
  }
  const vis = (e) => { proj(e.x, e.y, e.z); return PJ.z > CAM.limbZ + 0.02 && PJ.x > -30 && PJ.x < VW + 30 && PJ.y > -30 && PJ.y < VH + 40; };
  const glow = (sx, sy, col, r) => { ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 5); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1; };
  for (const it of G.items) if (vis(it)) { const sx = PJ.x, sy = PJ.y, sc = PJ.s; list.push({ y: sy + 2, f: () => { glow(sx, sy, SP.itemCol[it.type], 10 * sc); sprite(SP.item[it.type], sx, sy + Math.sin(t * 3 + sx) * 1.5, Math.max(0.5, sc), 7); } }); }
  for (const p of G.parts) if (!p.got && !p.carried && vis(p)) { const sx = PJ.x, sy = PJ.y, sc = PJ.s; list.push({ y: sy + 3, f: () => { glow(sx, sy, '#ffe98a', 12 * sc); sprite(SP.part[p.kind], sx, sy + Math.sin(t * 2.5 + p.kind) * 1.5, Math.max(0.5, sc), 8); } }); }
  const cr = G.creature;
  if (cr && vis(cr)) { const sx = PJ.x, sy = PJ.y, sc = PJ.s; list.push({ y: sy + 4, f: () => {
    sprite(SP.crt[cr.tangle > 0 ? 0 : ((cr.phase | 0) & 1)], sx, sy, Math.max(0.5, sc), 7);
    if (cr.carrying) { glow(sx, sy - 13 * sc, '#ffe98a', 8 * sc); sprite(SP.part[4], sx, sy - 9 * sc, 0.75 * sc, 8); }
    if (cr.tangle > 0) { ctx.strokeStyle = 'rgba(245,245,255,0.95)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(sx - 8, sy - 12 + k * 4); ctx.lineTo(sx + 8, sy - 8 + k * 4); ctx.moveTo(sx + 8, sy - 12 + k * 4); ctx.lineTo(sx - 8, sy - 8 + k * 4); } ctx.stroke(); }
  } }); }
  for (const s of G.slimes) if (vis(s)) {
    const sx = PJ.x, sy = PJ.y, sc = PJ.s, dir = Math.atan2(VH / 2 - sy, VW / 2 - sx);
    list.push({ y: sy + 9, f: () => { if (s.split > 0) drawSplit(sx, sy, t, 1 - s.split / CFG.SPLIT_T, sc); else if (zoomed) { ctx.fillStyle = '#05020a'; ctx.beginPath(); ctx.arc(sx, sy, 3, 0, 6.2832); ctx.fill(); } else drawSlime(sx, sy, s.size * 1.5 * sc, t, s.seed, dir, s.slow > 0, s.corrode >= 0); } });
  }
  if (G.wreck && vis(G.wreck)) {
    const sx = PJ.x, sy = PJ.y, sc = PJ.s, lt = G.launchT, fixed = st === 'launch' || st === 'win';
    list.push({ y: sy + 10, f: () => {
      if (!fixed) {
        const rr = CFG.REPAIR_RADIUS * CELL_ANG * SCALE0 * sc;
        ctx.strokeStyle = G.repairing ? 'rgba(120,255,200,0.9)' : 'rgba(255,200,80,0.8)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.lineDashOffset = -t * 12; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + 6, 20, 6, 0, 0, 6.2832); ctx.fill();
        ctx.save(); ctx.translate(sx, sy + 2); ctx.rotate(1.25); ctx.scale(sc, sc); ctx.drawImage(SP.wreck, -12, -22); ctx.restore();
        for (let k = 0; k < 4; k++) { const ph = (t * 0.5 + k * 0.25) % 1; ctx.fillStyle = 'rgba(90,90,100,' + (0.5 * (1 - ph)).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(sx - 8 + Math.sin(k * 3 + t) * 3, sy - 6 - ph * 26, 2 + ph * 5, 0, 6.2832); ctx.fill(); }
        if (G.repairing) { ctx.fillStyle = '#ffe06a'; for (let k = 0; k < 3; k++) ctx.fillRect(sx + Math.sin(t * 17 + k * 2) * 12, sy - 4 + Math.cos(t * 13 + k) * 8, 1, 1); }
      } else {
        const rise = lt > 2.6 ? Math.pow(lt - 2.6, 2) * 13 : 0, rs = Math.max(0.55, sc), y0 = sy + 6 - rise;
        const fl = lt > 0.6 ? (lt > 2.6 ? 26 : 8) * (0.7 + 0.3 * Math.random()) * rs : 0;
        if (fl > 0) { ctx.fillStyle = '#ff8a2e'; ctx.beginPath(); ctx.moveTo(sx - 4 * rs, y0 - 2); ctx.lineTo(sx + 4 * rs, y0 - 2); ctx.lineTo(sx, y0 + fl); ctx.fill(); ctx.fillStyle = '#fff2a8'; ctx.beginPath(); ctx.moveTo(sx - 2 * rs, y0 - 2); ctx.lineTo(sx + 2 * rs, y0 - 2); ctx.lineTo(sx, y0 + fl * 0.55); ctx.fill(); }
        if (lt > 0.6 && lt < 6) for (let k = 0; k < 7; k++) { const ph = (lt * 0.9 + k * 0.15) % 1; ctx.fillStyle = 'rgba(225,225,235,' + (0.55 * (1 - ph)).toFixed(2) + ')'; ctx.beginPath(); ctx.arc(sx + (k - 3) * 6 * ph * 2, sy + 8 - ph * 5, 3 + ph * 8, 0, 6.2832); ctx.fill(); }
        const w = SP.rocket.width * rs, h = SP.rocket.height * rs; ctx.drawImage(SP.rocket, Math.round(sx - w / 2), Math.round(y0 - h), Math.round(w), Math.round(h));
      }
    } });
  }
  const showBug = st === 'play' || st === 'dead' || (st === 'launch' && G.launchT < 0.5);
  if (showBug) list.push({ y: VH / 2 + 3, f: () => drawBug(VW / 2, VH / 2, G.face, G.walkPhase, G.moving, G.hurtT > 0 && ((t * 20) | 0) & 1) });
  list.sort((a, b) => a.y - b.y);
  for (const e of list) e.f();
  // silk in flight
  for (const p of G.proj) if (vis(p)) { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(VW / 2 + Math.cos(G.face) * 12, VH / 2 - Math.sin(G.face) * 12); ctx.lineTo(PJ.x, PJ.y); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(PJ.x, PJ.y, 2.2, 0, 6.2832); ctx.fill(); }
  // effects
  for (const f of G.fx) if (vis(f)) {
    const sx = PJ.x, sy = PJ.y, k = f.t / 0.5;
    if (f.type === 'burst') { ctx.strokeStyle = 'rgba(255,255,255,' + (1 - k).toFixed(2) + ')'; ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i * 0.628 + 0.3, l0 = 3 + k * 8, l1 = 8 + k * 22; ctx.moveTo(sx + Math.cos(a) * l0, sy + Math.sin(a) * l0); ctx.lineTo(sx + Math.cos(a) * l1, sy + Math.sin(a) * l1); } ctx.stroke(); ctx.beginPath(); ctx.arc(sx, sy, 4 + k * 12, 0, 6.2832); ctx.stroke(); }
    else if (f.type === 'web' || f.type === 'puff') { ctx.strokeStyle = (f.type === 'web' ? 'rgba(255,255,255,' : 'rgba(170,170,180,') + (0.8 * (1 - k)).toFixed(2) + ')'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, 3 + k * 12, 0, 6.2832); ctx.stroke(); }
    else if (f.type === 'poof') { for (let i = 0; i < 12; i++) { const a = i * 0.524, d = k * 22; ctx.fillStyle = i % 2 ? '#c9c2b0' : '#2aa080'; ctx.fillRect(sx + Math.cos(a) * d, sy - 6 + Math.sin(a) * d * 0.7 + k * k * 10, 2, 2); } }
    else if (f.type === 'pickup' || f.type === 'sparkle') { ctx.fillStyle = f.type === 'pickup' ? '#ffe98a' : '#7ff8d8'; for (let i = 0; i < 8; i++) { const a = i * 0.785, d = 4 + k * 16; ctx.fillRect(sx + Math.cos(a) * d, sy + Math.sin(a) * d - k * 8, 2, 2); } }
    else if (f.type === 'boom') { const kk = f.t / 1.2; ctx.strokeStyle = 'rgba(255,255,255,' + (1 - kk).toFixed(2) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sx, sy, kk * 150, 0, 6.2832); ctx.stroke(); }
  }
  ctx.restore();
  if (st === 'launch' && G.launchT < 0.6) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - G.launchT / 0.6).toFixed(2) + ')'; ctx.fillRect(0, 0, VW, VH); }
  if (st === 'play') { drawPointer(t); if (G.hurtT > 0) { ctx.fillStyle = 'rgba(255,20,40,0.5)'; const b = 5 + (((t * 16) | 0) & 1) * 2; ctx.fillRect(0, 0, VW, b); ctx.fillRect(0, VH - b, VW, b); ctx.fillRect(0, b, b, VH - 2 * b); ctx.fillRect(VW - b, b, b, VH - 2 * b); } }
  if (st === 'play' || st === 'dead') drawGlobe(t);
}
function drawPointer(t) {
  let tx, ty, tz, col;
  if (G.wreck) { tx = G.wreck.x; ty = G.wreck.y; tz = G.wreck.z; col = '#ffb43f'; }
  else if (G.sincePart > CFG.HINT_WAIT) {
    let bd = 1e9; for (const p of G.parts) if (!p.got) { const d = angCells(p.x, p.y, p.z, G.px, G.py, G.pz); if (d < bd) { bd = d; tx = p.x; ty = p.y; tz = p.z; } }
    if (bd > 1e8) return; col = '#7ff8ff';
  } else return;
  const R = G.R, vx = R[0] * tx + R[1] * ty + R[2] * tz, vy = R[3] * tx + R[4] * ty + R[5] * tz, vz = R[6] * tx + R[7] * ty + R[8] * tz;
  const l = Math.hypot(vx, vy); if (l < 0.02) return;
  proj(tx, ty, tz); if (PJ.z > CAM.limbZ + 0.05 && Math.hypot(PJ.x - VW / 2, PJ.y - VH / 2) < 50) return;   // already close by
  const a = Math.atan2(-vy, vx), rr = 34 + Math.sin(t * 6) * 2, x = VW / 2 + Math.cos(a) * rr, y = VH / 2 + Math.sin(a) * rr;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#10121c'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6); ctx.fill();
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(-4, 4.5); ctx.fill(); ctx.restore();
}
function drawGlobe(t) {
  const gx = 30, gy = VH - 30, r = 22;
  ctx.fillStyle = 'rgba(8,10,20,0.75)'; ctx.beginPath(); ctx.arc(gx, gy, r + 4, 0, 6.2832); ctx.fill();
  const g = ctx.createRadialGradient(gx - 7, gy - 7, 2, gx, gy, r); g.addColorStop(0, '#2c9a8c'); g.addColorStop(1, '#123a4a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = 'rgba(160,240,225,0.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.ellipse(gx, gy, r, r * 0.32, 0, 0, 6.2832); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(gx, gy, r * 0.42, r, 0, 0, 6.2832); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(gx - r * 0.87, gy - r * 0.5); ctx.lineTo(gx + r * 0.87, gy - r * 0.5); ctx.moveTo(gx - r * 0.87, gy + r * 0.5); ctx.lineTo(gx + r * 0.87, gy + r * 0.5); ctx.stroke();
  ctx.strokeStyle = '#8fe8da'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 6.2832); ctx.stroke();
  const x = gx + G.px * r, y = gy - G.py * r, front = G.pz >= 0;
  if (front) { ctx.fillStyle = ((t * 4) | 0) & 1 ? '#ffffff' : '#ffb43f'; ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4); }
  else { ctx.strokeStyle = '#ffb43f'; ctx.strokeRect(Math.round(x) - 2.5, Math.round(y) - 2.5, 4, 4); }
}

// ------------------------------------------------------------ HUD
const $ = (id) => document.getElementById(id);
const HUD = { hp: $('hpf'), st: $('stf'), silk: $('silk'), parts: $('parts'), pcount: $('pcount'), ups: $('ups'), poll: $('poll'), repair: $('repair'), repf: $('repf'), toast: $('toast'), ov: $('ov'), hud: $('hud'), cool: $('cool') };
function buildHud() {
  HUD.silk.innerHTML = ''; for (let i = 0; i < CFG.SILK_CAP; i++) { const d = document.createElement('i'); d.appendChild(document.createElement('b')); HUD.silk.appendChild(d); }
  HUD.parts.innerHTML = ''; SP.part.forEach((sp) => { const im = document.createElement('img'); im.src = sp.toDataURL(); im.alt = ''; HUD.parts.appendChild(im); });
}
function updateHud() {
  const playing = G.state === 'play';
  HUD.hud.style.display = (playing || G.state === 'launch') ? 'block' : 'none';
  if (!playing && G.state !== 'launch') return;
  HUD.hp.style.width = (G.hp / CFG.HP * 100).toFixed(1) + '%';
  HUD.st.style.width = (G.stam * 100).toFixed(1) + '%'; HUD.st.parentNode.classList.toggle('low', G.exhausted);
  const segs = HUD.silk.children;
  for (let i = 0; i < segs.length; i++) segs[i].firstChild.style.width = (Math.max(0, Math.min(1, G.silk - i)) * 100).toFixed(0) + '%';
  HUD.silk.classList.toggle('hot', G.overheat > 0);
  HUD.cool.textContent = G.overheat > 0 ? 'cooling ' + G.overheat.toFixed(1) + 's' : '';
  const ims = HUD.parts.children; for (let i = 0; i < ims.length; i++) ims[i].classList.toggle('on', G.parts[i].got);
  HUD.pcount.textContent = G.got + '/5';
  const u = G.up, a = [];
  if (u.speed) a.push('Speed×' + u.speed); if (u.rate) a.push('Fire rate×' + u.rate); if (u.life) a.push('Web time×' + u.life); if (u.power) a.push('Power silk');
  if (G.purify > 0) a.push('Purify ' + Math.ceil(G.purify) + 's');
  HUD.ups.textContent = a.join(' · ');
  HUD.poll.textContent = 'Pollution ' + Math.round(G.blackCount / NC * 100) + '%';
  HUD.repair.style.display = G.wreck ? 'block' : 'none';
  if (G.wreck) { HUD.repf.style.width = (G.repair / CFG.REPAIR_T * 100).toFixed(1) + '%'; HUD.repair.classList.toggle('active', G.repairing); }
  HUD.toast.textContent = G.toastT > 0 ? G.toast : ''; HUD.toast.style.opacity = G.toastT > 0 ? Math.min(1, G.toastT * 2) : 0;
}
let shownState = '';
function fmtTime(s) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ' min ' + (r < 10 ? '0' : '') + r + ' s'; }
function updateOverlay() {
  if (G.state === shownState) return; shownState = G.state;
  const ov = HUD.ov;
  if (G.state === 'title') {
    ov.className = 'show';
    ov.innerHTML = '<h1>BLACK TIDE</h1><p class="sub">ALIEN PLANET SURVIVAL</p>' +
      '<div class="keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span><kbd>Shift</kbd> run</span><span><kbd>Space</kbd> shoot silk</span><span><kbd>G</kbd> web underfoot</span></div>' +
      '<p>A black slime never stops hunting you. Every cell it crosses turns toxic, and the poison slowly spreads.<br>Use your silk to slow it, bridge the poison and build walls. Find the 5 ship parts, repair the ship and escape the planet.</p>' +
      '<button id="go">Click here or press any key to start</button>';
    $('go').onclick = () => begin();
  } else if (G.state === 'dead') {
    ov.className = 'show dead';
    ov.innerHTML = '<h1>THE TIDE TOOK YOU</h1><p>Survived: ' + fmtTime(G.time) + '<br>Parts collected: ' + G.got + ' / 5<br>Planet polluted: ' + Math.round(G.blackCount / NC * 100) + '%</p><button id="go">Press R or click here to restart</button>';
    $('go').onclick = () => restart();
  } else if (G.state === 'win') {
    ov.className = 'show win';
    ov.innerHTML = '<h1>YOU ESCAPED</h1><p>Time: ' + fmtTime(G.time) + '<br>Planet pollution at lift-off: ' + Math.round(G.blackCount / NC * 100) + '%</p><button id="go">Press R or click here to play again</button>';
    $('go').onclick = () => restart();
  } else { ov.className = ''; ov.innerHTML = ''; }
}
function begin() { if (G.state === 'title') { startGame(); cv.focus(); } }
function restart() { newGame(); startGame(); }

// ------------------------------------------------------------ input and main loop
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'shift', ShiftRight: 'shift', Space: 'space', KeyG: 'g' };
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = KEYMAP[e.code];
  if (k) { keys[k] = true; e.preventDefault(); }
  if (G.state === 'title' && !e.repeat) begin();
  else if ((G.state === 'dead' || G.state === 'win') && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) { keys[k] = false; e.preventDefault(); } });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function fit() {
  const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
  const w = $('wrap'); w.style.width = Math.floor(VW * s) + 'px'; w.style.height = Math.floor(VH * s) + 'px'; w.style.setProperty('--u', s + 'px');
}
window.addEventListener('resize', fit);
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts;
  update(dt); render(ts / 1000); updateHud(); updateOverlay();
  requestAnimationFrame(frame);
}
buildSprites(); newGame(); buildHud(); fit(); requestAnimationFrame(frame);
