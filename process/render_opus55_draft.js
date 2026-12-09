// ============================================================ rendering (vector, resolution independent)
// Everything is drawn in game units (VW × VH); the canvas backing store is CSS size × devicePixelRatio,
// so tiles, props and characters stay crisp at any size.
const VW = CFG.VIEW_W, VH = CFG.VIEW_H;
const CAM_D0 = CFG.CAM_DIST, LIMB0 = CFG.LIMB_PX;
const CAM = { D: CAM_D0, f: 1, limb: LIMB0, limbZ: 1 / CAM_D0, ox: 0, oy: 0 };
function setCam(D, limb, ox) { CAM.D = D; CAM.limb = limb; CAM.f = limb * Math.sqrt(D * D - 1); CAM.limbZ = 1 / D; CAM.ox = ox || 0; }
const SCALE0 = LIMB0 * Math.sqrt(CAM_D0 * CAM_D0 - 1) / (CAM_D0 - 1);   // game units per world unit under the player
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
let DS = 2;   // device pixels per game unit
const PJ = { x: 0, y: 0, z: 0, s: 1 };
const TAU = Math.PI * 2;
function proj(x, y, z) {
  const R = G.R, vz = R[6] * x + R[7] * y + R[8] * z, w = CAM.f / (CAM.D - vz);
  PJ.z = vz; PJ.s = w / SCALE0;
  PJ.x = VW / 2 + CAM.ox + w * (R[0] * x + R[1] * y + R[2] * z);
  PJ.y = VH / 2 + CAM.oy - w * (R[3] * x + R[4] * y + R[5] * z);
}
function hash1(n) { n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35); n ^= n >>> 16; return (n >>> 0) / 4294967296; }
function smooth(v) { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); }

// ------------------------------------------------------------ planet mesh: tile corners
const NV = N + 1, VPF = NV * NV;
const VX = new Float32Array(6 * VPF), VY = new Float32Array(6 * VPF), VZ = new Float32Array(6 * VPF);
const SX = new Float32Array(6 * VPF), SY = new Float32Array(6 * VPF), SZ = new Float32Array(6 * VPF);
for (let f = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
  const v = f * VPF + j * NV + i; pointAt(f, i, j, V3); VX[v] = V3[0]; VY[v] = V3[1]; VZ[v] = V3[2];
}
const CV0 = new Int32Array(NC);   // index of each cell's (i, j) corner
const CHASH = new Float32Array(NC), CHASH2 = new Float32Array(NC);
for (let c = 0; c < NC; c++) { const f = (c / NN) | 0, j = ((c % NN) / N) | 0, i = c % N; CV0[c] = f * VPF + j * NV + i; CHASH[c] = hash1(c * 7 + 3); CHASH2[c] = hash1(c * 13 + 11); }
function projectVerts() {
  const R = G.R, r0 = R[0], r1 = R[1], r2 = R[2], r3 = R[3], r4 = R[4], r5 = R[5], r6 = R[6], r7 = R[7], r8 = R[8];
  const cx = VW / 2 + CAM.ox, cy = VH / 2 + CAM.oy, D = CAM.D, f = CAM.f;
  for (let v = 0; v < 6 * VPF; v++) {
    const x = VX[v], y = VY[v], z = VZ[v], vz = r6 * x + r7 * y + r8 * z, w = f / (D - vz);
    SZ[v] = vz; SX[v] = cx + w * (r0 * x + r1 * y + r2 * z); SY[v] = cy - w * (r3 * x + r4 * y + r5 * z);
  }
}

// ------------------------------------------------------------ palette
// top = tile face, rim = the grout between tiles (same hue, deeper)
const PAL = [
  { top: [132, 234, 190], rim: [78, 182, 156] },   // mint meadow
  { top: [196, 170, 246], rim: [140, 112, 212] },  // lilac moss
  { top: [255, 216, 156], rim: [228, 164, 110] },  // apricot sand
  { top: [116, 210, 236], rim: [70, 150, 204] },   // lagoon aqua
];
const TAR = { top: [58, 34, 92], rim: [30, 16, 50] }, PAD = { top: [236, 238, 250], rim: [170, 176, 210] };
const LX = -0.46, LY = 0.62, LZ = 0.64;   // light direction, view space

// ------------------------------------------------------------ the planet
const Q = new Float32Array(8);   // inset tile corners (x0,y0,..,x3,y3)
function bil(u, v, o) {   // bilinear point on the inset tile
  const x = (Q[0] * (1 - u) + Q[2] * u) * (1 - v) + (Q[6] * (1 - u) + Q[4] * u) * v;
  const y = (Q[1] * (1 - u) + Q[3] * u) * (1 - v) + (Q[7] * (1 - u) + Q[5] * u) * v;
  o[0] = x; o[1] = y;
}
const B0 = [0, 0], B1 = [0, 0];
function quadPath(px, py, round) {   // rounded quad through 4 corners
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const a = (k + 3) & 3, b = (k + 1) & 3;
    const x = px[k], y = py[k];
    const sx = x + (px[a] - x) * round, sy = y + (py[a] - y) * round, ex = x + (px[b] - x) * round, ey = y + (py[b] - y) * round;
    if (k === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    ctx.quadraticCurveTo(x, y, ex, ey);
  }
  ctx.closePath();
}
const PXa = [0, 0, 0, 0], PYa = [0, 0, 0, 0], PXb = [0, 0, 0, 0], PYb = [0, 0, 0, 0];
const WEB_LIST = [], WEB_GREY = [];
function renderPlanet(t) {
  projectVerts();
  const R = G.R, cx = VW / 2 + CAM.ox, cy = VH / 2 + CAM.oy, limb = CAM.limb, lz = CAM.limbZ;
  // planet body (seen only as a thin ring at the very edge)
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, limb, 0, TAU);
  ctx.fillStyle = '#5a4fb0'; ctx.fill();
  ctx.clip();
  WEB_LIST.length = 0; WEB_GREY.length = 0;
  const blink = ((t * 8) | 0) & 1, far = CAM.D > 3;
  for (let c = 0; c < NC; c++) {
    const vzc = R[6] * CX[c] + R[7] * CY[c] + R[8] * CZ[c];
    if (vzc < lz + 0.01) continue;
    const v0 = CV0[c], ids = [v0, v0 + 1, v0 + NV + 1, v0 + NV];
    let minz = 9, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    for (let k = 0; k < 4; k++) { const v = ids[k]; PXa[k] = SX[v]; PYa[k] = SY[v]; if (SZ[v] < minz) minz = SZ[v]; if (SX[v] < minx) minx = SX[v]; if (SX[v] > maxx) maxx = SX[v]; if (SY[v] < miny) miny = SY[v]; if (SY[v] > maxy) maxy = SY[v]; }
    if (minz < lz - 0.004 || maxx < -4 || minx > VW + 4 || maxy < -4 || miny > VH + 4) continue;
    // lighting
    const nx = R[0] * CX[c] + R[1] * CY[c] + R[2] * CZ[c], ny = R[3] * CX[c] + R[4] * CY[c] + R[5] * CZ[c];
    const dl = nx * LX + ny * LY + vzc * LZ, edge = smooth((vzc - lz) / (1 - lz) * 3.2);
    let sh = (0.80 + 0.26 * (dl > 0 ? dl : 0)) * (0.82 + 0.18 * edge) * (0.97 + 0.06 * CHASH[c]);
    const blk = BLACK[c], pal = IMM[c] ? PAD : blk ? TAR : PAL[TER[c]];
    if (blk) sh = 0.85 + 0.3 * sh;
    // grout
    let rr = pal.rim[0] * sh, gg = pal.rim[1] * sh, bb = pal.rim[2] * sh;
    ctx.fillStyle = 'rgb(' + (rr > 255 ? 255 : rr | 0) + ',' + (gg > 255 ? 255 : gg | 0) + ',' + (bb > 255 ? 255 : bb | 0) + ')';
    ctx.beginPath(); ctx.moveTo(PXa[0], PYa[0]); ctx.lineTo(PXa[1], PYa[1]); ctx.lineTo(PXa[2], PYa[2]); ctx.lineTo(PXa[3], PYa[3]); ctx.closePath(); ctx.fill();
    // face (inset toward the centre)
    const mx = (PXa[0] + PXa[1] + PXa[2] + PXa[3]) / 4, my = (PYa[0] + PYa[1] + PYa[2] + PYa[3]) / 4, ins = far ? 0.9 : 0.86;
    for (let k = 0; k < 4; k++) { PXb[k] = mx + (PXa[k] - mx) * ins; PYb[k] = my + (PYa[k] - my) * ins; Q[k * 2] = PXb[k]; Q[k * 2 + 1] = PYb[k]; }
    rr = pal.top[0] * sh; gg = pal.top[1] * sh; bb = pal.top[2] * sh;
    ctx.fillStyle = 'rgb(' + (rr > 255 ? 255 : rr | 0) + ',' + (gg > 255 ? 255 : gg | 0) + ',' + (bb > 255 ? 255 : bb | 0) + ')';
    quadPath(PXb, PYb, 0.22); ctx.fill();
    const size = Math.max(maxx - minx, maxy - miny);
    if (blk && !far && size > 6) {
      // slow bubbles rising out of the tar
      if (CHASH2[c] < 0.4) {
        const ph = (t * 0.32 + CHASH[c] * 7) % 1, u = 0.3 + 0.4 * CHASH2[c] * 2.5 % 0.4 + 0.1, v = 0.35 + 0.3 * CHASH[c];
        bil(u, v, B0); const rad = size * (0.05 + 0.1 * ph);
        if (ph < 0.86) { ctx.fillStyle = 'rgba(116,72,186,0.9)'; ctx.beginPath(); ctx.arc(B0[0], B0[1], rad, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(214,186,255,0.8)'; ctx.beginPath(); ctx.arc(B0[0] - rad * 0.35, B0[1] - rad * 0.35, rad * 0.32, 0, TAU); ctx.fill(); }
        else { ctx.strokeStyle = 'rgba(190,150,255,' + ((1 - ph) * 5).toFixed(2) + ')'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(B0[0], B0[1], rad * 1.6, 0, TAU); ctx.stroke(); }
      } else if (CHASH2[c] > 0.8) {   // oily sheen
        bil(0.35, 0.3, B0); ctx.fillStyle = 'rgba(150,110,230,0.35)'; ctx.beginPath(); ctx.ellipse(B0[0], B0[1], size * 0.16, size * 0.07, -0.5, 0, TAU); ctx.fill();
      }
    } else if (!blk && INF[c] > 0) {
      // the tar creeping in from one side, with a glowing front
      const a = Math.min(1, INF[c] * 1.15), k = INFK[c];
      const P = (s, u) => { if (k === 0) bil(s, u, B0); else if (k === 1) bil(1 - s, u, B0); else if (k === 2) bil(u, s, B0); else bil(u, 1 - s, B0); return [B0[0], B0[1]]; };
      const p0 = P(0, 0), p1 = P(a, 0), p2 = P(a, 1), p3 = P(0, 1);
      ctx.fillStyle = 'rgb(48,28,78)'; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
      const pm = P(a + 0.08 * Math.sin(t * 3 + c), 0.5); ctx.quadraticCurveTo(pm[0], pm[1], p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(178,120,255,0.95)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.quadraticCurveTo(pm[0], pm[1], p2[0], p2[1]); ctx.stroke();
    }
    if (IMM[c] && !far) {   // landing pad marks
      bil(0.5, 0.5, B0); ctx.strokeStyle = 'rgba(150,158,200,0.7)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(B0[0], B0[1], size * 0.18, size * 0.14, 0, 0, TAU); ctx.stroke();
    }
    if (WEBT[c] > 0 && !OBJ[c] && !(WEBT[c] < 2 && blink)) {
      const q = Q.slice(0); (WTOUCH[c] ? WEB_GREY : WEB_LIST).push(q);
    }
  }
  // webs, batched
  const webPath = (list) => {
    ctx.beginPath();
    for (const q of list) {
      Q.set(q);
      const L = (u0, v0, u1, v1) => { bil(u0, v0, B0); bil(u1, v1, B1); ctx.moveTo(B0[0], B0[1]); ctx.lineTo(B1[0], B1[1]); };
      L(0.04, 0.04, 0.96, 0.96); L(0.96, 0.04, 0.04, 0.96); L(0.5, 0.02, 0.5, 0.98); L(0.02, 0.5, 0.98, 0.5);
      for (const r of [0.17, 0.33]) {
        const pts = [[0.5 - r, 0.5], [0.5, 0.5 - r], [0.5 + r, 0.5], [0.5, 0.5 + r]];
        bil(pts[3][0], pts[3][1], B0); ctx.moveTo(B0[0], B0[1]);
        for (const p of pts) { bil(p[0], p[1], B1); const mxx = (B0[0] + B1[0]) / 2, myy = (B0[1] + B1[1]) / 2; bil(0.5, 0.5, B0); ctx.quadraticCurveTo(mxx + (B0[0] - mxx) * 0.25, myy + (B0[1] - myy) * 0.25, B1[0], B1[1]); B0[0] = B1[0]; B0[1] = B1[1]; }
      }
    }
  };
  ctx.lineCap = 'round';
  if (WEB_LIST.length) { webPath(WEB_LIST); ctx.strokeStyle = 'rgba(70,60,140,0.35)'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.05; ctx.stroke(); }
  if (WEB_GREY.length) { webPath(WEB_GREY); ctx.strokeStyle = 'rgba(205,200,225,0.85)'; ctx.lineWidth = 1; ctx.stroke(); }
  // soft light and atmosphere
  let g = ctx.createRadialGradient(cx - limb * 0.45, cy - limb * 0.55, limb * 0.05, cx - limb * 0.2, cy - limb * 0.25, limb * 1.25);
  g.addColorStop(0, 'rgba(255,255,255,0.20)'); g.addColorStop(0.5, 'rgba(255,255,255,0.04)'); g.addColorStop(1, 'rgba(40,20,120,0.20)');
  ctx.fillStyle = g; ctx.fillRect(cx - limb, cy - limb, limb * 2, limb * 2);
  g = ctx.createRadialGradient(cx, cy, limb * 0.86, cx, cy, limb);
  g.addColorStop(0, 'rgba(150,200,255,0)'); g.addColorStop(1, 'rgba(165,215,255,0.38)');
  ctx.fillStyle = g; ctx.fillRect(cx - limb, cy - limb, limb * 2, limb * 2);
  ctx.restore();
  g = ctx.createRadialGradient(cx, cy, limb * 0.98, cx, cy, limb * 1.12);
  g.addColorStop(0, 'rgba(150,210,255,0.55)'); g.addColorStop(0.35, 'rgba(130,170,255,0.18)'); g.addColorStop(1, 'rgba(120,140,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, limb * 1.12, 0, TAU); ctx.arc(cx, cy, limb * 0.98, 0, TAU, true); ctx.fill();
}

// ------------------------------------------------------------ space
let BG = null;
const STARS = []; { const r = mulberry32(4242); for (let i = 0; i < 230; i++) { const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u); STARS.push([s * Math.cos(a), s * Math.sin(a), u, 0.35 + r() * 0.9, r() * TAU, r() < 0.12 ? 1 : r() < 0.2 ? 2 : 0]); } }
function buildBackground() {
  BG = document.createElement('canvas'); BG.width = cv.width; BG.height = cv.height;
  const g = BG.getContext('2d'), W = BG.width, H = BG.height;
  let gr = g.createLinearGradient(0, 0, W * 0.3, H); gr.addColorStop(0, '#1a1a52'); gr.addColorStop(0.55, '#10123a'); gr.addColorStop(1, '#0a0b2a');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [[0.12, 0.18, 0.55, 'rgba(255,120,170,0.17)'], [0.92, 0.85, 0.6, 'rgba(70,220,210,0.13)'], [0.78, 0.08, 0.4, 'rgba(150,110,255,0.16)'], [0.3, 0.95, 0.45, 'rgba(110,140,255,0.12)']]) {
    gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
}
function drawSpace(t) {
  ctx.drawImage(BG, 0, 0, VW, VH);
  const R = G.R, cx = VW / 2 + CAM.ox, cy = VH / 2 + CAM.oy, K = 230;
  for (const s of STARS) {
    const vz = R[6] * s[0] + R[7] * s[1] + R[8] * s[2]; if (vz > -0.08) continue;
    const x = cx + (R[0] * s[0] + R[1] * s[1] + R[2] * s[2]) / -vz * K, y = cy - (R[3] * s[0] + R[4] * s[1] + R[5] * s[2]) / -vz * K;
    if (x < -2 || x > VW + 2 || y < -2 || y > VH + 2) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + s[4]);
    ctx.globalAlpha = 0.35 + 0.65 * tw; ctx.fillStyle = s[5] === 1 ? '#ffe2a8' : s[5] === 2 ? '#b9d4ff' : '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, s[3] * 0.7, 0, TAU); ctx.fill();
    if (s[3] > 1.1) { ctx.globalAlpha = 0.25 * tw; ctx.fillRect(x - s[3] * 2.2, y - 0.25, s[3] * 4.4, 0.5); ctx.fillRect(x - 0.25, y - s[3] * 2.2, 0.5, s[3] * 4.4); }
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------ props, drawn once as supersampled vector art
const ART_RES = 4;
function art(w, h, ax, ay, fn) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * ART_RES); c.height = Math.ceil(h * ART_RES);
  const g = c.getContext('2d'); g.scale(ART_RES, ART_RES); g.lineCap = 'round'; g.lineJoin = 'round'; fn(g);
  return { c, w, h, ax, ay };
}
function blit(a, x, y, s) { ctx.drawImage(a.c, x - a.ax * s, y - a.ay * s, a.w * s, a.h * s); }
const SHADOW = 'rgba(44,26,120,0.24)';
function circ(g, x, y, r, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
function ell(g, x, y, rx, ry, col, rot) { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); g.fill(); }
function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
function radial(g, x, y, r, stops) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); return gr; }
const AR = {};
function drawPartIcon(g, k) {   // in a 20 × 20 box
  if (k === 0) {   // gear
    g.save(); g.translate(10, 10); g.fillStyle = '#b7c3de';
    for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * TAU / 8); rrect(g, -1.9, -9, 3.8, 4.5, 1.2); g.fill(); g.restore(); }
    circ(g, 0, 0, 6.6, '#cfd8ec'); g.fillStyle = radial(g, 0, 0, 6.6, ['#ffffff', '#d4dcef', '#98a6c6']); g.beginPath(); g.arc(0, 0, 6.6, 0, TAU); g.fill();
    circ(g, 0, 0, 3, '#ffc94d'); circ(g, 0, 0, 1.4, '#7b6a3a'); g.restore();
  } else if (k === 1) {   // thruster
    g.fillStyle = radial(g, 10, 6, 6, ['#ffffff', '#c5cfe4', '#8d9abb']); rrect(g, 6, 2, 8, 6.5, 2); g.fill();
    rrect(g, 5, 8, 10, 2.6, 1.2); g.fillStyle = '#ff9f43'; g.fill();
    g.fillStyle = '#9aa7c6'; g.beginPath(); g.moveTo(6, 10.6); g.lineTo(14, 10.6); g.lineTo(16.5, 17); g.quadraticCurveTo(10, 18.6, 3.5, 17); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(7, 11); g.lineTo(8.6, 11); g.lineTo(7.2, 16.6); g.lineTo(5.4, 16.6); g.closePath(); g.fill();
    ell(g, 10, 17.4, 5.4, 1.4, '#5b6a91');
  } else if (k === 2) {   // mini rocket
    g.fillStyle = '#ff6b6b'; g.beginPath(); g.moveTo(10, 1.2); g.quadraticCurveTo(14.2, 4.4, 13.8, 7); g.lineTo(6.2, 7); g.quadraticCurveTo(5.8, 4.4, 10, 1.2); g.fill();
    g.fillStyle = radial(g, 9, 10, 6, ['#ffffff', '#f3f1ff', '#c9c6e6']); rrect(g, 6.2, 6.6, 7.6, 8.4, 2); g.fill();
    circ(g, 10, 10, 2.1, '#3fb6e8'); circ(g, 9.4, 9.4, 0.7, '#ffffff');
    g.fillStyle = '#ff6b6b'; g.beginPath(); g.moveTo(6.4, 11); g.quadraticCurveTo(3, 13.5, 3.4, 17); g.lineTo(6.4, 15); g.fill(); g.beginPath(); g.moveTo(13.6, 11); g.quadraticCurveTo(17, 13.5, 16.6, 17); g.lineTo(13.6, 15); g.fill();
    g.fillStyle = '#ffc94d'; g.beginPath(); g.moveTo(8, 15.4); g.lineTo(12, 15.4); g.quadraticCurveTo(10, 19.8, 8, 15.4); g.fill();
  } else if (k === 3) {   // metal plate
    g.save(); g.translate(10, 10); g.rotate(-0.18);
    const gr = g.createLinearGradient(-7, -7, 7, 7); gr.addColorStop(0, '#e9eef9'); gr.addColorStop(0.5, '#aeb9d4'); gr.addColorStop(1, '#8592b4');
    g.fillStyle = gr; rrect(g, -7.5, -6.5, 15, 13, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.moveTo(-3, -6.5); g.lineTo(0.5, -6.5); g.lineTo(-5, 6.5); g.lineTo(-7.5, 6.5); g.lineTo(-7.5, 3); g.closePath(); g.fill();
    for (const [x, y] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) { circ(g, x, y, 1.3, '#6f7ca0'); circ(g, x - 0.35, y - 0.35, 0.5, '#ffffff'); }
    g.restore();
  } else {   // plastic pipe
    g.strokeStyle = '#2a9fd6'; g.lineWidth = 5.4; g.beginPath(); g.moveTo(5, 3); g.lineTo(5, 11); g.quadraticCurveTo(5, 15, 9, 15); g.lineTo(17, 15); g.stroke();
    g.strokeStyle = '#8fe0ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(3.9, 4); g.lineTo(3.9, 11); g.quadraticCurveTo(3.9, 13.6, 6, 14); g.stroke();
    g.fillStyle = '#ffc94d'; rrect(g, 1.6, 1.4, 6.8, 3.4, 1.4); g.fill(); rrect(g, 15, 11.6, 3.4, 6.8, 1.4); g.fill();
  }
}
function itemIcon(g, k, col) {   // centred at 0,0, radius ~5
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 1.7;
  if (k === 'speed') { g.beginPath(); g.moveTo(-4.4, -3.6); g.lineTo(-1, 0); g.lineTo(-4.4, 3.6); g.moveTo(0.4, -3.6); g.lineTo(3.8, 0); g.lineTo(0.4, 3.6); g.stroke(); }
  else if (k === 'rate') { for (const y of [-3, 0, 3]) { g.beginPath(); g.moveTo(-4 + Math.abs(y) * 0.4, y); g.lineTo(2.2, y); g.stroke(); circ(g, 3.8, y, 1.1, col); } }
  else if (k === 'life') { g.lineWidth = 1.4; g.beginPath(); g.moveTo(-3.4, -4.4); g.lineTo(3.4, -4.4); g.lineTo(-3.4, 4.4); g.lineTo(3.4, 4.4); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(-2, 3.6); g.lineTo(2, 3.6); g.lineTo(0, 1.4); g.fill(); }
  else if (k === 'heal') { g.beginPath(); g.moveTo(0, 4.6); g.bezierCurveTo(-6.6, 0.4, -4.4, -5.6, 0, -2.4); g.bezierCurveTo(4.4, -5.6, 6.6, 0.4, 0, 4.6); g.fill(); }
  else if (k === 'purify') { g.beginPath(); g.moveTo(-0.8, -5); g.quadraticCurveTo(3.8, 0.4, 3, 2.2); g.arc(-0.8, 1.6, 3.8, 0.15, Math.PI - 0.2); g.quadraticCurveTo(-5, 0.4, -0.8, -5); g.fill(); circ(g, -2, 1.6, 1, '#ffffff'); g.lineWidth = 1; g.beginPath(); g.moveTo(4, -5); g.lineTo(4, -2); g.moveTo(2.5, -3.5); g.lineTo(5.5, -3.5); g.stroke(); }
  else { g.beginPath(); g.moveTo(1.4, -5.4); g.lineTo(-3.6, 0.8); g.lineTo(-0.2, 0.8); g.lineTo(-1.4, 5.4); g.lineTo(3.6, -1); g.lineTo(0.2, -1); g.closePath(); g.fill(); }
}
const ITEM_COL = { speed: '#ff9f1c', rate: '#5b7cff', life: '#16a9c9', heal: '#ff4f6d', purify: '#18b97a', power: '#ff6a1a' };
function buildArt() {
  AR.tree = [
    art(28, 38, 14, 35, g => {   // candy-floss tree
      ell(g, 14, 35, 9, 2.8, SHADOW);
      g.fillStyle = '#fff3e2'; rrect(g, 12.2, 19, 3.6, 16.5, 1.8); g.fill(); g.fillStyle = '#efcfae'; rrect(g, 14.4, 19, 1.4, 16.5, 0.7); g.fill();
      circ(g, 14, 14.5, 11.5, '#e85a8c'); circ(g, 13.2, 13.4, 10.6, '#ff86ad'); circ(g, 11.4, 11.2, 7.2, '#ffa3c2'); circ(g, 9.4, 8.8, 2.6, '#ffd3e2');
      circ(g, 20, 17, 2.2, '#ff6f9e'); circ(g, 7.8, 17.2, 1.6, '#ff6f9e');
    }),
    art(30, 36, 15, 33, g => {   // parasol mushroom tree
      ell(g, 15, 33, 9, 2.6, SHADOW);
      g.fillStyle = '#f6eeff'; g.beginPath(); g.moveTo(13, 33); g.quadraticCurveTo(12.4, 22, 13.8, 14); g.lineTo(17.4, 14); g.quadraticCurveTo(16.4, 22, 17.6, 33); g.closePath(); g.fill();
      g.fillStyle = '#d6c4f2'; g.beginPath(); g.moveTo(16.2, 14); g.lineTo(17.4, 14); g.quadraticCurveTo(16.4, 22, 17.6, 33); g.lineTo(16.4, 33); g.quadraticCurveTo(15.4, 22, 16.2, 14); g.fill();
      ell(g, 15, 15.6, 13.6, 3.4, '#2a9d9a');
      g.fillStyle = '#4fd1c5'; g.beginPath(); g.ellipse(15, 15, 13.6, 11, 0, Math.PI, TAU); g.fill();
      g.fillStyle = '#7fe6da'; g.beginPath(); g.ellipse(12.5, 11.5, 7.5, 5.2, -0.2, Math.PI * 1.05, TAU * 0.98); g.fill();
      circ(g, 9, 10, 1.9, '#ffffff'); circ(g, 16.5, 7, 1.5, '#ffffff'); circ(g, 22, 11.4, 1.7, '#ffffff'); circ(g, 5.2, 13.6, 1.1, '#ffffff');
    }),
    art(26, 38, 13, 35, g => {   // stacked gumdrop pine
      ell(g, 13, 35, 8, 2.6, SHADOW);
      g.fillStyle = '#f2d6b8'; rrect(g, 11.6, 27, 2.8, 8.5, 1.2); g.fill();
      const tiers = [[13, 27.5, 10.5, 5.2], [13, 20.5, 8.4, 4.8], [13, 13.8, 6.4, 4.4], [13, 7.6, 4, 3.6]];
      for (const [x, y, rx, ry] of tiers) { ell(g, x, y + 0.9, rx, ry, '#1f9e6a'); ell(g, x, y, rx, ry, '#3ccf8e'); ell(g, x - rx * 0.3, y - ry * 0.35, rx * 0.45, ry * 0.4, '#8ff0bf'); }
      circ(g, 13, 3.4, 1.8, '#ffd166');
    }),
  ];
  AR.bush = [
    art(28, 20, 14, 17, g => {
      ell(g, 14, 17, 11, 2.6, SHADOW);
      for (const [x, y, r] of [[7.5, 12, 5.6], [20.5, 12, 5.6], [14, 9, 7]]) { circ(g, x, y + 0.8, r, '#1f9e6a'); circ(g, x, y, r, '#37c486'); }
      circ(g, 11.4, 6.6, 3, '#86ecb8'); circ(g, 5.6, 10, 1.8, '#86ecb8');
      for (const [x, y] of [[9, 13], [17.5, 7.5], [21.5, 13.5], [13.5, 13.4]]) { circ(g, x, y, 1.5, '#ff5f8f'); circ(g, x - 0.45, y - 0.45, 0.5, '#ffd0de'); }
    }),
    art(28, 20, 14, 17, g => {
      ell(g, 14, 17, 11, 2.6, SHADOW);
      for (const [x, y, r] of [[7.5, 12, 5.6], [20.5, 12, 5.6], [14, 9, 7]]) { circ(g, x, y + 0.8, r, '#6a48c9'); circ(g, x, y, r, '#8f6ff0'); }
      circ(g, 11.4, 6.6, 3, '#c3b0ff'); circ(g, 5.6, 10, 1.8, '#c3b0ff');
      for (const [x, y] of [[9, 13], [17.5, 7.5], [21.5, 13.5], [13.5, 13.4]]) { circ(g, x, y, 1.5, '#ffd34d'); circ(g, x - 0.45, y - 0.45, 0.5, '#fff4c2'); }
    }),
  ];
  AR.fence = art(32, 24, 16, 20, g => {
    ell(g, 16, 20.5, 14, 2.4, SHADOW);
    g.fillStyle = '#e8873a'; rrect(g, 1, 7.6, 30, 3, 1.5); g.fill(); rrect(g, 1, 13.4, 30, 3, 1.5); g.fill();
    g.fillStyle = '#ffb46b'; rrect(g, 1, 7.6, 30, 1.3, 0.6); g.fill(); rrect(g, 1, 13.4, 30, 1.3, 0.6); g.fill();
    for (const x of [4, 16, 28]) { g.fillStyle = '#d9cdb8'; rrect(g, x - 2.4, 3.2, 4.8, 17.8, 2.4); g.fill(); g.fillStyle = '#fffaf0'; rrect(g, x - 2.4, 2.4, 4, 17.8, 2.2); g.fill(); }
  });
  AR.deco = [null,
    art(12, 12, 6, 11, g => { g.strokeStyle = '#2fae74'; g.lineWidth = 1; g.beginPath(); g.moveTo(6, 11); g.quadraticCurveTo(5.4, 8, 6, 5.6); g.stroke(); for (let i = 0; i < 5; i++) circ(g, 6 + Math.cos(i * 1.257) * 2, 4 + Math.sin(i * 1.257) * 2, 1.5, '#ff7eb0'); circ(g, 6, 4, 1.2, '#ffd166'); }),
    art(12, 12, 6, 11, g => { g.fillStyle = '#fff6ea'; rrect(g, 4.9, 5.5, 2.2, 5.5, 1); g.fill(); ell(g, 6, 5.6, 4.4, 2.8, '#36c6d8'); g.fillStyle = '#36c6d8'; g.beginPath(); g.ellipse(6, 5.4, 4.4, 4, 0, Math.PI, TAU); g.fill(); circ(g, 4.4, 3.6, 0.8, '#ffffff'); circ(g, 7.4, 2.8, 0.6, '#ffffff'); }),
    art(12, 12, 6, 11, g => { g.strokeStyle = '#2aa874'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(3, 11); g.quadraticCurveTo(2.4, 7, 1.2, 5); g.moveTo(6, 11); g.quadraticCurveTo(6.4, 6, 6.2, 3); g.moveTo(9, 11); g.quadraticCurveTo(9.8, 7.4, 11, 5.6); g.stroke(); }),
    art(12, 12, 6, 10, g => { ell(g, 5, 8.6, 3.6, 2.2, '#b8b2d8'); ell(g, 4.4, 7.8, 2.2, 1.1, '#e4e0f6'); ell(g, 9, 9.6, 1.8, 1.2, '#a59fcb'); }),
  ];
  AR.item = {};
  for (const k in ITEM_COL) AR.item[k] = art(22, 22, 11, 11, g => {
    circ(g, 11, 12, 9, 'rgba(44,26,120,0.18)');
    circ(g, 11, 11, 9, ITEM_COL[k]); g.fillStyle = radial(g, 11, 11, 7.6, ['#ffffff', '#ffffff', '#ecebff']); g.beginPath(); g.arc(11, 11, 7.6, 0, TAU); g.fill();
    g.save(); g.translate(11, 11); itemIcon(g, k, ITEM_COL[k]); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(7.6, 5.6, 3, 1.4, -0.6, 0, TAU); g.fill();
  });
  AR.part = []; for (let k = 0; k < 5; k++) AR.part.push(art(20, 20, 10, 10, g => drawPartIcon(g, k)));
  const rocket = (rust) => art(30, 50, 15, 46, g => {
    const body = rust ? '#b77a55' : '#fbf8ff', body2 = rust ? '#8a5638' : '#d9d3f2', red = rust ? '#7d3f34' : '#ff6b6b', red2 = rust ? '#5e2e27' : '#e0475a';
    g.fillStyle = red; g.beginPath(); g.moveTo(8.6, 30); g.quadraticCurveTo(1.4, 35, 2.4, 44); g.lineTo(9, 40); g.fill(); g.beginPath(); g.moveTo(21.4, 30); g.quadraticCurveTo(28.6, 35, 27.6, 44); g.lineTo(21, 40); g.fill();
    const gr = g.createLinearGradient(8, 0, 22, 0); gr.addColorStop(0, body); gr.addColorStop(0.65, body); gr.addColorStop(1, body2);
    g.fillStyle = gr; g.beginPath(); g.moveTo(15, 2); g.bezierCurveTo(24, 10, 23.2, 24, 21.6, 40); g.lineTo(8.4, 40); g.bezierCurveTo(6.8, 24, 6, 10, 15, 2); g.fill();
    g.fillStyle = red; g.beginPath(); g.moveTo(15, 2); g.bezierCurveTo(19.4, 5.6, 21, 9, 21.4, 12); g.lineTo(8.6, 12); g.bezierCurveTo(9, 9, 10.6, 5.6, 15, 2); g.fill();
    g.fillStyle = red2; rrect(g, 9.4, 40, 11.2, 3.6, 1.6); g.fill();
    circ(g, 15, 21, 4.4, rust ? '#5e2e27' : '#ffd166'); circ(g, 15, 21, 3.2, rust ? '#2e3a40' : '#4cc3f0'); circ(g, 13.8, 19.8, 1.1, 'rgba(255,255,255,0.85)');
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(11.4, 22, 1.2, 8, 0.04, 0, TAU); g.fill();
    if (rust) {
      const r = mulberry32(9);
      for (let i = 0; i < 9; i++) ell(g, 9.5 + r() * 11, 13 + r() * 25, 1 + r() * 1.8, 0.8 + r() * 1.2, r() < 0.5 ? '#6e3f2a' : '#d09a6c', r() * 3);
      g.fillStyle = '#3a2620'; g.beginPath(); g.moveTo(17, 28); g.lineTo(20.6, 26); g.lineTo(19.4, 31.4); g.lineTo(17.6, 30.6); g.closePath(); g.fill();
      g.strokeStyle = '#6b4636'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(10, 30); g.lineTo(13, 33); g.lineTo(12, 36); g.stroke();
    }
  });
  AR.rocket = rocket(false); AR.wreck = rocket(true);
}

// ------------------------------------------------------------ characters
// The hero: a round, coral, eight-legged alien. Drawn upright facing the viewer; its eyes and the
// ground marker show where it aims.
function drawAlien(x, y, s, t, fdx, fdy, phase, moving, hurt) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const bob = moving ? -Math.abs(Math.sin(phase)) * 1.6 : Math.sin(t * 2.2) * 0.5;
  // aim marker on the ground
  const ax = fdx, ay = -fdy * 0.62, al = Math.hypot(ax, ay) || 1, ux = ax / al, uy = ay / al;
  ctx.save(); ctx.translate(ux * 21, uy * 21 + 1); ctx.rotate(Math.atan2(uy, ux));
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(4.2, 0); ctx.quadraticCurveTo(-0.6, -1.2, -3, -4.2); ctx.quadraticCurveTo(-1.4, 0, -3, 4.2); ctx.quadraticCurveTo(-0.6, 1.2, 4.2, 0); ctx.fill(); ctx.restore();
  ell(ctx, 0, 1.2, 14, 4.6, 'rgba(44,26,120,0.3)');
  // eight legs
  ctx.lineCap = 'round';
  const roots = [[3, -4.6], [6, -5.6], [8.4, -7.2], [10, -9.4]], feet = [[6.4, 1.6], [11.6, 1], [16, -0.6], [18.6, -3.6]];
  for (let side = -1; side <= 1; side += 2) for (let i = 3; i >= 0; i--) {
    const lift = moving ? Math.max(0, Math.sin(phase * 1.0 + i * 1.6 + (side > 0 ? Math.PI : 0))) * 3 : 0;
    const rx = roots[i][0] * side, ry = roots[i][1] + bob * 0.6, fx2 = feet[i][0] * side, fy2 = feet[i][1] - lift;
    const kx = (rx + fx2) / 2 + side * 2.2, ky = Math.min(ry, fy2) - 6.4 - lift * 0.4;
    ctx.strokeStyle = i & 1 ? '#c93f6a' : '#d94d73'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.quadraticCurveTo(kx, ky, fx2, fy2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,170,180,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(rx, ry - 0.6); ctx.quadraticCurveTo(kx, ky - 0.8, fx2 - side * 0.6, fy2 - 0.9); ctx.stroke();
    ell(ctx, fx2, fy2 + 0.4, 2.1, 1.5, '#ffd2bf');
  }
  ctx.translate(0, bob);
  // antennae
  ctx.strokeStyle = '#e04f6e'; ctx.lineWidth = 1.4;
  const sw = Math.sin(t * 3 + phase * 0.5) * 1.2;
  ctx.beginPath(); ctx.moveTo(-3.6, -18.6); ctx.quadraticCurveTo(-5.2, -23, -7.2 + sw, -26.4); ctx.moveTo(3.6, -18.6); ctx.quadraticCurveTo(5.2, -23, 7.2 + sw, -26.4); ctx.stroke();
  for (const ex of [-7.2 + sw, 7.2 + sw]) { circ(ctx, ex, -26.6, 3.4, 'rgba(125,240,191,0.25)'); circ(ctx, ex, -26.6, 2.1, '#7df0bf'); circ(ctx, ex - 0.6, -27.2, 0.7, '#ffffff'); }
  // body
  const gr = ctx.createRadialGradient(-4.5, -16, 1.5, 0, -10.5, 13);
  gr.addColorStop(0, '#ffc2a6'); gr.addColorStop(0.45, '#ff8a70'); gr.addColorStop(1, '#ec5470');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, -10.4, 12, 10.6, 0, 0, TAU); ctx.fill();
  ell(ctx, 0, -4.8, 7.6, 3.6, 'rgba(255,214,190,0.55)');
  circ(ctx, -6, -16.4, 1.9, '#fff1dc'); circ(ctx, 5.6, -17.4, 1.5, '#fff1dc'); circ(ctx, 0.6, -19.4, 1.1, '#fff1dc'); circ(ctx, 9, -12.6, 1, '#fff1dc');
  // face
  const px = fdx * 1.3, py = -fdy * 1.2;
  for (const ex of [-4.3, 4.3]) {
    circ(ctx, ex, -10.6, 4, '#ffffff');
    circ(ctx, ex + px, -10.6 + py, 2.3, '#2b1b47');
    circ(ctx, ex + px - 0.9, -11.6 + py, 0.85, '#ffffff');
  }
  ell(ctx, -8.4, -6.8, 2, 1.2, 'rgba(255,92,128,0.45)'); ell(ctx, 8.4, -6.8, 2, 1.2, 'rgba(255,92,128,0.45)');
  ctx.strokeStyle = '#8a2a4a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -6.8, 1.8, 0.25, Math.PI - 0.25); ctx.stroke();
  if (hurt) { ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(0, -10.4, 12.4, 11, 0, 0, TAU); ctx.fill(); }
  ctx.restore();
}
function blobPath(x, y, size, t, seed, dir, stretch) {
  const n = 18, pts = [];
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU;
    let rad = size * 10.8 * (1 + 0.07 * Math.sin(a * 2 + t * 1.9 + seed) + 0.05 * Math.sin(a * 3 - t * 2.6 + seed * 2) + 0.03 * Math.sin(a * 5 + t * 4.1));
    rad *= 1 + stretch * Math.max(0, Math.cos(a - dir));
    pts.push([x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.84]);
  }
  ctx.beginPath();
  for (let k = 0; k < n; k++) { const p = pts[k], q = pts[(k + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (k === 0) ctx.moveTo((pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2); ctx.quadraticCurveTo(p[0], p[1], mx, my); }
  ctx.closePath();
}
function drawSlime(x, y, size, t, seed, dir, webbed, corroding) {
  ctx.save();
  // puddle and trail
  ell(ctx, x, y + 5 * size, 15 * size, 6.2 * size, 'rgba(30,12,56,0.45)');
  for (let i = 1; i <= 3; i++) { const l = size * (9 + i * 6), a = dir + Math.PI + Math.sin(t * 1.3 + i + seed) * 0.15; ell(ctx, x + Math.cos(a) * l, y + 4 * size + Math.sin(a) * l * 0.6, size * (6 - i * 1.2), size * (3 - i * 0.6), 'rgba(30,12,56,' + (0.42 - i * 0.1).toFixed(2) + ')'); }
  // body
  blobPath(x, y - 3 * size, size, t, seed, dir, 0.16);
  const g = ctx.createRadialGradient(x - 4 * size, y - 9 * size, size, x, y - 3 * size, 13 * size);
  g.addColorStop(0, '#5a3a90'); g.addColorStop(0.45, '#26163f'); g.addColorStop(1, '#100820');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(190,140,255,0.55)'; ctx.lineWidth = 1.1; ctx.stroke();
  // drips
  ctx.fillStyle = '#1a0e2e';
  for (let i = 0; i < 3; i++) { const ph = (t * 0.6 + i * 0.37 + seed) % 1, dx = x + (i - 1) * 6 * size, dy = y + 4.4 * size + ph * 4 * size; ctx.beginPath(); ctx.ellipse(dx, dy, 1.6 * size * (1 - ph * 0.5), 2.4 * size, 0, 0, TAU); ctx.fill(); }
  // gloss
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.ellipse(x - 4.8 * size, y - 11 * size, 3.6 * size, 1.7 * size, -0.5, 0, TAU); ctx.fill();
  circ(ctx, x - 1.2 * size, y - 12.4 * size, 0.9 * size, 'rgba(255,255,255,0.6)');
  // bubbles
  for (let i = 0; i < 4; i++) {
    const ph = (t * 0.5 + i * 0.29 + seed) % 1, bx = x + Math.cos(i * 2.4 + seed) * 6.4 * size, by = y - 3 * size + Math.sin(i * 2.4 + seed) * 5 * size;
    if (ph < 0.85) { const r = (0.6 + ph * 2.4) * size; circ(ctx, bx, by, r, '#3a2462'); circ(ctx, bx - r * 0.35, by - r * 0.35, r * 0.3, 'rgba(220,190,255,0.8)'); }
    else { ctx.strokeStyle = 'rgba(200,160,255,' + ((1 - ph) * 5).toFixed(2) + ')'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(bx, by, 3.6 * size, 0, TAU); ctx.stroke(); }
  }
  // eyes, all staring at the hero
  const lx = Math.cos(dir), ly = Math.sin(dir);
  const eyes = [[-4, -6.5, 2.9], [3.8, -7.4, 2.3], [0, -1.4, 1.9], [-7, -2, 1.4]];
  for (let i = 0; i < eyes.length; i++) {
    const e = eyes[i], ex = x + e[0] * size, ey = y + e[1] * size, er = e[2] * size;
    circ(ctx, ex, ey, er * 1.15, 'rgba(214,250,110,0.25)');
    circ(ctx, ex, ey, er, '#dcf36e');
    ctx.fillStyle = '#1a0b22'; ctx.beginPath(); ctx.ellipse(ex + lx * er * 0.35, ey + ly * er * 0.35, er * 0.28, er * 0.72, 0, 0, TAU); ctx.fill();
    circ(ctx, ex - er * 0.4, ey - er * 0.45, er * 0.22, '#ffffff');
  }
  // mouth
  const mo = 1 + 1.1 * Math.abs(Math.sin(t * 3.1 + seed)), mx = x + 3.4 * size, my = y + 1.6 * size;
  ctx.fillStyle = '#7a1838'; ctx.beginPath(); ctx.ellipse(mx, my, 3.4 * size, mo * size, 0.1, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff4e0'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(mx + k * 1.6 * size - 0.7 * size, my - mo * size + 0.2); ctx.lineTo(mx + k * 1.6 * size + 0.7 * size, my - mo * size + 0.2); ctx.lineTo(mx + k * 1.6 * size, my - mo * size + 1.4 * size); ctx.fill(); }
  if (corroding) for (let k = 0; k < 5; k++) { const ph = (t * 1.6 + k * 0.2) % 1, a = dir + (k - 2) * 0.35; circ(ctx, x + Math.cos(a) * 12 * size, y - 3 * size + Math.sin(a) * 10 * size - ph * 6, 0.9 * (1 - ph) + 0.3, 'rgba(170,255,140,' + (1 - ph).toFixed(2) + ')'); }
  if (webbed) { ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 4; k++) { const a = k * 0.8 + seed; ctx.moveTo(x + Math.cos(a) * 11 * size, y - 3 * size + Math.sin(a) * 9 * size); ctx.quadraticCurveTo(x, y - 3 * size + Math.sin(t + k) * 2, x - Math.cos(a) * 11 * size, y - 3 * size - Math.sin(a) * 9 * size); } ctx.stroke(); }
  ctx.restore();
}
function drawSplit(x, y, t, k, sc) {   // k: split progress 0 → 1
  const off = (4 + k * 15) * sc, bulge = (1 + 0.25 * Math.sin(k * 20) * (1 - k)) * sc;
  ctx.strokeStyle = '#1a0e2e'; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) { ctx.lineWidth = Math.max(0.6, 3.4 * (1 - k)); ctx.beginPath(); ctx.moveTo(x - off * 0.6, y - 3 + i * 3.4); ctx.quadraticCurveTo(x, y - 3 + i * 3.4 + 3 * Math.sin(t * 9 + i) + 5 * k, x + off * 0.6, y - 3 + i * 3.4); ctx.stroke(); }
  drawSlime(x - off, y, 1.25 * bulge, t, 1.3, Math.PI, false, false);
  drawSlime(x + off, y, 1.25 * bulge, t + 3, 4.1, 0, false, false);
  for (let i = 0; i < 8; i++) circ(ctx, x + Math.sin(i * 7.1 + t * 13) * 6, y - 4 + Math.cos(i * 3.3 + t * 11) * 9, 1, '#9b6be0');
}
function drawCritter(x, y, s, t, phase, tangled, carrying) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, 0, 0.6, 7, 2.2, SHADOW);
  const hop = tangled ? 0 : Math.abs(Math.sin(phase * 0.9)) * 2.2;
  ctx.translate(0, -hop);
  ell(ctx, -3, -0.6, 1.8, 1.2, '#7c3fa8'); ell(ctx, 3, -0.6, 1.8, 1.2, '#7c3fa8');
  ctx.strokeStyle = '#a95fd6'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-2, -9.5); ctx.quadraticCurveTo(-3.5, -13, -5, -13.4); ctx.moveTo(2, -9.5); ctx.quadraticCurveTo(3.5, -13, 5, -13.4); ctx.stroke();
  circ(ctx, -5, -13.4, 1.3, '#ffd166'); circ(ctx, 5, -13.4, 1.3, '#ffd166');
  const gr = ctx.createRadialGradient(-2, -8, 1, 0, -5.5, 7); gr.addColorStop(0, '#f4c6ff'); gr.addColorStop(1, '#b45fe0');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, -5.6, 6.2, 5.6, 0, 0, TAU); ctx.fill();
  circ(ctx, -2.2, -6.4, 1.7, '#ffffff'); circ(ctx, 2.2, -6.4, 1.7, '#ffffff'); circ(ctx, -2, -6.2, 0.9, '#2b1b47'); circ(ctx, 2.4, -6.2, 0.9, '#2b1b47');
  if (carrying) blit(AR.part[4], 0, -16, 0.62);
  if (tangled) { ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.9; ctx.beginPath(); for (let k = 0; k < 4; k++) { ctx.moveTo(-7.5, -11 + k * 3.2); ctx.quadraticCurveTo(0, -9 + k * 3.2 + Math.sin(k) * 2, 7.5, -10 + k * 3.2); } ctx.moveTo(-5, -12); ctx.lineTo(4, 0); ctx.moveTo(5, -12); ctx.lineTo(-4, 0); ctx.stroke(); }
  ctx.restore();
}

// ------------------------------------------------------------ per-frame drawing
let TNOW = 0;
function render(t) {
  TNOW = t;
  ctx.setTransform(DS, 0, 0, DS, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  const st = G.state;
  if (st === 'title') setCam(4.4, 132, 118);
  else if (st === 'launch' || st === 'win') { const k = smooth((G.launchT - 2.6) / 4.6); setCam(CAM_D0 + (5 - CAM_D0) * k, LIMB0 + (100 - LIMB0) * k, 118 * smooth((G.launchT - 6) / 2)); }
  else setCam(CAM_D0, LIMB0, 0);
  const zoomed = CAM.D > CAM_D0 + 0.4, minZ = CAM.limbZ + 0.03;
  let shx = 0, shy = 0;
  if (st === 'launch' && G.launchT > 0.5 && G.launchT < 4) { shx = (Math.random() - 0.5) * 3; shy = (Math.random() - 0.5) * 3; }
  ctx.save(); ctx.translate(shx, shy);
  drawSpace(t);
  renderPlanet(t);
  const R = G.R, list = [];
  const blinkOn = ((t * 8) | 0) & 1;
  for (let c = 0; c < NC; c++) {
    const o = OBJ[c], d = DECO[c]; if (!o && !d) continue;
    if (R[6] * CX[c] + R[7] * CY[c] + R[8] * CZ[c] < minZ) continue;
    proj(CX[c], CY[c], CZ[c]); const sx = PJ.x, sy = PJ.y, sc = PJ.s;
    if (sx < -30 || sx > VW + 30 || sy < -12 || sy > VH + 44) continue;
    if (o) {
      const a = o === TREE ? AR.tree[OVAR[c] % 3] : o === BUSH ? AR.bush[OVAR[c] & 1] : AR.fence;
      const webbed = o !== FENCE && WEBT[c] > 0 && !(WEBT[c] < 2 && blinkOn);
      list.push({ y: sy + 6 * sc, f: () => {
        blit(a, sx, sy + 6 * sc, sc);
        if (webbed) {
          const w = a.w * sc * 0.8, h = a.h * sc * 0.8, y0 = sy + 6 * sc - a.ay * sc + a.h * sc * 0.1;
          ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.9; ctx.beginPath();
          for (let k = 0; k < 4; k++) { ctx.moveTo(sx - w / 2, y0 + h * (k + 0.4) / 4); ctx.quadraticCurveTo(sx, y0 + h * (k + 0.2) / 4 + 3 * sc, sx + w / 2, y0 + h * (k + 0.9) / 4 - h * 0.2); }
          ctx.moveTo(sx - w * 0.4, y0); ctx.lineTo(sx + w * 0.3, y0 + h); ctx.moveTo(sx + w * 0.4, y0); ctx.lineTo(sx - w * 0.3, y0 + h); ctx.stroke();
        }
      } });
    } else if (!zoomed && !BLACK[c]) list.push({ y: sy, f: () => blit(AR.deco[d], sx, sy + 2 * sc, sc) });
  }
  const vis = (e) => { proj(e.x, e.y, e.z); return PJ.z > CAM.limbZ + 0.02 && PJ.x > -30 && PJ.x < VW + 30 && PJ.y > -30 && PJ.y < VH + 44; };
  const halo = (sx, sy, col, r) => { const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill(); };
  for (const it of G.items) if (vis(it)) {
    const sx = PJ.x, sy = PJ.y, sc = Math.max(0.5, PJ.s);
    list.push({ y: sy + 2, f: () => { ell(ctx, sx, sy + 2 * sc, 6 * sc, 2 * sc, SHADOW); const fy = sy - 8 * sc + Math.sin(t * 3 + sx) * 1.6 * sc; halo(sx, fy, 'rgba(255,255,255,0.55)', 14 * sc); blit(AR.item[it.type], sx, fy, sc); } });
  }
  for (const p of G.parts) if (!p.got && !p.carried && vis(p)) {
    const sx = PJ.x, sy = PJ.y, sc = Math.max(0.5, PJ.s);
    list.push({ y: sy + 3, f: () => { ell(ctx, sx, sy + 2 * sc, 7 * sc, 2.2 * sc, SHADOW); const fy = sy - 9 * sc + Math.sin(t * 2.5 + p.kind) * 1.6 * sc; halo(sx, fy, 'rgba(255,214,102,' + (0.55 + 0.2 * Math.sin(t * 4)).toFixed(2) + ')', 17 * sc); blit(AR.part[p.kind], sx, fy, sc * 1.05); } });
  }
  const cr = G.creature;
  if (cr && vis(cr)) { const sx = PJ.x, sy = PJ.y, sc = Math.max(0.5, PJ.s); list.push({ y: sy + 4, f: () => drawCritter(sx, sy + 2 * sc, sc, t, cr.phase, cr.tangle > 0, cr.carrying) }); }
  for (const s of G.slimes) if (vis(s)) {
    const sx = PJ.x, sy = PJ.y, sc = PJ.s, dir = Math.atan2(VH / 2 - 10 - sy, VW / 2 - sx);
    list.push({ y: sy + 9, f: () => {
      if (s.split > 0) drawSplit(sx, sy, t, 1 - s.split / CFG.SPLIT_T, sc);
      else if (zoomed) circ(ctx, sx, sy, 3.2, '#1a0e2e');
      else drawSlime(sx, sy, s.size * 1.45 * sc, t, s.seed, dir, s.slow > 0, s.corrode >= 0);
    } });
  }
  if (G.wreck && vis(G.wreck)) {
    const w = G.wreck, sx = PJ.x, sy = PJ.y, sc = PJ.s, lt = G.launchT, fixed = st === 'launch' || st === 'win';
    if (!fixed) {   // repair zone ring, traced on the sphere
      let e1x = -w.y, e1y = w.x, e1z = 0; let l = Math.hypot(e1x, e1y, e1z); if (l < 0.1) { e1x = 0; e1y = -w.z; e1z = w.y; l = Math.hypot(e1x, e1y, e1z); }
      e1x /= l; e1y /= l; e1z /= l; const e2x = w.y * e1z - w.z * e1y, e2y = w.z * e1x - w.x * e1z, e2z = w.x * e1y - w.y * e1x;
      const ra = CFG.REPAIR_RADIUS * CELL_ANG, cr0 = Math.cos(ra), sr = Math.sin(ra); ctx.beginPath();
      for (let k = 0; k <= 48; k++) { const a = k / 48 * TAU, ca = Math.cos(a) * sr, sa = Math.sin(a) * sr; proj(w.x * cr0 + e1x * ca + e2x * sa, w.y * cr0 + e1y * ca + e2y * sa, w.z * cr0 + e1z * ca + e2z * sa); if (k) ctx.lineTo(PJ.x, PJ.y); else ctx.moveTo(PJ.x, PJ.y); }
      ctx.fillStyle = G.repairing ? 'rgba(125,240,191,0.22)' : 'rgba(255,209,102,0.18)'; ctx.fill();
      ctx.strokeStyle = G.repairing ? '#7df0bf' : '#ffd166'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.lineDashOffset = -t * 14; ctx.stroke(); ctx.setLineDash([]);
    }
    list.push({ y: sy + 10, f: () => {
      if (!fixed) {
        ell(ctx, sx, sy + 5 * sc, 20 * sc, 5.4 * sc, SHADOW);
        ctx.save(); ctx.translate(sx, sy + 3 * sc); ctx.rotate(1.2); blit(AR.wreck, 0, 12 * sc, sc * 0.92); ctx.restore();
        for (let k = 0; k < 4; k++) { const ph = (t * 0.45 + k * 0.25) % 1; circ(ctx, sx - 6 + Math.sin(k * 3 + t) * 3, sy - 8 - ph * 28, (2 + ph * 6) * sc, 'rgba(215,212,240,' + (0.5 * (1 - ph)).toFixed(2) + ')'); }
        if (G.repairing) for (let k = 0; k < 4; k++) { const ph = (t * 2 + k * 0.25) % 1; circ(ctx, sx + Math.sin(t * 17 + k * 2) * 12, sy - 4 + Math.cos(t * 13 + k) * 8 - ph * 4, 1.2 * (1 - ph) + 0.3, '#ffd166'); }
      } else {
        const rise = lt > 2.6 ? Math.pow(lt - 2.6, 2) * 13 : 0, rs = Math.max(0.6, sc), y0 = sy + 4 - rise;
        if (lt > 0.6 && lt < 6.5) for (let k = 0; k < 8; k++) { const ph = (lt * 0.9 + k * 0.125) % 1; circ(ctx, sx + (k - 3.5) * 7 * ph * 2, sy + 6 - ph * 6, (3 + ph * 9) * rs, 'rgba(240,238,255,' + (0.6 * (1 - ph)).toFixed(2) + ')'); }
        const fl = lt > 0.6 ? (lt > 2.6 ? 30 : 9) * (0.8 + 0.2 * Math.sin(t * 40)) * rs : 0;
        if (fl > 0) {
          const g = ctx.createLinearGradient(0, y0, 0, y0 + fl); g.addColorStop(0, '#fff6c8'); g.addColorStop(0.4, '#ffb347'); g.addColorStop(1, 'rgba(255,90,90,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx - 5 * rs, y0 - 1); ctx.quadraticCurveTo(sx, y0 + fl * 0.4, sx, y0 + fl); ctx.quadraticCurveTo(sx, y0 + fl * 0.4, sx + 5 * rs, y0 - 1); ctx.fill();
        }
        blit(AR.rocket, sx, y0, rs);
      }
    } });
  }
  const showHero = st === 'play' || st === 'dead' || (st === 'launch' && G.launchT < 0.5);
  if (showHero) list.push({ y: VH / 2 + 3, f: () => drawAlien(VW / 2, VH / 2 + 4, 1, t, G.fdx, G.fdy, G.walkPhase, G.moving, G.hurtT > 0 && ((t * 16) | 0) & 1) });
  list.sort((a, b) => a.y - b.y);
  for (const e of list) e.f();
  // silk in flight
  ctx.lineCap = 'round';
  for (const p of G.proj) if (vis(p)) {
    const ox = VW / 2 + G.fdx * 8, oy = VH / 2 - 6 - G.fdy * 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(PJ.x, PJ.y - 4); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
    halo(PJ.x, PJ.y - 4, 'rgba(255,255,255,0.8)', 6); circ(ctx, PJ.x, PJ.y - 4, 2.2, '#ffffff');
  }
  // effects
  for (const f of G.fx) if (vis(f)) {
    const sx = PJ.x, sy = PJ.y - 4, k = f.t / 0.5, a1 = Math.max(0, 1 - k);
    if (f.type === 'burst') {
      ctx.strokeStyle = 'rgba(255,255,255,' + a1.toFixed(2) + ')'; ctx.lineWidth = 1.3; ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = i * 0.628 + 0.3, l0 = 3 + k * 8, l1 = 8 + k * 22; ctx.moveTo(sx + Math.cos(a) * l0, sy + Math.sin(a) * l0); ctx.lineTo(sx + Math.cos(a) * l1, sy + Math.sin(a) * l1); }
      ctx.stroke(); ctx.beginPath(); ctx.arc(sx, sy, 4 + k * 13, 0, TAU); ctx.stroke();
    } else if (f.type === 'web' || f.type === 'puff') {
      ctx.strokeStyle = (f.type === 'web' ? 'rgba(255,255,255,' : 'rgba(200,196,230,') + (0.85 * a1).toFixed(2) + ')'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(sx, sy + 4, 3 + k * 12, 0, TAU); ctx.stroke();
    } else if (f.type === 'poof') {
      for (let i = 0; i < 12; i++) { const a = i * 0.524, d = k * 22; circ(ctx, sx + Math.cos(a) * d, sy - 4 + Math.sin(a) * d * 0.7 + k * k * 10, 1.8 * a1 + 0.4, i % 2 ? '#fff3e2' : '#3ccf8e'); }
    } else if (f.type === 'pickup' || f.type === 'sparkle') {
      const col = f.type === 'pickup' ? '#ffd166' : '#7df0bf';
      for (let i = 0; i < 8; i++) { const a = i * 0.785, d = 4 + k * 16; circ(ctx, sx + Math.cos(a) * d, sy + Math.sin(a) * d - k * 8, 1.8 * a1 + 0.3, col); }
    } else if (f.type === 'boom') {
      const kk = f.t / 1.2; ctx.strokeStyle = 'rgba(255,255,255,' + (1 - kk).toFixed(2) + ')'; ctx.lineWidth = 4 * (1 - kk) + 0.5; ctx.beginPath(); ctx.arc(sx, sy, kk * 150, 0, TAU); ctx.stroke();
    }
  }
  ctx.restore();
  if (st === 'launch' && G.launchT < 0.6) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - G.launchT / 0.6).toFixed(2) + ')'; ctx.fillRect(0, 0, VW, VH); }
  if (st === 'play') {
    drawPointer(t);
    if (G.hurtT > 0) { const g = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.35, VW / 2, VH / 2, VW * 0.62); g.addColorStop(0, 'rgba(255,60,100,0)'); g.addColorStop(1, 'rgba(255,60,100,0.5)'); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); }
  }
  if (st === 'play' || st === 'dead') drawGlobe(t);
}
function drawPointer(t) {
  let tx, ty, tz, col;
  if (G.wreck) { tx = G.wreck.x; ty = G.wreck.y; tz = G.wreck.z; col = '#ffd166'; }
  else if (G.sincePart > CFG.HINT_WAIT) {
    let bd = 1e9; for (const p of G.parts) if (!p.got) { const d = angCells(p.x, p.y, p.z, G.px, G.py, G.pz); if (d < bd) { bd = d; tx = p.x; ty = p.y; tz = p.z; } }
    if (bd > 1e8) return; col = '#7df0bf';
  } else return;
  const R = G.R, vx = R[0] * tx + R[1] * ty + R[2] * tz, vy = R[3] * tx + R[4] * ty + R[5] * tz;
  if (Math.hypot(vx, vy) < 0.02) return;
  proj(tx, ty, tz); if (PJ.z > CAM.limbZ + 0.05 && Math.hypot(PJ.x - VW / 2, PJ.y - VH / 2) < 50) return;
  const a = Math.atan2(-vy, vx), rr = 40 + Math.sin(t * 6) * 2.5, x = VW / 2 + Math.cos(a) * rr, y = VH / 2 - 8 + Math.sin(a) * rr;
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.lineJoin = 'round';
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(30,20,80,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6.5); ctx.quadraticCurveTo(-2, 0, -5, 6.5); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
}
function drawGlobe(t) {
  const gx = 34, gy = VH - 34, r = 22;
  circ(ctx, gx, gy, r + 5, 'rgba(16,18,54,0.68)');
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(gx, gy, r + 5, 0, TAU); ctx.stroke();
  const g = ctx.createRadialGradient(gx - 8, gy - 9, 2, gx, gy, r); g.addColorStop(0, '#b6f5dc'); g.addColorStop(0.55, '#74d2ec'); g.addColorStop(1, '#6a5cc8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(gx, gy, r, r * 0.3, 0, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(gx, gy, r * 0.42, r, 0, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(gx - r * 0.87, gy - r * 0.5); ctx.lineTo(gx + r * 0.87, gy - r * 0.5); ctx.moveTo(gx - r * 0.87, gy + r * 0.5); ctx.lineTo(gx + r * 0.87, gy + r * 0.5); ctx.stroke();
  const x = gx + G.px * r, y = gy - G.py * r;
  if (G.pz >= 0) { circ(ctx, x, y, 4.6 + Math.sin(t * 5), 'rgba(255,122,102,0.35)'); circ(ctx, x, y, 2.8, '#ff7a66'); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 2.8, 0, TAU); ctx.stroke(); }
  else { ctx.strokeStyle = '#ff7a66'; ctx.lineWidth = 1.4; ctx.setLineDash([2, 1.5]); ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
}

// ------------------------------------------------------------ HUD
const $ = (id) => document.getElementById(id);
const HUD = { hp: $('hpf'), st: $('stf'), silk: $('silk'), parts: $('parts'), pcount: $('pcount'), ups: $('ups'), pollt: $('pollt'), pollf: $('pollf'), repair: $('repair'), repf: $('repf'), toast: $('toast'), ov: $('ov'), hud: $('hud'), cool: $('cool'), hint: $('hint') };
function buildHud() {
  HUD.silk.innerHTML = ''; for (let i = 0; i < CFG.SILK_CAP; i++) { const d = document.createElement('i'); d.appendChild(document.createElement('b')); HUD.silk.appendChild(d); }
  HUD.parts.innerHTML = '';
  for (let k = 0; k < 5; k++) { const c = document.createElement('canvas'); c.width = c.height = 80; const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; g.scale(4, 4); drawPartIcon(g, k); const im = document.createElement('img'); im.src = c.toDataURL(); im.alt = PART_NAMES[k]; im.title = PART_NAMES[k]; HUD.parts.appendChild(im); }
}
let lastUps = '';
function updateHud() {
  const playing = G.state === 'play';
  HUD.hud.style.display = (playing || G.state === 'launch') ? 'block' : 'none';
  if (!playing && G.state !== 'launch') return;
  HUD.hp.style.width = (G.hp / CFG.HP * 100).toFixed(1) + '%';
  HUD.st.style.width = (G.stam * 100).toFixed(1) + '%'; HUD.st.parentNode.classList.toggle('low', G.exhausted);
  const segs = HUD.silk.children;
  for (let i = 0; i < segs.length; i++) segs[i].firstChild.style.width = (G.overheat > 0 ? 0 : Math.max(0, Math.min(1, G.silk - i)) * 100).toFixed(0) + '%';
  HUD.silk.classList.toggle('hot', G.overheat > 0);
  HUD.cool.textContent = G.overheat > 0 ? 'Cooling ' + G.overheat.toFixed(1) + ' s' : '';
  const ims = HUD.parts.children; for (let i = 0; i < ims.length; i++) ims[i].classList.toggle('on', G.parts[i].got);
  HUD.pcount.textContent = G.got + '/5';
  const u = G.up, a = [];
  if (u.speed) a.push('Speed ×' + u.speed); if (u.rate) a.push('Fire rate ×' + u.rate); if (u.life) a.push('Web time ×' + u.life); if (u.power) a.push('Power silk');
  if (G.purify > 0) a.push('Purify ' + Math.ceil(G.purify) + ' s');
  const ups = a.join('|'); if (ups !== lastUps) { lastUps = ups; HUD.ups.innerHTML = a.map(s => '<span class="glass">' + s + '</span>').join(''); }
  const pol = Math.round(G.blackCount / NC * 100);
  HUD.pollt.textContent = 'Pollution ' + pol + '%'; HUD.pollf.style.width = pol + '%';
  HUD.repair.style.display = G.wreck ? 'block' : 'none';
  if (G.wreck) { HUD.repf.style.width = (G.repair / CFG.REPAIR_T * 100).toFixed(1) + '%'; HUD.repair.classList.toggle('active', G.repairing); $('replab').textContent = G.repairing ? 'Repairing the ship · ' + Math.ceil(CFG.REPAIR_T - G.repair) + ' s left' : 'Ship repair paused, stand on the pad'; }
  HUD.toast.textContent = G.toastT > 0 ? G.toast : ''; HUD.toast.style.opacity = G.toastT > 0 ? Math.min(1, G.toastT * 2) : 0;
  HUD.hint.style.opacity = playing && G.time < 25 ? Math.min(1, (25 - G.time) / 3) : 0;
}
let shownState = '';
function fmtTime(s) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }
function updateOverlay() {
  if (G.state === shownState) return; shownState = G.state;
  const ov = HUD.ov;
  if (G.state === 'title') {
    ov.className = 'show';
    ov.innerHTML = '<div class="col"><h1>Black Tide</h1><p class="sub">Escape a tiny planet before the slime swallows it.</p>' +
      '<div class="keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Walk, the planet rolls under you</span><span><kbd>Shift</kbd></span><span>Run while stamina lasts</span><span><kbd>Space</kbd></span><span>Shoot silk where you face</span><span><kbd>G</kbd></span><span>Drop a web where you stand</span></div>' +
      '<p>Every tile the slime crosses turns to tar, and the tar keeps creeping. Silk slows the slime, bridges the tar and walls it out. Find five ship parts, then hold the wreck for 45 seconds while it repairs.</p>' +
      '<div class="go"><button id="go">Start</button><span>or press any key</span></div><p class="touch">This game needs a keyboard.</p></div>';
    $('go').onclick = () => begin();
  } else if (G.state === 'dead') {
    ov.className = 'show dead';
    ov.innerHTML = '<div class="col"><h1>The tide took you</h1><dl><dt>Survived</dt><dd>' + fmtTime(G.time) + '</dd><dt>Ship parts</dt><dd>' + G.got + ' of 5</dd><dt>Planet in tar</dt><dd>' + Math.round(G.blackCount / NC * 100) + '%</dd></dl><div class="go"><button id="go">Play again</button><span>or press R</span></div></div>';
    $('go').onclick = () => restart();
  } else if (G.state === 'win') {
    ov.className = 'show win';
    ov.innerHTML = '<div class="col"><h1>You escaped!</h1><dl><dt>Time</dt><dd>' + fmtTime(G.time) + '</dd><dt>Planet in tar at lift-off</dt><dd>' + Math.round(G.blackCount / NC * 100) + '%</dd></dl><div class="go"><button id="go">Play again</button><span>or press R</span></div></div>';
    $('go').onclick = () => restart();
  } else { ov.className = ''; ov.innerHTML = ''; }
}
function begin() { if (G.state === 'title') { startGame(); cv.focus(); } }
function restart() { newGame(); startGame(); cv.focus(); }

// ------------------------------------------------------------ input and main loop
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'shift', ShiftRight: 'shift', Space: 'space', KeyG: 'g' };
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = KEYMAP[e.code];
  if (k) { keys[k] = true; e.preventDefault(); }
  if (G.state === 'title' && !e.repeat && e.code !== 'Tab') begin();
  else if ((G.state === 'dead' || G.state === 'win') && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) { keys[k] = false; e.preventDefault(); } });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function fit() {
  const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
  const w = Math.floor(VW * s), h = Math.floor(VH * s), el = $('wrap');
  el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.setProperty('--u', s + 'px');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); DS = cv.width / VW;
  buildBackground();
}
window.addEventListener('resize', fit);
let lastTs = 0;
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0); lastTs = ts;
  update(dt); render(ts / 1000); updateHud(); updateOverlay();
  requestAnimationFrame(frame);
}
buildArt(); newGame(); buildHud(); fit(); requestAnimationFrame(frame);
