// ============================================================ rendering
// Clean vector drawing at device resolution. Everything is laid out in game units (560 × 350); the canvas
// backing store follows the display size, so nothing is ever scaled up from pixels.
// The planet is a real sphere seen in perspective: tiles are projected quads, and trees, bushes and fences
// are built from balls and sticks at true heights, so they lean outward as the ground curves away.
const VW = CFG.VIEW_W, VH = CFG.VIEW_H, TAU = Math.PI * 2;
const cv = document.getElementById('cv');
let ctx = cv.getContext('2d');
let SS = 2, MAXW = 2240;                         // backing pixels per game unit, and the cap on backing width

// ------------------------------------------------------------ camera
// Looks straight down at the hero from D planet radii; limb = on-screen radius of the planet's edge.
const CAM_D0 = CFG.CAM_DIST, LIMB0 = CFG.LIMB_PX;
const SCALE0 = LIMB0 * Math.sqrt(CAM_D0 * CAM_D0 - 1) / (CAM_D0 - 1);   // game units per world unit under the hero
const POSE = {
  title: { D: 4.5, limb: 150, cx: VW * 0.72, cy: VH * 0.5 },   // whole planet, set to the right of the text
  play: { D: CAM_D0, limb: LIMB0, cx: VW * 0.5, cy: VH * 0.5 },
  dead: { D: 2.4, limb: 150, cx: VW * 0.72, cy: VH * 0.5 },
};
const CAM = { D: 4.5, limb: 150, cx: VW * 0.72, cy: VH * 0.5, f: 1, limbZ: 1, zoom: 1 };
function camEase(p, k) {
  if (Math.abs(p.D - CAM.D) < 0.004 && Math.abs(p.cx - CAM.cx) < 0.05 && Math.abs(p.limb - CAM.limb) < 0.05) k = 1;
  CAM.D += (p.D - CAM.D) * k; CAM.limb += (p.limb - CAM.limb) * k; CAM.cx += (p.cx - CAM.cx) * k; CAM.cy += (p.cy - CAM.cy) * k;
  CAM.f = CAM.limb * Math.sqrt(CAM.D * CAM.D - 1); CAM.limbZ = 1 / CAM.D; CAM.zoom = CAM.f / (CAM.D - 1) / SCALE0;
}
const PJ = { x: 0, y: 0, z: 0, w: 1, c: 1, s: 1 };   // c = game units per cell at that depth, s = size relative to the hero's spot
function proj(x, y, z, h) {                           // a point h cells above the ground at world direction (x, y, z)
  const R = G.R, k = 1 + (h || 0) * CELL_ANG, vz = R[6] * x + R[7] * y + R[8] * z, w = CAM.f / (CAM.D - vz * k);
  PJ.z = vz; PJ.w = w; PJ.c = w * CELL_ANG; PJ.s = w / SCALE0;
  PJ.x = CAM.cx + w * k * (R[0] * x + R[1] * y + R[2] * z);
  PJ.y = CAM.cy - w * k * (R[3] * x + R[4] * y + R[5] * z);
}
function hs(c, k) { let h = Math.imul(c * 8 + k + 1, 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; return (h >>> 0) / 4294967296; }
function circ(x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
function dot(x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ------------------------------------------------------------ tile mesh
const NV1 = N + 1, NVF = NV1 * NV1, NVT = 6 * NVF;
const GX = new Float32Array(NVT), GY = new Float32Array(NVT), GZ = new Float32Array(NVT);        // tile corners on the sphere
const VX = new Float32Array(NVT), VY = new Float32Array(NVT), VZ = new Float32Array(NVT);        // … in view space
const SX = new Float32Array(NVT), SY = new Float32Array(NVT);                                    // … on screen
const CV = new Int32Array(NC * 4), CVZ = new Float32Array(NC), VIS = new Int32Array(NC);
let nVis = 0;
(function () {
  const o = [0, 0, 0];
  for (let f = 0; f < 6; f++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { pointAt(f, i, j, o); const v = f * NVF + j * NV1 + i; GX[v] = o[0]; GY[v] = o[1]; GZ[v] = o[2]; }
  for (let c = 0; c < NC; c++) { const f = (c / NN) | 0, j = ((c % NN) / N) | 0, i = c % N, v = f * NVF + j * NV1 + i; CV[c * 4] = v; CV[c * 4 + 1] = v + 1; CV[c * 4 + 2] = v + NV1 + 1; CV[c * 4 + 3] = v + NV1; }
})();
function transformVerts() {
  const R = G.R, r0 = R[0], r1 = R[1], r2 = R[2], r3 = R[3], r4 = R[4], r5 = R[5], r6 = R[6], r7 = R[7], r8 = R[8];
  const f = CAM.f, D = CAM.D, lz = CAM.limbZ, limb = CAM.limb, cx = CAM.cx, cy = CAM.cy;
  for (let v = 0; v < NVT; v++) {
    const x = GX[v], y = GY[v], z = GZ[v], vx = r0 * x + r1 * y + r2 * z, vy = r3 * x + r4 * y + r5 * z, vz = r6 * x + r7 * y + r8 * z;
    VX[v] = vx; VY[v] = vy; VZ[v] = vz;
    if (vz >= lz) { const w = f / (D - vz); SX[v] = cx + w * vx; SY[v] = cy - w * vy; }
    else { const l = Math.hypot(vx, vy) || 1; SX[v] = cx + limb * vx / l; SY[v] = cy - limb * vy / l; }   // past the horizon: pin to the rim
  }
}
const BK = [], SEAM = [[], [], [], []], L_PAD = [], L_TAR = [], L_INF = [], L_WEB = [], L_OCC = [], L_DECO = [];
for (let i = 0; i < 16; i++) BK.push([]);
function collectVisible() {
  const R = G.R, lz = CAM.limbZ - 0.045; nVis = 0;
  for (const b of BK) b.length = 0; for (const b of SEAM) b.length = 0;
  L_PAD.length = L_TAR.length = L_INF.length = L_WEB.length = L_OCC.length = L_DECO.length = 0;
  for (let c = 0; c < NC; c++) {
    const z = R[6] * CX[c] + R[7] * CY[c] + R[8] * CZ[c]; if (z <= lz) continue;
    VIS[nVis++] = c; CVZ[c] = z;
    if (BLACK[c]) L_TAR.push(c);
    else { if (IMM[c]) L_PAD.push(c); else { SEAM[TER[c]].push(c); BK[TER[c] * 4 + OVAR[c]].push(c); } if (INF[c] > 0) L_INF.push(c); }
    if (WEBT[c] > 0) L_WEB.push(c);
    if (OBJ[c]) L_OCC.push(c); else if (DECO[c] && !BLACK[c] && INF[c] < 0.5) L_DECO.push(c);
  }
}
function cellPt(c, u, v, h) {                         // a point inside tile c, h cells above the ground
  const a = CV[c * 4], b = CV[c * 4 + 1], d = CV[c * 4 + 2], e = CV[c * 4 + 3];
  const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = u * v, w3 = (1 - u) * v, k = 1 + h * CELL_ANG;
  const z = (w0 * VZ[a] + w1 * VZ[b] + w2 * VZ[d] + w3 * VZ[e]) * k, w = CAM.f / (CAM.D - z);
  PJ.x = CAM.cx + w * k * (w0 * VX[a] + w1 * VX[b] + w2 * VX[d] + w3 * VX[e]);
  PJ.y = CAM.cy - w * k * (w0 * VY[a] + w1 * VY[b] + w2 * VY[d] + w3 * VY[e]);
  PJ.w = w; PJ.c = w * CELL_ANG;
}
function quadPath(c) { const a = CV[c * 4], b = CV[c * 4 + 1], d = CV[c * 4 + 2], e = CV[c * 4 + 3]; ctx.moveTo(SX[a], SY[a]); ctx.lineTo(SX[b], SY[b]); ctx.lineTo(SX[d], SY[d]); ctx.lineTo(SX[e], SY[e]); ctx.closePath(); }
function tilePath(c, inset, r) {                      // the tile face: pulled in from the seams, corners rounded
  const a = CV[c * 4], b = CV[c * 4 + 1], d = CV[c * 4 + 2], e = CV[c * 4 + 3];
  let x0 = SX[a], y0 = SY[a], x1 = SX[b], y1 = SY[b], x2 = SX[d], y2 = SY[d], x3 = SX[e], y3 = SY[e];
  const mx = (x0 + x1 + x2 + x3) * 0.25, my = (y0 + y1 + y2 + y3) * 0.25, q = 1 - r;
  x0 += (mx - x0) * inset; y0 += (my - y0) * inset; x1 += (mx - x1) * inset; y1 += (my - y1) * inset;
  x2 += (mx - x2) * inset; y2 += (my - y2) * inset; x3 += (mx - x3) * inset; y3 += (my - y3) * inset;
  ctx.moveTo(x0 + (x1 - x0) * r, y0 + (y1 - y0) * r);
  ctx.lineTo(x0 + (x1 - x0) * q, y0 + (y1 - y0) * q); ctx.quadraticCurveTo(x1, y1, x1 + (x2 - x1) * r, y1 + (y2 - y1) * r);
  ctx.lineTo(x1 + (x2 - x1) * q, y1 + (y2 - y1) * q); ctx.quadraticCurveTo(x2, y2, x2 + (x3 - x2) * r, y2 + (y3 - y2) * r);
  ctx.lineTo(x2 + (x3 - x2) * q, y2 + (y3 - y2) * q); ctx.quadraticCurveTo(x3, y3, x3 + (x0 - x3) * r, y3 + (y0 - y3) * r);
  ctx.lineTo(x3 + (x0 - x3) * q, y3 + (y0 - y3) * q); ctx.quadraticCurveTo(x0, y0, x0 + (x1 - x0) * r, y0 + (y1 - y0) * r);
  ctx.closePath();
}
let Q0x = 0, Q0y = 0, Q1x = 0, Q1y = 0, Q2x = 0, Q2y = 0, Q3x = 0, Q3y = 0, BX = 0, BY = 0;
function setQ(c) { const a = CV[c * 4], b = CV[c * 4 + 1], d = CV[c * 4 + 2], e = CV[c * 4 + 3]; Q0x = SX[a]; Q0y = SY[a]; Q1x = SX[b]; Q1y = SY[b]; Q2x = SX[d]; Q2y = SY[d]; Q3x = SX[e]; Q3y = SY[e]; }
function bl(u, v) { const a = (1 - u) * (1 - v), b = u * (1 - v), d = u * v, e = (1 - u) * v; BX = a * Q0x + b * Q1x + d * Q2x + e * Q3x; BY = a * Q0y + b * Q1y + d * Q2y + e * Q3y; }
function qSize() { return Math.min(Math.hypot(Q1x - Q0x, Q1y - Q0y), Math.hypot(Q3x - Q0x, Q3y - Q0y)); }

// ------------------------------------------------------------ palette
const TILE = [
  { seam: '#45bf90', v: ['#7fe4b1', '#8ae9ba', '#75dfa9', '#95edc3'] },   // meadow mint
  { seam: '#9c7de2', v: ['#c9adf8', '#d2b9fa', '#c1a2f5', '#d9c4fc'] },   // lilac moss
  { seam: '#eab05a', v: ['#ffe09a', '#ffe6ab', '#ffda8b', '#ffebba'] },   // apricot sand
  { seam: '#44abd1', v: ['#86dcf1', '#93e3f4', '#7ad5ed', '#a0e9f7'] },   // lagoon glass
];
const TAR = '#150c27', TAR_FACE = '#21143b', TAR_RIM = '#a565ff';
const POM = [['#1d9c7e', '#34c79b', '#98f2d2', '#ff9ccb'], ['#de4f8d', '#ff7fb1', '#ffc6dd', '#ffffff'], ['#ee8727', '#ffb04d', '#ffe2aa', '#fff6d0'], ['#2866cc', '#4c91f2', '#aed0ff', '#e2f6ff']];
const BUSH_P = [['#1f9a66', '#37c486', '#8feabb', '#ff6f9f'], ['#7450d4', '#9675f0', '#cdbbff', '#ffd95c']];
const SHADE = 'rgba(24,28,96,0.2)';

// ------------------------------------------------------------ the ground
function drawGround(t) {
  const L = CAM.limb, cx = CAM.cx, cy = CAM.cy, z = Math.max(0.5, Math.min(1, CAM.zoom));
  ctx.fillStyle = '#58b5b0'; ctx.beginPath(); ctx.arc(cx, cy, L, 0, TAU); ctx.fill();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // seams: every tile first paints its whole quad in the deeper tone of its biome
  for (let T = 0; T < 4; T++) { const b = SEAM[T]; if (!b.length) continue; ctx.fillStyle = TILE[T].seam; for (let n = 0; n < b.length; n++) { ctx.beginPath(); tilePath(b[n], -0.03, 0.001); ctx.fill(); } }
  // tile faces
  for (let k = 0; k < 16; k++) { const b = BK[k]; if (!b.length) continue; ctx.fillStyle = TILE[k >> 2].v[k & 3]; for (let n = 0; n < b.length; n++) { ctx.beginPath(); tilePath(b[n], 0.085, 0.2); ctx.fill(); } }
  // landing pad around the wreck
  if (L_PAD.length) {
    ctx.fillStyle = '#8491b8'; for (const c of L_PAD) { ctx.beginPath(); tilePath(c, -0.03, 0.001); ctx.fill(); }
    ctx.fillStyle = '#e4eaf8'; for (const c of L_PAD) { ctx.beginPath(); tilePath(c, 0.085, 0.2); ctx.fill(); }
    ctx.beginPath(); for (const c of L_PAD) { setQ(c); const r = qSize() * 0.035; for (const p of PAD_RIVET) { bl(p[0], p[1]); circ(BX, BY, r); } } ctx.fillStyle = '#a9b5d4'; ctx.fill();
  }
  // tiles something stands on are tinted, so a blocked tile reads as blocked
  ctx.fillStyle = 'rgba(26,44,120,0.14)'; for (const c of L_OCC) if (!BLACK[c]) { ctx.beginPath(); tilePath(c, 0.085, 0.2); ctx.fill(); }
  drawTar(t, z); drawWebs(t, z);
  if (CAM.zoom > 0.62) drawDeco(t);
  // light gathering at the horizon, under whatever stands on it
  const g = ctx.createRadialGradient(cx, cy, L * 0.86, cx, cy, L);
  g.addColorStop(0, 'rgba(176,246,255,0)'); g.addColorStop(1, 'rgba(190,248,255,0.5)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, L, 0, TAU); ctx.arc(cx, cy, L * 0.86, 0, TAU, true); ctx.fill();
}
const PAD_RIVET = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
function infPath(c, t) {                              // tar creeping into a tile from the side it came from
  const k = INFK[c], e = 0.05 + 0.95 * Math.min(1, INF[c]), p0 = CV[c * 4], p1 = CV[c * 4 + 1], p2 = CV[c * 4 + 2], p3 = CV[c * 4 + 3];
  let a, b, a2, b2;
  if (k === 0) { a = p0; b = p3; a2 = p1; b2 = p2; } else if (k === 1) { a = p1; b = p2; a2 = p0; b2 = p3; } else if (k === 2) { a = p0; b = p1; a2 = p3; b2 = p2; } else { a = p3; b = p2; a2 = p0; b2 = p1; }
  const dax = SX[a2] - SX[a], day = SY[a2] - SY[a], dbx = SX[b2] - SX[b], dby = SY[b2] - SY[b];
  const ax = SX[a] + dax * e, ay = SY[a] + day * e, bx = SX[b] + dbx * e, by = SY[b] + dby * e;
  const lobe = 0.26 * Math.sin(Math.PI * e), w1 = lobe * (1 + 0.5 * Math.sin(t * 2.1 + c)), w2 = lobe * (1 + 0.5 * Math.cos(t * 2.7 + c * 1.7));
  const mx = (dax + dbx) * 0.5, my = (day + dby) * 0.5;
  ctx.moveTo(SX[a], SY[a]); ctx.lineTo(ax, ay);
  ctx.bezierCurveTo(ax + (bx - ax) / 3 + mx * w1, ay + (by - ay) / 3 + my * w1, ax + (bx - ax) * 2 / 3 + mx * w2, ay + (by - ay) * 2 / 3 + my * w2, bx, by);
  ctx.lineTo(SX[b], SY[b]); ctx.closePath();
}
let UBX = 0, UBY = 0, UBR = 0, UBP = 0;
function bubble(c, t) {                               // each tar tile now and then blows a bubble
  if (hs(c, 5) > 0.55) return false;
  const tt = t * 0.24 + hs(c, 7), cyc = Math.floor(tt); UBP = tt - cyc; if (UBP > 0.42) return false;
  setQ(c); const sz = qSize(); if (sz < 9) return false;
  bl(0.26 + 0.48 * hs(c * 31 + cyc, 3), 0.26 + 0.48 * hs(c * 31 + cyc, 4)); UBX = BX; UBY = BY; UBR = sz * 0.15; return true;
}
function drawTar(t, z) {
  if (!L_TAR.length && !L_INF.length) return;
  // one path for the whole spill: a violet rim outside, then the tar itself over the inner edges
  ctx.save(); ctx.beginPath(); ctx.arc(CAM.cx, CAM.cy, CAM.limb, 0, TAU); ctx.clip();
  ctx.beginPath(); for (const c of L_TAR) quadPath(c); for (const c of L_INF) infPath(c, t);
  ctx.strokeStyle = TAR_RIM; ctx.lineWidth = 4.6 * z; ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle = TAR; ctx.lineWidth = 2 * z; ctx.fill(); ctx.stroke(); ctx.restore();
  if (!L_TAR.length) return;
  ctx.fillStyle = TAR_FACE; for (const c of L_TAR) { ctx.beginPath(); tilePath(c, 0.13, 0.26); ctx.fill(); }
  if (CAM.zoom < 0.62) return;
  ctx.beginPath(); for (const c of L_TAR) { setQ(c); const sz = qSize(); if (sz < 9) continue; bl(0.26 + 0.2 * hs(c, 1), 0.24 + 0.2 * hs(c, 2)); circ(BX, BY, sz * 0.085); bl(0.46 + 0.2 * hs(c, 1), 0.2 + 0.16 * hs(c, 2)); circ(BX, BY, sz * 0.04); }
  ctx.fillStyle = 'rgba(165,125,255,0.22)'; ctx.fill();
  ctx.beginPath(); for (const c of L_TAR) if (bubble(c, t) && UBP < 0.32) circ(UBX, UBY, UBR * (0.3 + 0.7 * UBP / 0.32));
  ctx.fillStyle = '#3a2468'; ctx.fill(); ctx.strokeStyle = 'rgba(200,165,255,0.9)'; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.beginPath(); for (const c of L_TAR) if (bubble(c, t) && UBP < 0.32) { const r = UBR * (0.3 + 0.7 * UBP / 0.32); circ(UBX - r * 0.35, UBY - r * 0.38, r * 0.24); }
  ctx.fillStyle = 'rgba(240,228,255,0.9)'; ctx.fill();
  ctx.beginPath(); for (const c of L_TAR) if (bubble(c, t) && UBP >= 0.32) circ(UBX, UBY, UBR * (1 + (UBP - 0.32) * 9));
  ctx.strokeStyle = 'rgba(200,165,255,0.55)'; ctx.lineWidth = 0.8; ctx.stroke();
}
const WEB_RIM = [[0.05, 0.05], [0.5, 0.02], [0.95, 0.05], [0.98, 0.5], [0.95, 0.95], [0.5, 0.98], [0.05, 0.95], [0.02, 0.5]];
function webStrands(c) {                              // eight spokes and two sagging rings, mapped onto the tile
  setQ(c); bl(0.5, 0.5); const mx = BX, my = BY;
  for (let k = 0; k < 8; k++) { bl(WEB_RIM[k][0], WEB_RIM[k][1]); ctx.moveTo(mx, my); ctx.lineTo(BX, BY); }
  for (let ring = 0; ring < 2; ring++) {
    const f = ring ? 0.72 : 0.38;
    for (let k = 0; k <= 8; k++) {
      const p = WEB_RIM[k & 7], q = WEB_RIM[(k + 7) & 7];
      bl(0.5 + (p[0] - 0.5) * f, 0.5 + (p[1] - 0.5) * f);
      if (k === 0) ctx.moveTo(BX, BY);
      else { const ex = BX, ey = BY; bl(0.5 + ((p[0] + q[0]) / 2 - 0.5) * f * 0.8, 0.5 + ((p[1] + q[1]) / 2 - 0.5) * f * 0.8); ctx.quadraticCurveTo(BX, BY, ex, ey); }
    }
  }
}
function drawWebs(t, z) {
  if (!L_WEB.length) return;
  const pulse = 0.4 + 0.6 * Math.abs(Math.sin(t * 5));
  ctx.fillStyle = 'rgba(240,246,255,0.3)'; for (const c of L_WEB) if (!OBJ[c]) { ctx.beginPath(); tilePath(c, 0.05, 0.18); ctx.fill(); }
  for (let pass = 0; pass < 3; pass++) {              // fresh, about to snap, being eaten by the slime
    ctx.beginPath(); let any = false;
    for (const c of L_WEB) { if (OBJ[c]) continue; const kind = WTOUCH[c] ? 2 : WEBT[c] < 2 ? 1 : 0; if (kind === pass) { webStrands(c); any = true; } }
    if (!any) continue;
    ctx.globalAlpha = pass === 1 ? pulse : 1;
    ctx.strokeStyle = 'rgba(44,52,130,0.34)'; ctx.lineWidth = 2.5 * z; ctx.stroke();
    ctx.strokeStyle = pass === 2 ? '#d9f2a6' : '#ffffff'; ctx.lineWidth = 1.05 * z; if (pass === 2) ctx.setLineDash([2.5 * z, 2 * z]); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}
const PETAL = ['#ff8fc7', '#ffffff', '#ffd84d', '#ff9a8b'], CAPC = ['#ff7d8f', '#9b7bff', '#ffb24d'];
function drawDeco(t) {                                // small harmless plants and pebbles on free tiles
  for (const c of L_DECO) {
    const d = DECO[c], u = 0.3 + 0.4 * hs(c, 1), v = 0.3 + 0.4 * hs(c, 2);
    cellPt(c, u, v, 0); const x0 = PJ.x, y0 = PJ.y, pc = PJ.c; if (pc < 9) continue;
    if (d === 1) {
      cellPt(c, u, v, 0.24); const x = PJ.x, y = PJ.y, r = 0.058 * pc, col = PETAL[(hs(c, 3) * 4) | 0];
      ctx.strokeStyle = '#34a877'; ctx.lineWidth = 0.045 * pc; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); circ(x - r * 1.15, y, r); circ(x + r * 1.15, y, r); circ(x, y - r * 1.15, r); circ(x, y + r * 1.15, r); ctx.fill();
      dot(x, y, r * 0.8, col === '#ffd84d' ? '#ff8a5c' : '#ffcf40');
    } else if (d === 2) {
      cellPt(c, u, v, 0.16); const x = PJ.x, y = PJ.y, r = 0.115 * pc;
      ctx.strokeStyle = '#fff4e4'; ctx.lineWidth = 0.075 * pc; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x, y); ctx.stroke();
      dot(x, y, r, CAPC[(hs(c, 3) * 3) | 0]); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); circ(x - r * 0.35, y - r * 0.3, r * 0.22); circ(x + r * 0.35, y + r * 0.1, r * 0.16); ctx.fill();
    } else if (d === 3) {
      ctx.strokeStyle = TER[c] === 2 ? '#d99a3c' : '#2faf7c'; ctx.lineWidth = 0.05 * pc; ctx.beginPath();
      for (let k = -1; k <= 1; k++) { cellPt(c, u + k * 0.1, v + Math.abs(k) * 0.03, k === 0 ? 0.25 : 0.2); ctx.moveTo(x0 + k * 0.035 * pc, y0); ctx.quadraticCurveTo(x0 + k * 0.05 * pc, (y0 + PJ.y) / 2, PJ.x, PJ.y); }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#9aa2c9'; ctx.beginPath(); ctx.ellipse(x0, y0, 0.11 * pc, 0.08 * pc, 0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9cfea'; ctx.beginPath(); ctx.ellipse(x0 - 0.025 * pc, y0 - 0.02 * pc, 0.06 * pc, 0.035 * pc, 0.3, 0, TAU); ctx.fill();
      dot(x0 + 0.16 * pc, y0 + 0.06 * pc, 0.045 * pc, '#8a92bd');
    }
  }
}

// ------------------------------------------------------------ props built from balls and sticks
let TOPX = 0, TOPY = 0, TOPR = 0;                     // crown of the prop just drawn, for the silk wrap
function ball(x, y, r, dark, mid, light) {
  ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = mid; ctx.beginPath(); ctx.arc(x - r * 0.13, y - r * 0.14, r * 0.8, 0, TAU); ctx.fill();
  if (light) { ctx.fillStyle = light; ctx.beginPath(); ctx.arc(x - r * 0.36, y - r * 0.4, r * 0.27, 0, TAU); ctx.fill(); }
}
function stick(x0, y0, x1, y1, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
function drawTree(c, fine) {
  const kind = OVAR[c] % 3, sz = 0.93 + 0.14 * hs(c, 9);
  cellPt(c, 0.5, 0.5, 0); const bx = PJ.x, by = PJ.y, pc = PJ.c;
  if (kind === 0) {                                   // pom tree, coloured by its biome
    const P = POM[TER[c]];
    cellPt(c, 0.5, 0.5, 0.86 * sz); stick(bx, by, PJ.x, PJ.y, 0.17 * pc, '#8d6886');
    cellPt(c, 0.5, 0.5, 1.04 * sz); const x = PJ.x, y = PJ.y, r = 0.41 * sz * PJ.c;
    ball(x, y, r, P[0], P[1], fine ? P[2] : null);
    if (fine) { ctx.fillStyle = P[3]; ctx.beginPath(); circ(x + r * 0.38, y + r * 0.26, r * 0.11); circ(x - r * 0.2, y + r * 0.52, r * 0.1); circ(x + r * 0.52, y - r * 0.3, r * 0.09); ctx.fill(); }
    TOPX = x; TOPY = y; TOPR = r;
  } else if (kind === 1) {                            // parasol mushroom
    cellPt(c, 0.5, 0.5, 0.8 * sz); stick(bx, by, PJ.x, PJ.y, 0.25 * pc, '#d9c4b4'); stick(bx, by, PJ.x, PJ.y, 0.18 * pc, '#fff5e6');
    cellPt(c, 0.5, 0.5, 0.93 * sz); const x = PJ.x, y = PJ.y, r = 0.44 * sz * PJ.c;
    ball(x, y, r, '#6747d6', '#8e6df5', null);
    if (fine) { ctx.fillStyle = '#fff3da'; ctx.beginPath(); circ(x - r * 0.38, y - r * 0.3, r * 0.17); circ(x + r * 0.3, y - r * 0.42, r * 0.12); circ(x + r * 0.42, y + r * 0.22, r * 0.15); circ(x - r * 0.18, y + r * 0.42, r * 0.11); ctx.fill(); }
    TOPX = x; TOPY = y; TOPR = r;
  } else {                                            // tiered pine: discs stacked into a cone
    cellPt(c, 0.5, 0.5, 0.42 * sz); stick(bx, by, PJ.x, PJ.y, 0.15 * pc, '#8d6886');
    cellPt(c, 0.5, 0.5, 0.44 * sz); ball(PJ.x, PJ.y, 0.43 * sz * PJ.c, '#0f7f88', '#16969a', null);
    cellPt(c, 0.5, 0.5, 0.84 * sz); ball(PJ.x, PJ.y, 0.32 * sz * PJ.c, '#17a39f', '#27bdb1', null); TOPX = PJ.x; TOPY = PJ.y; TOPR = 0.4 * sz * PJ.c;
    cellPt(c, 0.5, 0.5, 1.2 * sz); ball(PJ.x, PJ.y, 0.21 * sz * PJ.c, '#3ccdb9', '#66dfc9', null);
    cellPt(c, 0.5, 0.5, 1.46 * sz); dot(PJ.x, PJ.y, 0.085 * sz * PJ.c, '#e8fff7');
  }
}
const BUSH_L = [[0.3, 0.4, 0.2, 0.27], [0.7, 0.42, 0.2, 0.27], [0.48, 0.7, 0.2, 0.27], [0.5, 0.48, 0.36, 0.27]];
const BERRY = [[0.3, 0.3], [0.66, 0.34], [0.42, 0.64], [0.72, 0.6], [0.52, 0.44]];
function drawBush(c, fine) {
  const P = BUSH_P[OVAR[c] & 1];
  for (let k = 0; k < 4; k++) { const L = BUSH_L[k]; cellPt(c, L[0], L[1], L[2]); ball(PJ.x, PJ.y, L[3] * PJ.c, P[0], P[1], k === 3 && fine ? P[2] : null); }
  TOPX = PJ.x; TOPY = PJ.y; TOPR = 0.4 * PJ.c;
  if (fine) { ctx.fillStyle = P[3]; ctx.beginPath(); for (let k = 0; k < 5; k++) { cellPt(c, BERRY[k][0], BERRY[k][1], k === 4 ? 0.6 : 0.42); circ(PJ.x, PJ.y, 0.052 * PJ.c); } ctx.fill(); }
}
const FSIDE = [2, 1, 3, 0], FP = [[0.14, 0.14], [0.86, 0.14], [0.86, 0.86], [0.14, 0.86]];
const FB = new Float32Array(16), FM = new Float32Array(16), FN = new Float32Array(16), FT = new Float32Array(16);
function drawFence(c) {                               // posts and two rails along every side that faces open ground
  let pc = 1, np = 0, open = 0;
  const post = (u, v) => {
    cellPt(c, u, v, 0); FB[np * 2] = PJ.x; FB[np * 2 + 1] = PJ.y; pc = PJ.c;
    cellPt(c, u, v, 0.27); FM[np * 2] = PJ.x; FM[np * 2 + 1] = PJ.y;
    cellPt(c, u, v, 0.5); FN[np * 2] = PJ.x; FN[np * 2 + 1] = PJ.y;
    cellPt(c, u, v, 0.68); FT[np * 2] = PJ.x; FT[np * 2 + 1] = PJ.y; np++;
  };
  for (let k = 0; k < 4; k++) post(FP[k][0], FP[k][1]);
  for (let k = 0; k < 4; k++) if (OBJ[NB[c * 4 + FSIDE[k]]] !== FENCE) { open |= 1 << k; const n = (k + 1) & 3; post((FP[k][0] + FP[n][0]) / 2, (FP[k][1] + FP[n][1]) / 2); }
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? '#ffd9a0' : '#c98f4e'; ctx.lineWidth = (pass ? 0.06 : 0.1) * pc; ctx.beginPath();
    for (let k = 0; k < 4; k++) { if (!(open >> k & 1)) continue; const n = (k + 1) & 3; ctx.moveTo(FM[k * 2], FM[k * 2 + 1]); ctx.lineTo(FM[n * 2], FM[n * 2 + 1]); ctx.moveTo(FN[k * 2], FN[k * 2 + 1]); ctx.lineTo(FN[n * 2], FN[n * 2 + 1]); }
    ctx.stroke();
  }
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass ? '#fff8ea' : '#b9986c'; ctx.lineWidth = (pass ? 0.115 : 0.165) * pc; ctx.beginPath();
    for (let k = 0; k < np; k++) { ctx.moveTo(FB[k * 2], FB[k * 2 + 1]); ctx.lineTo(FT[k * 2], FT[k * 2 + 1]); }
    ctx.stroke();
  }
  ctx.fillStyle = '#ff8f73'; ctx.beginPath(); for (let k = 0; k < np; k++) circ(FT[k * 2], FT[k * 2 + 1], 0.072 * pc); ctx.fill();
}
function wrapWeb(c, alpha, z) {                       // silk over a tree or bush: guy lines to the tile corners, a net on the crown
  const x = TOPX, y = TOPY, r = TOPR;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.arc(x, y, r * 1.03, 0, TAU); ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < 4; k++) { const v = CV[c * 4 + k]; ctx.moveTo(x, y); ctx.lineTo(SX[v] + (x - SX[v]) * 0.1, SY[v] + (y - SY[v]) * 0.1); }
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + 0.4; ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  circ(x, y, r); circ(x, y, r * 0.58);
  ctx.strokeStyle = 'rgba(44,52,130,0.3)'; ctx.lineWidth = 2.3 * z; ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1 * z; ctx.stroke();
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------ pickups
const ITEM_COL = { speed: ['#ff9f1c', '#ffc76b'], rate: ['#3d8bff', '#8dbcff'], life: ['#9457e8', '#c5a0ff'], heal: ['#ff4d6d', '#ff9cae'], purify: ['#00b89f', '#74e6d2'], power: ['#ffc21a', '#ffe58a'], frenzy: ['#ff4fa3', '#ff9fd0'], vigor: ['#2fbf4f', '#8fe89f'] };
function glyph(type, x, y, g) {
  ctx.save(); ctx.translate(x, y); ctx.scale(g, g); ctx.fillStyle = ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.34; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
  if (type === 'speed') { ctx.moveTo(0.25, -1); ctx.lineTo(-0.6, 0.15); ctx.lineTo(-0.05, 0.15); ctx.lineTo(-0.3, 1); ctx.lineTo(0.6, -0.2); ctx.lineTo(0.05, -0.2); ctx.closePath(); ctx.fill(); }
  else if (type === 'rate') { ctx.moveTo(-0.75, -0.62); ctx.lineTo(-0.12, 0); ctx.lineTo(-0.75, 0.62); ctx.moveTo(0.08, -0.62); ctx.lineTo(0.7, 0); ctx.lineTo(0.08, 0.62); ctx.stroke(); }
  else if (type === 'life') { ctx.arc(0, 0, 0.8, 0, TAU); ctx.moveTo(0, -0.46); ctx.lineTo(0, 0); ctx.lineTo(0.36, 0.22); ctx.stroke(); }
  else if (type === 'heal') { ctx.moveTo(0, 0.86); ctx.bezierCurveTo(-1.3, -0.02, -0.76, -1.08, 0, -0.36); ctx.bezierCurveTo(0.76, -1.08, 1.3, -0.02, 0, 0.86); ctx.fill(); }
  else if (type === 'frenzy') { for (let k = 0; k < 6; k++) { const a = k * TAU / 6; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 0.95, Math.sin(a) * 0.95); } ctx.moveTo(0.55, 0); ctx.arc(0, 0, 0.55, 0, TAU); ctx.stroke(); }
  else if (type === 'vigor') { ctx.moveTo(-0.8, 0.5); ctx.lineTo(0, -0.3); ctx.lineTo(0.8, 0.5); ctx.moveTo(-0.8, -0.15); ctx.lineTo(0, -0.95); ctx.lineTo(0.8, -0.15); ctx.stroke(); }
  else if (type === 'purify') { ctx.moveTo(0, -1); ctx.bezierCurveTo(0.95, 0.05, 0.76, 0.95, 0, 0.95); ctx.bezierCurveTo(-0.76, 0.95, -0.95, 0.05, 0, -1); ctx.fill(); }
  else { ctx.fillStyle = '#b25a00'; ctx.moveTo(0, -1.05); ctx.quadraticCurveTo(0.14, -0.14, 1.05, 0); ctx.quadraticCurveTo(0.14, 0.14, 0, 1.05); ctx.quadraticCurveTo(-0.14, 0.14, -1.05, 0); ctx.quadraticCurveTo(-0.14, -0.14, 0, -1.05); ctx.fill(); }
  ctx.restore();
}
function gshadow(x, y, r) {                           // a round shadow lying on the curved ground
  const dx = x - CAM.cx, dy = y - CAM.cy, q = Math.min(1, Math.hypot(dx, dy) / CAM.limb);
  ctx.fillStyle = SHADE; ctx.beginPath(); ctx.ellipse(x, y, r * Math.max(0.25, Math.sqrt(1 - q * q * 0.9)), r, Math.atan2(dy, dx), 0, TAU); ctx.fill();
}
function star4(x, y, r) { ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); }
function drawItem(it, t) {
  proj(it.x, it.y, it.z, 0); gshadow(PJ.x, PJ.y, 0.23 * PJ.c);
  proj(it.x, it.y, it.z, 0.55 + 0.07 * Math.sin(t * 3 + it.x * 40));
  const x = PJ.x, y = PJ.y, C = ITEM_COL[it.type], r = Math.max(3.2, 0.3 * PJ.c) * (it.type === 'power' ? 1.18 : 1);
  ctx.globalAlpha = 0.22 + 0.1 * Math.sin(t * 5 + it.y * 30); dot(x, y, r * 1.75, C[1]); ctx.globalAlpha = 1;
  dot(x, y, r * 1.14, '#ffffff'); dot(x, y, r, C[0]);
  ctx.fillStyle = C[1]; ctx.beginPath(); ctx.arc(x - r * 0.12, y - r * 0.14, r * 0.78, 0, TAU); ctx.fill();
  glyph(it.type, x, y, r * 0.56);
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(x - r * 0.42, y - r * 0.5, r * 0.24, r * 0.12, -0.7, 0, TAU); ctx.fill();
  if (it.type === 'power') { ctx.fillStyle = '#fff6c9'; ctx.beginPath(); for (let k = 0; k < 4; k++) { const a = t * 1.6 + k * TAU / 4; star4(x + Math.cos(a) * r * 1.7, y + Math.sin(a) * r * 1.7, r * 0.26); } ctx.fill(); }
}
const OUT = '#46507a';
const ROCKET_NEW = { body: '#ffffff', shade: '#dfe6f7', fin: '#ff5d6c', dark: '#3b4568', win: '#62d2ff', rim: '#ffffff' };
const ROCKET_OLD = { body: '#cfc5ba', shade: '#ada196', fin: '#b47870', dark: '#4a4458', win: '#52617f', rim: '#e0d6cc' };
function rocketShape(p, wrecked) {                    // upright; base centre at (0, 0), nose at (0, -42)
  ctx.fillStyle = p.fin; ctx.beginPath();
  ctx.moveTo(-6, -15); ctx.quadraticCurveTo(-13, -8, -13, 1); ctx.lineTo(-6, -3); ctx.closePath();
  if (!wrecked) { ctx.moveTo(6, -15); ctx.quadraticCurveTo(13, -8, 13, 1); ctx.lineTo(6, -3); ctx.closePath(); }
  ctx.fill();
  ctx.fillStyle = p.dark; ctx.beginPath(); ctx.moveTo(-3.6, -4); ctx.lineTo(3.6, -4); ctx.lineTo(5, 1); ctx.lineTo(-5, 1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = p.body; ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-6, -24); ctx.quadraticCurveTo(-6, -36, 0, -42); ctx.quadraticCurveTo(6, -36, 6, -24); ctx.lineTo(6, -4); ctx.quadraticCurveTo(0, -1.5, -6, -4); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = p.shade; ctx.fillRect(2.4, -44, 6, 46);
  ctx.fillStyle = p.fin; ctx.fillRect(-8, -44, 16, 14.5); ctx.fillRect(-8, -10.5, 16, 2.6);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(2.4, -44, 6, 14.5);
  if (wrecked) { ctx.fillStyle = '#7b6e66'; ctx.beginPath(); ctx.moveTo(-6, -17); ctx.lineTo(-1.5, -15); ctx.lineTo(-3.4, -11.5); ctx.lineTo(-6, -12); ctx.closePath(); ctx.moveTo(1, -8); ctx.lineTo(6, -9.5); ctx.lineTo(6, -5); ctx.lineTo(2.2, -5.6); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  dot(0, -20, 3.7, p.rim); dot(0, -20, 2.7, p.win);
  if (wrecked) { ctx.strokeStyle = '#2c3350'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(-1.8, -21.6); ctx.lineTo(0.2, -19.8); ctx.lineTo(-0.6, -18.2); ctx.moveTo(0.2, -19.8); ctx.lineTo(1.9, -20.4); ctx.stroke(); }
  else dot(-0.9, -20.9, 0.8, 'rgba(255,255,255,0.85)');
}
function drawPart(kind, x, y, s) {                    // the five ship parts, each inside a 20-unit box
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineJoin = ctx.lineCap = 'round';
  if (kind === 0) {                                   // gear
    const T = 8, w = TAU / T; ctx.beginPath();
    for (let i = 0; i < T; i++) { const a = i * w; ctx.lineTo(Math.cos(a - 0.3 * w) * 6.9, Math.sin(a - 0.3 * w) * 6.9); ctx.lineTo(Math.cos(a - 0.17 * w) * 9.4, Math.sin(a - 0.17 * w) * 9.4); ctx.lineTo(Math.cos(a + 0.17 * w) * 9.4, Math.sin(a + 0.17 * w) * 9.4); ctx.lineTo(Math.cos(a + 0.3 * w) * 6.9, Math.sin(a + 0.3 * w) * 6.9); }
    ctx.closePath(); ctx.fillStyle = '#c6d0e4'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
    dot(0, 0, 4.7, '#95a3c0'); dot(0, 0, 2.3, '#2d3452');
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(0, 0, 5.9, 3.5, 4.5); ctx.stroke();
  } else if (kind === 1) {                            // thruster
    ctx.fillStyle = '#8f9cba'; ctx.beginPath(); ctx.moveTo(-3.8, -2.6); ctx.lineTo(3.8, -2.6); ctx.lineTo(7.6, 7); ctx.quadraticCurveTo(0, 10, -7.6, 7); ctx.closePath(); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.ellipse(0, 7, 5.6, 1.7, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2.6, -1.2); ctx.lineTo(-5, 5.2); ctx.stroke();
    rr(-3.7, -9.6, 7.4, 5.2, 1.3); ctx.fillStyle = '#c6d0e4'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
    rr(-4.7, -5.1, 9.4, 2.7, 1.1); ctx.fillStyle = '#ffb347'; ctx.fill(); ctx.stroke();
  } else if (kind === 2) {                            // mini rocket
    ctx.rotate(0.5); ctx.scale(0.47, 0.47); ctx.translate(0, 20.5); rocketShape(ROCKET_NEW, false);
  } else if (kind === 3) {                            // metal plate
    ctx.rotate(-0.18); rr(-8.2, -6.6, 16.4, 13.2, 2.2); ctx.fillStyle = '#b6c2da'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
    rr(-6.5, -4.9, 13, 9.8, 1.2); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.fillStyle = OUT; ctx.beginPath(); circ(-5.9, -4.3, 0.85); circ(5.9, -4.3, 0.85); circ(5.9, 4.3, 0.85); circ(-5.9, 4.3, 0.85); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-3, 2.6); ctx.lineTo(2.2, -2.6); ctx.moveTo(0.4, 2.8); ctx.lineTo(3, 0.2); ctx.stroke();
  } else {                                            // plastic pipe
    const path = () => { ctx.beginPath(); ctx.moveTo(-5.6, -7.6); ctx.lineTo(-5.6, 2.6); ctx.quadraticCurveTo(-5.6, 6.6, -1.6, 6.6); ctx.lineTo(7.6, 6.6); };
    path(); ctx.strokeStyle = '#1b6fb0'; ctx.lineWidth = 6.6; ctx.lineCap = 'butt'; ctx.stroke();
    path(); ctx.strokeStyle = '#46b3f2'; ctx.lineWidth = 4.9; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6.9, -7); ctx.lineTo(-6.9, 2.6); ctx.quadraticCurveTo(-6.9, 5.2, -4.4, 5.3); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#b9811c'; ctx.lineWidth = 0.8; rr(-9.4, -10, 7.6, 3.2, 1.1); ctx.fill(); ctx.stroke(); rr(6, 2.8, 3.2, 7.6, 1.1); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function drawPartAt(p, t) {
  proj(p.x, p.y, p.z, 0); gshadow(PJ.x, PJ.y, 0.26 * PJ.c);
  proj(p.x, p.y, p.z, 0.5 + 0.08 * Math.sin(t * 2.5 + p.kind));
  const x = PJ.x, y = PJ.y, pc = Math.max(11, PJ.c), a = 0.5 + 0.5 * Math.sin(t * 4 + p.kind);
  ctx.globalAlpha = 0.2 + 0.12 * a; dot(x, y, 0.66 * pc, '#ffd95c'); ctx.globalAlpha = 0.34; dot(x, y, 0.47 * pc, '#fff3b8'); ctx.globalAlpha = 1;
  ctx.fillStyle = '#fffbe0'; ctx.beginPath(); for (let k = 0; k < 3; k++) { const an = t * 1.3 + k * TAU / 3; star4(x + Math.cos(an) * 0.6 * pc, y + Math.sin(an) * 0.6 * pc, 0.07 * pc); } ctx.fill();
  drawPart(p.kind, x, y, 0.041 * pc);
}

// ------------------------------------------------------------ characters, seen from above
// The hero: one round coral body, eight stubby legs with toe pads, big eyes and two glowing feelers.
const LEG_A = [0.66, 1.24, 1.9, 2.48];
function drawHero(x, y, s, face, phase, moving, hurt, dead, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(24,28,96,0.22)'; ctx.beginPath(); ctx.ellipse(1.6, 2.8, 13.5, 12, 0, 0, TAU); ctx.fill();
  ctx.rotate(-face);
  const cf = Math.cos(face), sf = Math.sin(face), lx = cf * -0.62 + sf * 0.78, ly = sf * -0.62 - cf * 0.78;   // light from the upper left, in body space
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) for (let sd = -1; sd <= 1; sd += 2) for (let i = 0; i < 4; i++) {
    const g = (i % 2 ? Math.PI : 0) + (sd > 0 ? 0 : Math.PI);
    const sw = moving ? Math.sin(phase + g) : 0.22 * Math.sin(t * 1.7 + i * 1.3 + sd);
    const bend = i < 2 ? -1 : 1, a0 = LEG_A[i] * sd, af = (LEG_A[i] + bend * 0.2 - sw * 0.27) * sd, ac = (a0 + af) / 2 - bend * 0.3 * sd;
    const ext = 7 + (moving ? 0.9 * Math.cos(phase + g) : 0), rc = 10.6 + ext * 0.5;
    const x0 = -0.8 + Math.cos(a0) * 7.6, y0 = Math.sin(a0) * 6.8, x1 = -0.8 + Math.cos(af) * (9.6 + ext), y1 = Math.sin(af) * (8.5 + ext);
    ctx.strokeStyle = pass ? '#f2645f' : '#b53e4f'; ctx.lineWidth = pass ? 3.1 : 4.7;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(-0.8 + Math.cos(ac) * rc, Math.sin(ac) * rc * 0.92, x1, y1); ctx.stroke();
    dot(x1, y1, pass ? 2.05 : 2.8, pass ? '#ffdccb' : '#b53e4f');
  }
  dot(-11.9, 0, 2.6, '#b53e4f'); dot(-11.9, 0, 1.85, '#f2645f');
  const sq = dead ? 0 : moving ? 0.03 * Math.sin(phase * 2) : 0.018 * Math.sin(t * 2.4);
  ctx.save(); ctx.translate(-0.8, 0); ctx.scale(1 + sq, 1 - sq);
  ctx.fillStyle = '#b53e4f'; ctx.beginPath(); ctx.ellipse(0, 0, 11.2, 9.9, 0, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(lx * 4.5, ly * 4.5, 1.5, 0, 0, 11); g.addColorStop(0, '#ffbba4'); g.addColorStop(0.5, '#ff8168'); g.addColorStop(1, '#f25d55');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, 10.4, 9.1, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff0d8'; ctx.beginPath(); circ(-5.6, 0, 2.5); circ(-1.7, -4.7, 1.7); circ(-1.7, 4.7, 1.7); circ(-8.3, -3.6, 1.05); circ(-8.3, 3.6, 1.05); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.beginPath(); ctx.ellipse(lx * 5.6, ly * 5.2, 3.2, 1.5, Math.atan2(ly, lx) + Math.PI / 2, 0, TAU); ctx.fill();
  ctx.restore();
  const blink = !dead && (t % 3.6) < 0.13;
  for (let sd = -1; sd <= 1; sd += 2) {
    const ex = 5.4, ey = sd * 4.5, wig = Math.sin(t * 3.1 + sd) * 0.9, tx = 14 + wig * 0.4, ty = sd * (6.5 + wig);
    ctx.strokeStyle = '#b53e4f'; ctx.lineWidth = 1.15; ctx.beginPath(); ctx.moveTo(8.2, sd * 2.2); ctx.quadraticCurveTo(12, sd * 2.6, tx, ty); ctx.stroke();
    dot(tx, ty, 3.1, 'rgba(120,250,255,0.3)'); dot(tx, ty, 1.6, '#8ffbff'); dot(tx + lx * 0.5, ty + ly * 0.5, 0.5, '#ffffff');
    dot(ex, ey, 4.15, '#b53e4f'); dot(ex, ey, 3.5, '#ffffff');
    if (dead) { ctx.strokeStyle = '#2b1f57'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(ex - 1.6, ey - 1.6); ctx.lineTo(ex + 1.6, ey + 1.6); ctx.moveTo(ex + 1.6, ey - 1.6); ctx.lineTo(ex - 1.6, ey + 1.6); ctx.stroke(); }
    else if (blink) { dot(ex, ey, 3.5, '#ff8f78'); ctx.strokeStyle = '#b53e4f'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(ex + 0.6, ey - 2.6); ctx.lineTo(ex + 0.6, ey + 2.6); ctx.stroke(); }
    else { dot(ex + 1.1, ey, 2.05, '#2b1f57'); dot(ex + 1.1 + lx * 0.9, ey + ly * 0.9, 0.75, '#ffffff'); }
  }
  ctx.strokeStyle = '#a8343f'; ctx.lineWidth = 0.85; ctx.beginPath(); ctx.arc(7.9, 0, 1.7, -0.85, 0.85); ctx.stroke();
  if (hurt) { ctx.fillStyle = 'rgba(255,70,95,0.5)'; ctx.beginPath(); ctx.ellipse(-0.8, 0, 11.4, 10.1, 0, 0, TAU); ctx.fill(); }
  ctx.restore();
}
// The part thief: a small indigo hopper that carries the pipe on its back.
function drawCritter(x, y, s, face, phase, tangled, carrying, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = SHADE; ctx.beginPath(); ctx.ellipse(1, 1.8, 8, 7, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.rotate(face);
  const hop = tangled ? 0 : Math.sin(phase);
  for (let sd = -1; sd <= 1; sd += 2) { dot(3.4 + hop * sd * 1.6, sd * 5, 2.1, '#ffb347'); dot(-3.4 - hop * sd * 1.6, sd * 5, 2.1, '#ffb347'); }
  if (tangled) ctx.scale(1.08, 0.94);
  dot(0, 0, 6.9, '#4250c4'); dot(0, 0, 6.2, '#6f7dff'); dot(-1.6, 0, 3.6, '#a9b3ff');
  for (let sd = -1; sd <= 1; sd += 2) { dot(-4.6, sd * 4.6, 2.3, '#4250c4'); dot(-4.6, sd * 4.6, 1.5, '#ffd95c'); dot(3.6, sd * 2.6, 2.2, '#ffffff'); dot(4.3, sd * 2.6, 1.15, '#1f2358'); }
  ctx.restore();
  if (carrying) drawPart(4, 0, -1.5, 0.62);
  if (tangled) { ctx.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4 + 0.3; ctx.moveTo(-Math.cos(a) * 8.6, -Math.sin(a) * 8.6); ctx.lineTo(Math.cos(a) * 8.6, Math.sin(a) * 8.6); } circ(0, 0, 8.6); circ(0, 0, 5); ctx.strokeStyle = 'rgba(44,52,130,0.3)'; ctx.lineWidth = 2.2; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.95; ctx.stroke(); }
  ctx.restore();
}
// The slime: a glossy puddle of tar with too many eyes, a wet mouth and feelers that reach for the hero.
function blobR(a, S, t, seed, dir, stretch) { return S * (10.6 + 1.5 * Math.sin(t * 2.3 + a * 3 + seed) + 0.9 * Math.sin(t * 3.4 - a * 5 + seed * 2)) * (1 + stretch * Math.max(0, Math.cos(a - dir))); }
function blobPath(x, y, S, t, seed, dir, stretch) {
  const n = 16, k0 = 1 / Math.cos(Math.PI / n);
  ctx.beginPath();
  for (let k = 0; k <= n; k++) {
    const a = k / n * TAU, r = blobR(a, S, t, seed, dir, stretch), px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.93;
    if (k === 0) ctx.moveTo(px, py);
    else { const am = (k - 0.5) / n * TAU, rm = blobR(am, S, t, seed, dir, stretch) * k0; ctx.quadraticCurveTo(x + Math.cos(am) * rm, y + Math.sin(am) * rm * 0.93, px, py); }
  }
  ctx.closePath();
}
const EYES = [[-3.7, -3.2, 2.9], [4.2, -2.7, 2.1], [0.3, 2.9, 2.3], [-6.4, 1.9, 1.45], [6.9, 2.4, 1.2]];
function drawSlime(x, y, S, t, seed, dir, webbed, corroding) {
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  // what it leaves behind
  ctx.fillStyle = 'rgba(21,12,39,0.86)';
  for (let i = 0; i < 4; i++) { const a = dir + Math.PI + (i - 1.5) * 0.42, l = S * (12.4 + 4.5 * Math.sin(t * 1.7 + i * 2 + seed)); ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * l, y + Math.sin(a) * l, S * 3.4, S * 2.3, a, 0, TAU); ctx.fill(); }
  // feelers toward the hero
  for (let i = -1; i <= 1; i++) {
    const a = dir + i * 0.5, wob = 0.3 * Math.sin(t * 3 + i + seed), l = S * (15.5 + 4 * Math.sin(t * 5 + i * 1.9 + seed));
    const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l;
    ctx.strokeStyle = TAR; ctx.lineWidth = S * 3; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * S * 6, y + Math.sin(a) * S * 6); ctx.quadraticCurveTo(x + Math.cos(a + wob) * l * 0.8, y + Math.sin(a + wob) * l * 0.8, x1, y1); ctx.stroke();
    dot(x1, y1, S * 2.1, TAR); dot(x1 - S * 0.5, y1 - S * 0.6, S * 0.6, 'rgba(200,165,255,0.7)');
  }
  // body
  blobPath(x, y, S, t, seed, dir, 0.2);
  const g = ctx.createRadialGradient(x - 3.5 * S, y - 4.5 * S, S, x, y, 14 * S);
  g.addColorStop(0, '#4d3680'); g.addColorStop(0.42, '#21143b'); g.addColorStop(1, '#0d0719');
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(175,125,255,0.8)'; ctx.lineWidth = Math.max(0.6, 0.9 * S); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.3 * S; ctx.beginPath(); ctx.arc(x - S, y - S, 7.6 * S, 3.55, 4.45); ctx.stroke();
  dot(x - 7.3 * S, y - 1.1 * S, 0.8 * S, 'rgba(255,255,255,0.5)');
  ctx.strokeStyle = 'rgba(120,255,190,0.28)'; ctx.lineWidth = S; ctx.beginPath(); ctx.arc(x + S, y + S, 6.5 * S, 0.5, 1.25); ctx.stroke();
  // boils that swell and burst
  for (let i = 0; i < 5; i++) {
    const ph = (t * 0.55 + i * 0.37 + seed) % 1, bx = x + Math.cos(i * 2.4 + seed) * 6.6 * S, by = y + Math.sin(i * 2.4 + seed) * 5.6 * S;
    if (ph < 0.82) { const r = (0.5 + ph * 3.2) * S; dot(bx, by, r, '#3a2468'); ctx.strokeStyle = 'rgba(200,165,255,0.75)'; ctx.lineWidth = 0.5 * S; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.stroke(); dot(bx - r * 0.35, by - r * 0.4, r * 0.24, 'rgba(240,228,255,0.9)'); }
    else { const d = (ph - 0.82) * 30 * S; ctx.fillStyle = '#9a6cf0'; ctx.beginPath(); for (let k = 0; k < 5; k++) circ(bx + Math.cos(k * 1.26) * d, by + Math.sin(k * 1.26) * d, 0.5 * S); ctx.fill(); }
  }
  // eyes, all on the hero
  for (let i = 0; i < 5; i++) {
    const e = EYES[i], ex = x + e[0] * S, ey = y + e[1] * S, er = e[2] * S;
    dot(ex, ey, er * 1.24, '#0d0719');
    if (((t * 0.31 + i * 0.23 + seed * 0.1) % 1) < 0.035) { ctx.strokeStyle = '#7d5cc4'; ctx.lineWidth = 0.5 * S; ctx.beginPath(); ctx.moveTo(ex - er, ey); ctx.lineTo(ex + er, ey); ctx.stroke(); continue; }
    dot(ex, ey, er, '#eaf072');
    ctx.fillStyle = 'rgba(150,140,30,0.4)'; ctx.beginPath(); ctx.arc(ex, ey, er, 0.12 * Math.PI, 0.88 * Math.PI); ctx.fill();
    if (e[2] > 2) { ctx.strokeStyle = 'rgba(225,60,75,0.75)'; ctx.lineWidth = 0.32 * S; ctx.beginPath(); ctx.moveTo(ex - er * 0.95, ey + er * 0.1); ctx.quadraticCurveTo(ex - er * 0.5, ey - er * 0.25, ex - er * 0.2, ey + er * 0.2); ctx.moveTo(ex + er * 0.9, ey - er * 0.3); ctx.lineTo(ex + er * 0.45, ey - er * 0.1); ctx.stroke(); }
    const pa = dir + 0.45 * Math.sin(t * (0.9 + i * 0.6) + i * 2), pd = er * 0.4;
    ctx.fillStyle = '#0b0614'; ctx.beginPath(); ctx.ellipse(ex + Math.cos(pa) * pd, ey + Math.sin(pa) * pd, er * 0.3, er * 0.56, 0, 0, TAU); ctx.fill();
    dot(ex - er * 0.32, ey - er * 0.38, er * 0.19, 'rgba(255,255,255,0.92)');
  }
  // mouth, teeth and drool
  const mo = (1.3 + 1.1 * Math.abs(Math.sin(t * 3.1 + seed))) * S, mx = x + 1.4 * S, my = y + 6.5 * S, mw = 4.3 * S;
  ctx.fillStyle = '#0d0719'; ctx.beginPath(); ctx.ellipse(mx, my, mw + 0.6 * S, mo + 0.6 * S, 0.08, 0, TAU); ctx.fill();
  ctx.fillStyle = '#7a1230'; ctx.beginPath(); ctx.ellipse(mx, my, mw, mo, 0.08, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f6f0d6'; ctx.beginPath();
  for (let k = -2; k <= 2; k++) { const tx = mx + k * 1.5 * S, top = my - mo * Math.sqrt(Math.max(0, 1 - Math.pow(k * 1.5 * S / mw, 2))); ctx.moveTo(tx - 0.62 * S, top); ctx.lineTo(tx + 0.62 * S, top); ctx.lineTo(tx, top + Math.min(1.5 * S, mo * 0.9)); ctx.closePath(); }
  ctx.fill();
  ctx.strokeStyle = 'rgba(205,255,190,0.75)'; ctx.lineWidth = 0.42 * S; ctx.beginPath();
  for (let k = 0; k < 2; k++) { const dx = mx + (k ? 2.1 : -1.7) * S, dl = (2.2 + 1.8 * Math.sin(t * 1.9 + k * 2.4 + seed)) * S; if (dl > 0.4 * S) { ctx.moveTo(dx, my + mo * 0.8); ctx.lineTo(dx, my + mo * 0.8 + dl); } }
  ctx.stroke();
  if (corroding) { ctx.fillStyle = 'rgba(190,255,150,0.9)'; ctx.beginPath(); for (let k = 0; k < 6; k++) { const ph = (t * 1.4 + k * 0.17) % 1, a = dir + (k - 2.5) * 0.3; circ(x + Math.cos(a) * (12 + ph * 5) * S, y + Math.sin(a) * (12 + ph * 5) * S, (0.9 - ph * 0.6) * S); } ctx.fill(); }
  if (webbed) {                                       // slowed: caught in silk
    ctx.beginPath(); for (let k = 0; k < 5; k++) { const a = k * 0.63 + seed; ctx.moveTo(x + Math.cos(a) * 12.5 * S, y + Math.sin(a) * 11.5 * S); ctx.lineTo(x - Math.cos(a) * 12.5 * S, y - Math.sin(a) * 11.5 * S); }
    ctx.moveTo(x + 7 * S, y); ctx.ellipse(x, y, 7 * S, 6.4 * S, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(44,52,130,0.35)'; ctx.lineWidth = 2 * S; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.85 * S; ctx.stroke();
  }
  ctx.restore();
}
function drawSplit(x, y, t, k, sc) {                  // one slime tearing into two; k runs 0 → 1
  const S = 1.25 * (1 + 0.22 * Math.sin(k * 22) * (1 - k)) * sc, off = (3 + k * 15) * sc, pinch = Math.max(0, 1 - k * 1.2), hw = 8.5 * S * pinch;
  if (pinch > 0.02) {
    ctx.beginPath(); ctx.moveTo(x - off, y - 7.5 * S); ctx.quadraticCurveTo(x, y - hw, x + off, y - 7.5 * S); ctx.lineTo(x + off, y + 7.5 * S); ctx.quadraticCurveTo(x, y + hw, x - off, y + 7.5 * S); ctx.closePath();
    ctx.fillStyle = TAR; ctx.fill(); ctx.strokeStyle = 'rgba(175,125,255,0.8)'; ctx.lineWidth = 0.9 * S; ctx.stroke();
  }
  ctx.strokeStyle = '#21143b'; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) { ctx.lineWidth = Math.max(0.5, 2.6 * (1 - k)) * sc; ctx.beginPath(); ctx.moveTo(x - off * 0.7, y + i * 3.6 * sc); ctx.quadraticCurveTo(x, y + i * 3.6 * sc + (3 * Math.sin(t * 9 + i) + 6 * k) * sc, x + off * 0.7, y + i * 3.6 * sc); ctx.stroke(); }
  drawSlime(x - off, y, S, t, 1.3, Math.PI, false, false);
  drawSlime(x + off, y, S, t + 3, 4.1, 0, false, false);
  ctx.fillStyle = '#9a6cf0'; ctx.beginPath(); for (let i = 0; i < 9; i++) circ(x + Math.sin(i * 7.1 + t * 13) * 6 * sc, y + Math.cos(i * 3.3 + t * 11) * 9 * sc, 0.7 * sc); ctx.fill();
}

// ------------------------------------------------------------ space behind the planet
let BG = null;
function buildBackground() {
  BG = document.createElement('canvas'); BG.width = cv.width; BG.height = cv.height;
  const g = BG.getContext('2d'), W = BG.width, H = BG.height;
  let gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#12174d'); gr.addColorStop(0.55, '#0c0f2e'); gr.addColorStop(1, '#1b0f3e');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (const n of [[0.1, 0.16, 0.44, 'rgba(92,124,255,0.22)'], [0.92, 0.86, 0.5, 'rgba(255,92,180,0.17)'], [0.84, 0.08, 0.36, 'rgba(60,220,210,0.14)'], [0.16, 0.98, 0.4, 'rgba(150,90,255,0.17)']]) {
    const x = n[0] * W, y = n[1] * H, r = n[2] * W; gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, n[3]); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
}
const STW = 660, STH = 450, STARS = [];
{ const r = mulberry32(4242); for (let i = 0; i < 120; i++) STARS.push({ x: r() * STW, y: r() * STH, s: 0.3 + r() * r() * 1.25, d: 0.35 + r() * 0.65, ph: r() * TAU, tw: 0.6 + r() * 1.8, c: r() }); }
let starOX = 0, starOY = 0, havePrev = false; const prevR = new Float64Array(9);
function wrap(v, m) { return ((v % m) + m) % m; }
function drawSpace(t) {
  if (!BG || BG.width !== cv.width) buildBackground();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(BG, 0, 0); ctx.setTransform(SS, 0, 0, SS, 0, 0);
  // the sky drifts against the roll of the planet
  const R = G.R;
  if (havePrev) {
    const wx = (R[6] * prevR[3] + R[7] * prevR[4] + R[8] * prevR[5] - R[3] * prevR[6] - R[4] * prevR[7] - R[5] * prevR[8]) / 2;
    const wy = (R[0] * prevR[6] + R[1] * prevR[7] + R[2] * prevR[8] - R[6] * prevR[0] - R[7] * prevR[1] - R[8] * prevR[2]) / 2;
    if (Math.abs(wx) + Math.abs(wy) < 0.3) { starOX -= wy * 80; starOY -= wx * 80; }
  }
  prevR.set(R); havePrev = true;
  // two small moons far away
  const mx = wrap(520 + starOX * 0.3, STW) - 50, my = wrap(70 + starOY * 0.3, STH) - 50;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(mx, my, 13, 3.6, -0.4, Math.PI * 0.94, Math.PI * 2.06); ctx.stroke();
  ball(mx, my, 7.5, '#e79a6f', '#ffc79a', '#ffe6cf');
  ctx.beginPath(); ctx.ellipse(mx, my, 13, 3.6, -0.4, 0.06 * Math.PI, 0.94 * Math.PI); ctx.stroke();
  ball(wrap(130 + starOX * 0.2, STW) - 50, wrap(330 + starOY * 0.2, STH) - 50, 3.6, '#58c7a4', '#8ff0cf', null);
  for (const s of STARS) {
    const x = wrap(s.x + starOX * s.d, STW) - 50, y = wrap(s.y + starOY * s.d, STH) - 50; if (x > VW + 4 || y > VH + 4 || x < -4 || y < -4) continue;
    ctx.globalAlpha = (0.55 + 0.45 * Math.sin(t * s.tw + s.ph)) * (0.45 + 0.55 * s.d); ctx.fillStyle = s.c < 0.15 ? '#ffd9a8' : s.c < 0.32 ? '#a8d8ff' : '#ffffff';
    ctx.beginPath(); if (s.s > 1.05) star4(x, y, s.s * 2.4); else ctx.arc(x, y, s.s, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawHalo() {                                 // the glow of the atmosphere, behind the planet
  const L = CAM.limb, cx = CAM.cx, cy = CAM.cy, g = ctx.createRadialGradient(cx, cy, L * 0.97, cx, cy, L * 1.2);
  g.addColorStop(0, 'rgba(176,246,255,0.62)'); g.addColorStop(0.3, 'rgba(120,200,255,0.26)'); g.addColorStop(1, 'rgba(110,170,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, L * 1.2, 0, TAU); ctx.arc(cx, cy, L * 0.97, 0, TAU, true); ctx.fill();
}
function paintShade(g2, k) {                          // ground and props dim toward the horizon; one soft highlight
  const L = CAM.limb * k, cx = CAM.cx * k, cy = CAM.cy * k, R1 = L + 30 * k, r0 = L * 0.4;
  let g = g2.createRadialGradient(cx, cy, r0, cx, cy, R1);
  g.addColorStop(0, 'rgba(24,18,84,0)'); g.addColorStop((L - r0) / (R1 - r0) * 0.6, 'rgba(24,18,84,0.15)'); g.addColorStop((L - r0) / (R1 - r0), 'rgba(24,18,84,0.5)'); g.addColorStop(1, 'rgba(24,18,84,0)');
  g2.fillStyle = g; g2.beginPath(); g2.arc(cx, cy, R1, 0, TAU); g2.arc(cx, cy, r0, 0, TAU, true); g2.fill();
  const hx = cx - L * 0.34, hy = cy - L * 0.4, hr = L * 0.46;
  g = g2.createRadialGradient(hx, hy, 0, hx, hy, hr); g.addColorStop(0, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  g2.fillStyle = g; g2.beginPath(); g2.arc(hx, hy, hr, 0, TAU); g2.fill();
}
let SHC = null, shKey = '', shStill = 0;
function drawShade() {
  const key = cv.width + '|' + CAM.limb.toFixed(2) + '|' + CAM.cx.toFixed(2) + '|' + CAM.cy.toFixed(2);
  if (key !== shKey) { shKey = key; shStill = 0; paintShade(ctx, 1); return; }             // camera moving: paint directly
  if (++shStill === 2) { if (!SHC) SHC = document.createElement('canvas'); SHC.width = cv.width; SHC.height = cv.height; paintShade(SHC.getContext('2d'), SS); }
  if (shStill < 2) { paintShade(ctx, 1); return; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(SHC, 0, 0); ctx.setTransform(SS, 0, 0, SS, 0, 0);
}

// ------------------------------------------------------------ one frame
let lastT = -1, TNOW = 0;
function render(t) {
  const dt = lastT < 0 ? 0 : Math.min(0.05, Math.max(0, t - lastT)); lastT = t; TNOW = t;
  const st = G.state;
  const P = st === 'title' ? POSE.title : st === 'dead' ? POSE.dead : (st === 'win' || (st === 'launch' && G.launchT > 2.6)) ? POSE.title : POSE.play;
  camEase(P, st === 'title' ? 1 : 1 - Math.exp(-dt * (st === 'play' ? 3.2 : st === 'dead' ? 1.6 : 0.9)));
  const z = Math.max(0.5, Math.min(1, CAM.zoom)), fine = CAM.zoom > 0.62, hx = CAM.cx, hy = CAM.cy;
  drawSpace(t);
  let shx = 0, shy = 0;
  if (st === 'launch' && G.launchT > 0.5 && G.launchT < 4) { shx = (Math.random() - 0.5) * 2.6; shy = (Math.random() - 0.5) * 2.6; }
  ctx.save(); ctx.translate(shx, shy);
  transformVerts(); collectVisible(); drawHalo(); drawGround(t);
  // everything that stands on the ground: far from the centre first, so nearer crowns overlap what is behind them
  const R = G.R, list = [], lz = CAM.limbZ;
  for (const c of L_OCC) { if (CVZ[c] < lz + 0.012) continue; cellPt(c, 0.5, 0.5, 0); const dx = PJ.x - hx, dy = PJ.y - hy; list.push({ k: -(dx * dx + dy * dy), c }); }
  const vis = (e) => { proj(e.x, e.y, e.z, 0); return PJ.z > lz + 0.02; };
  const key = (bias) => { const dx = PJ.x - hx, dy = PJ.y - hy; return bias - (dx * dx + dy * dy); };
  if (G.wreck && vis(G.wreck)) list.push({ k: key(1e6), f: () => drawWreck(t) });
  for (const it of G.items) if (vis(it)) list.push({ k: key(2e6), f: () => drawItem(it, t) });
  for (const p of G.parts) if (!p.got && !p.carried && vis(p)) list.push({ k: key(2e6), f: () => drawPartAt(p, t) });
  const cr = G.creature;
  if (cr && vis(cr)) {
    const sx = PJ.x, sy = PJ.y, sc = Math.max(0.5, PJ.s);
    const face = cr.flee ? Math.atan2(sy - hy, sx - hx) : Math.atan2(-(R[3] * cr.hx + R[4] * cr.hy + R[5] * cr.hz), R[0] * cr.hx + R[1] * cr.hy + R[2] * cr.hz);
    list.push({ k: key(2e6), f: () => drawCritter(sx, sy, sc, face, cr.phase, cr.tangle > 0, cr.carrying, t) });
  }
  const near = [];
  for (const s of G.slimes) if (vis(s)) {
    const sx = PJ.x, sy = PJ.y, sc = PJ.s, dir = Math.atan2(hy - sy, hx - sx), d = Math.hypot(sx - hx, sy - hy);
    const f = () => { if (s.split > 0) drawSplit(sx, sy, t, 1 - s.split / CFG.SPLIT_T, sc); else { if (s.rage > 0) { ctx.globalAlpha = 0.35 + 0.2 * Math.sin(t * 14); dot(sx, sy, 21 * s.size * sc, '#ff3b5c'); ctx.globalAlpha = 1; } drawSlime(sx, sy, s.size * 1.5 * sc, t, s.seed, dir, s.slow > 0, s.corrode >= 0); } };
    if (d < 40 * CAM.zoom) near.push(f); else list.push({ k: key(3e6), f });
  }
  list.sort((a, b) => a.k - b.k);
  for (const e of list) {
    if (e.f) { e.f(); continue; }
    const c = e.c, o = OBJ[c];
    if (o === FENCE) { drawFence(c); if (FHP[c]) { cellPt(c, 0.5, 0.5, 0.9); const w = 0.7 * PJ.c, k = 1 - FHP[c] / CFG.FENCE_HITS; ctx.fillStyle = 'rgba(16,18,54,0.75)'; rr(PJ.x - w / 2, PJ.y - 1.6, w, 3.2, 1.6); ctx.fill(); ctx.fillStyle = '#ffd166'; rr(PJ.x - w / 2, PJ.y - 1.6, Math.max(3.2, w * k), 3.2, 1.6); ctx.fill(); } }
    else { if (o === TREE) drawTree(c, fine); else drawBush(c, fine); if (WEBT[c] > 0) wrapWeb(c, WEBT[c] < 2 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 5)) : 1, z); }
  }
  drawShade(); if (shx || shy) ctx.translate(shx, shy);
  // the hero stays in the middle of the planet's disc; the slime is drawn over it when they touch
  if (st === 'play' || st === 'dead' || (st === 'launch' && G.launchT < 0.5)) drawHero(hx, hy, 0.9 * CAM.zoom, G.face, G.walkPhase, G.moving, G.hurtT > 0 && ((t * 16) | 0) & 1, st === 'dead', t);
  for (const f of near) f();
  // silk in flight
  ctx.lineCap = 'round';
  for (const p of G.proj) if (vis(p)) {
    proj(p.x, p.y, p.z, 0.3); const x = PJ.x, y = PJ.y, mx0 = hx + Math.cos(G.face) * 10 * CAM.zoom, my0 = hy - Math.sin(G.face) * 10 * CAM.zoom;
    ctx.strokeStyle = 'rgba(44,52,130,0.28)'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(mx0, my0); ctx.lineTo(x, y); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.globalAlpha = 0.35; dot(x, y, 4.6, '#ffffff'); ctx.globalAlpha = 1; dot(x, y, 2.5, '#ffffff');
  }
  for (const f of G.fx) if (vis(f)) drawFx(f, t);
  ctx.restore();
  if (st === 'launch' && G.launchT < 0.6) { ctx.fillStyle = 'rgba(255,255,255,' + (1 - G.launchT / 0.6).toFixed(2) + ')'; ctx.fillRect(0, 0, VW, VH); }
  if (st === 'play') {
    drawPointer(t);
    if (G.hurtT > 0) { const g = ctx.createRadialGradient(VW / 2, VH / 2, VH * 0.36, VW / 2, VH / 2, VW * 0.62); g.addColorStop(0, 'rgba(255,40,80,0)'); g.addColorStop(1, 'rgba(255,40,80,' + (0.42 + 0.14 * Math.sin(t * 30)).toFixed(2) + ')'); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); }
    drawGlobe(t);
  }
}
function drawWreck(t) {
  const w = G.wreck, lt = G.launchT, st = G.state, fixed = st === 'launch' || st === 'win';
  proj(w.x, w.y, w.z, 0); const sx = PJ.x, sy = PJ.y, sc = PJ.s;
  if (!fixed) {
    // the repair ring, traced on the ground
    let ax = 0, ay = 1, az = 0; if (Math.abs(w.y) > 0.9) { ax = 1; ay = 0; }
    let ux = ay * w.z - az * w.y, uy = az * w.x - ax * w.z, uz = ax * w.y - ay * w.x; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const vx = w.y * uz - w.z * uy, vy = w.z * ux - w.x * uz, vz = w.x * uy - w.y * ux, a = CFG.REPAIR_RADIUS * CELL_ANG, ca = Math.cos(a), sa = Math.sin(a);
    ctx.beginPath();
    for (let k = 0; k <= 48; k++) { const th = k / 48 * TAU, c = Math.cos(th) * sa, s = Math.sin(th) * sa; proj(w.x * ca + ux * c + vx * s, w.y * ca + uy * c + vy * s, w.z * ca + uz * c + vz * s, 0); if (k) ctx.lineTo(PJ.x, PJ.y); else ctx.moveTo(PJ.x, PJ.y); }
    ctx.fillStyle = G.repairing ? 'rgba(125,240,191,0.2)' : 'rgba(255,209,102,0.16)'; ctx.fill();
    ctx.strokeStyle = G.repairing ? '#3fd8a0' : '#f0a92e'; ctx.lineWidth = 1.5 * Math.max(0.6, sc); ctx.setLineDash([5, 4]); ctx.lineDashOffset = -t * 12; ctx.stroke(); ctx.setLineDash([]);
    // the wreck lies on its side
    ctx.save(); ctx.translate(sx, sy); ctx.scale(sc, sc);
    ctx.fillStyle = SHADE; ctx.beginPath(); ctx.ellipse(1.5, 3, 24, 10, -0.2, 0, TAU); ctx.fill();
    ctx.rotate(1.36); ctx.translate(0, 21); rocketShape(ROCKET_OLD, true); ctx.restore();
    for (let k = 0; k < 4; k++) { const ph = (t * 0.5 + k * 0.25) % 1; ctx.globalAlpha = 0.42 * (1 - ph); dot(sx + (-9 + Math.sin(k * 3 + t) * 3 + ph * 8) * sc, sy - (4 + ph * 22) * sc, (2.2 + ph * 5) * sc, '#e9ecff'); }
    ctx.globalAlpha = 1;
    if (G.repairing) { ctx.fillStyle = '#ffe27a'; ctx.beginPath(); for (let k = 0; k < 4; k++) { const q = t * 2.2 + k * 0.25, ph = q % 1, n = Math.floor(q); star4(sx + Math.sin(k * 2.4 + n * 1.7) * 15 * sc, sy + Math.cos(k * 1.9 + n * 2.3) * 8 * sc, (0.6 + 2.6 * Math.sin(ph * Math.PI)) * sc); } ctx.fill(); }
  } else {
    // repaired: it stands up, fires and leaves
    const rise = lt > 2.6 ? Math.pow(lt - 2.6, 2) * 13 : 0, rs = Math.max(0.62, sc), y0 = sy + 4 * rs - rise;
    if (lt > 0.6 && lt < 6) for (let k = 0; k < 7; k++) { const ph = (lt * 0.9 + k * 0.15) % 1; ctx.globalAlpha = 0.55 * (1 - ph); dot(sx + (k - 3) * 12 * ph * rs, sy + (5 - ph * 4) * rs, (3 + ph * 8) * rs, '#f3f4ff'); }
    ctx.globalAlpha = 1;
    const fl = lt > 0.6 ? (lt > 2.6 ? 26 : 8) * (0.75 + 0.25 * Math.sin(t * 47)) * rs : 0;
    if (fl > 0) for (const q of [[4.4, 1, '#ff8a3d'], [2.9, 0.68, '#ffd166'], [1.5, 0.38, '#fff8dc']]) { ctx.fillStyle = q[2]; ctx.beginPath(); ctx.moveTo(sx - q[0] * rs, y0 - rs); ctx.quadraticCurveTo(sx - q[0] * 1.1 * rs, y0 + fl * q[1] * 0.5, sx, y0 + fl * q[1]); ctx.quadraticCurveTo(sx + q[0] * 1.1 * rs, y0 + fl * q[1] * 0.5, sx + q[0] * rs, y0 - rs); ctx.closePath(); ctx.fill(); }
    ctx.save(); ctx.translate(sx, y0); ctx.scale(rs, rs); rocketShape(ROCKET_NEW, false); ctx.restore();
  }
}
function drawFx(f, t) {
  const sx = PJ.x, sy = PJ.y, sc = Math.max(0.55, PJ.s), k = f.t / 0.5, a = Math.max(0, 1 - k);
  ctx.lineCap = 'round';
  if (f.type === 'burst') {                           // silk bursting on the slime
    ctx.globalAlpha = a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4 * sc; ctx.beginPath();
    for (let i = 0; i < 12; i++) { const an = i * 0.5236 + 0.3, l0 = (3 + k * 9) * sc, l1 = (8 + k * 23) * sc; ctx.moveTo(sx + Math.cos(an) * l0, sy + Math.sin(an) * l0); ctx.lineTo(sx + Math.cos(an) * l1, sy + Math.sin(an) * l1); }
    circ(sx, sy, (4 + k * 13) * sc); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); for (let i = 0; i < 6; i++) { const an = i * 1.047 + 0.8; circ(sx + Math.cos(an) * (10 + k * 26) * sc, sy + Math.sin(an) * (10 + k * 26) * sc, 1.1 * sc); } ctx.fill(); ctx.globalAlpha = 1;
  } else if (f.type === 'web') {
    ctx.globalAlpha = 0.9 * a; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2 * sc; ctx.beginPath(); circ(sx, sy, (3 + k * 13) * sc); circ(sx, sy, (1 + k * 7) * sc); ctx.stroke(); ctx.globalAlpha = 1;
  } else if (f.type === 'puff') {
    ctx.globalAlpha = 0.7 * a; ctx.fillStyle = '#d9dcf5'; ctx.beginPath(); for (let i = 0; i < 5; i++) { const an = i * 1.257 + 0.4; circ(sx + Math.cos(an) * k * 11 * sc, sy + Math.sin(an) * k * 11 * sc, (1.4 + k * 2.4) * sc); } ctx.fill(); ctx.globalAlpha = 1;
  } else if (f.type === 'poof') {
    ctx.globalAlpha = a;
    for (let i = 0; i < 12; i++) { const an = i * 0.5236, d = k * 23 * sc; dot(sx + Math.cos(an) * d, sy + Math.sin(an) * d * 0.8 + k * k * 9 * sc, Math.max(0.3, 2.2 - k) * sc, ['#fff6e2', '#37c486', '#ffb04d', '#9675f0'][i & 3]); }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2 * sc; ctx.beginPath(); ctx.arc(sx, sy, (5 + k * 16) * sc, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  } else if (f.type === 'pickup' || f.type === 'sparkle') {
    ctx.globalAlpha = a; ctx.fillStyle = f.type === 'pickup' ? '#ffe27a' : '#8ff5d6'; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const an = i * 0.785, d = (5 + k * 17) * sc; star4(sx + Math.cos(an) * d, sy + Math.sin(an) * d - k * 8 * sc, Math.max(0.3, 2.6 - k * 1.4) * sc); }
    ctx.fill(); ctx.globalAlpha = 1;
  } else if (f.type === 'boom') {
    const kk = Math.min(1, f.t / 1.2); ctx.globalAlpha = 1 - kk; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4.5 * (1 - kk) + 0.5; ctx.beginPath(); ctx.arc(sx, sy, kk * 150, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.5 * (1 - kk) + 0.5; ctx.beginPath(); ctx.arc(sx, sy, kk * 105, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
  }
}
function drawPointer(t) {                             // an arrow circling the hero: toward the wreck, or toward a part after a long search
  let tx, ty, tz, col;
  if (G.wreck) { tx = G.wreck.x; ty = G.wreck.y; tz = G.wreck.z; col = '#ffd166'; }
  else if (G.sincePart > CFG.HINT_WAIT) {
    let bd = 1e9; for (const p of G.parts) if (!p.got) { const d = angCells(p.x, p.y, p.z, G.px, G.py, G.pz); if (d < bd) { bd = d; tx = p.x; ty = p.y; tz = p.z; } }
    if (bd > 1e8) return; col = '#8ffbff';
  } else return;
  const R = G.R, vx = R[0] * tx + R[1] * ty + R[2] * tz, vy = R[3] * tx + R[4] * ty + R[5] * tz;
  if (Math.hypot(vx, vy) < 0.02) return;
  proj(tx, ty, tz, 0); if (PJ.z > CAM.limbZ + 0.05 && Math.hypot(PJ.x - CAM.cx, PJ.y - CAM.cy) < 50) return;   // already close by
  const a = Math.atan2(-vy, vx), rad = 34 + Math.sin(t * 6) * 2;
  ctx.save(); ctx.translate(CAM.cx + Math.cos(a) * rad, CAM.cy + Math.sin(a) * rad); ctx.rotate(a); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4.5, -5.6); ctx.lineTo(-1.6, 0); ctx.lineTo(-4.5, 5.6); ctx.closePath();
  ctx.strokeStyle = 'rgba(12,15,46,0.85)'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
}
function drawGlobe(t) {                               // where the hero is on the planet, and nothing else
  const gx = 34, gy = VH - 38, r = 19, al = Math.min(1, Math.max(0, (CAM.zoom - 0.8) * 5));
  if (al <= 0) return;
  ctx.globalAlpha = al;
  ctx.fillStyle = 'rgba(16,18,54,0.68)'; rr(gx - 26, gy - 30, 52, 60, 9); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.5; ctx.stroke();
  const g = ctx.createRadialGradient(gx - 6, gy - 7, 2, gx, gy, r); g.addColorStop(0, '#b6f7dc'); g.addColorStop(0.6, '#4fc7b0'); g.addColorStop(1, '#2f8fa8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 0.6; ctx.beginPath();
  ctx.ellipse(gx, gy, r, r * 0.32, 0, 0, TAU); ctx.moveTo(gx + r * 0.42, gy); ctx.ellipse(gx, gy, r * 0.42, r, 0, 0, TAU);
  ctx.moveTo(gx - r * 0.866, gy - r * 0.5); ctx.lineTo(gx + r * 0.866, gy - r * 0.5); ctx.moveTo(gx - r * 0.866, gy + r * 0.5); ctx.lineTo(gx + r * 0.866, gy + r * 0.5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(gx, gy, r, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#f7f5ff'; ctx.font = '600 6px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', gx, gy - r - 5.4); ctx.fillText('S', gx, gy + r + 5.8);
  const x = gx + G.px * r, y = gy - G.py * r, pu = 0.5 + 0.5 * Math.sin(t * 5);
  if (G.pz >= 0) { dot(x, y, 3.4 + pu * 1.2, 'rgba(255,255,255,0.45)'); dot(x, y, 2.5, '#ffffff'); dot(x, y, 1.7, '#ff6f5e'); }
  else { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.9; ctx.setLineDash([1.6, 1.4]); ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
  ctx.globalAlpha = 1;
}
function partIconURL(kind) {                          // the same drawings, as images for the HUD
  const c = document.createElement('canvas'); c.width = c.height = 120; const keep = ctx; ctx = c.getContext('2d');
  drawPart(kind, 60, 60, 4.6); ctx = keep; return c.toDataURL();
}

// ------------------------------------------------------------ HUD
const $ = (id) => document.getElementById(id);
const HUD = { hp: $('hpf'), st: $('stf'), silk: $('silk'), parts: $('parts'), pcount: $('pcount'), ups: $('ups'), pollt: $('pollt'), pollf: $('pollf'), repair: $('repair'), replab: $('replab'), repf: $('repf'), toast: $('toast'), ov: $('ov'), hud: $('hud'), cool: $('cool'), hint: $('hint') };
function buildHud() {
  HUD.silk.innerHTML = ''; for (let i = 0; i < 6; i++) { const d = document.createElement('i'); d.appendChild(document.createElement('b')); HUD.silk.appendChild(d); }
  HUD.parts.innerHTML = ''; for (let k = 0; k < 5; k++) { const im = document.createElement('img'); im.src = partIconURL(k); im.alt = im.title = PART_NAMES[k]; HUD.parts.appendChild(im); }
}
let shownUps = '';
function updateHud() {
  const playing = G.state === 'play';
  HUD.hud.style.display = (playing || G.state === 'launch') ? 'block' : 'none';
  if (!playing && G.state !== 'launch') return;
  HUD.hp.style.width = (G.hp / CFG.HP * 100).toFixed(1) + '%';
  HUD.st.style.width = (G.stam * 100).toFixed(1) + '%'; HUD.st.parentNode.classList.toggle('low', G.exhausted);
  const segs = HUD.silk.children;
  for (let i = 0; i < segs.length; i++) segs[i].firstChild.style.width = (Math.max(0, Math.min(1, G.silk / CFG.SILK_CAP * 6 - i)) * 100).toFixed(0) + '%';
  HUD.silk.classList.toggle('hot', G.overheat > 0);
  HUD.cool.textContent = G.overheat > 0 ? 'Cooling ' + G.overheat.toFixed(1) + ' s' : '';
  const ims = HUD.parts.children; for (let i = 0; i < ims.length; i++) ims[i].classList.toggle('on', G.parts[i].got);
  HUD.pcount.textContent = G.got + '/5';
  const u = G.up, a = [];
  if (u.speed) a.push('Speed ×' + u.speed); if (u.rate) a.push('Fire rate ×' + u.rate); if (u.life) a.push('Web time ×' + u.life); if (u.power) a.push('Power silk');
  if (G.frenzy > 0) a.push('Silk frenzy ' + Math.ceil(G.frenzy) + ' s'); if (G.vigor > 0) a.push('Endless stamina ' + Math.ceil(G.vigor) + ' s');
  const ups = a.join('|'); if (ups !== shownUps) { shownUps = ups; HUD.ups.innerHTML = a.map((s) => '<span class="glass">' + s + '</span>').join(''); }
  const pol = Math.round(G.blackCount / NC * 100);
  HUD.pollt.textContent = 'Pollution ' + pol + '%'; HUD.pollf.style.width = pol + '%';
  HUD.repair.style.display = G.wreck ? 'block' : 'none';
  if (G.wreck) {
    HUD.repf.style.width = (G.repair / CFG.REPAIR_T * 100).toFixed(1) + '%'; HUD.repair.classList.toggle('active', G.repairing || G.state === 'launch');
    HUD.replab.textContent = G.state === 'launch' ? 'Ship repaired' : G.repairing ? 'Repairing the ship, ' + Math.ceil(CFG.REPAIR_T - G.repair) + ' s to go' : 'Stand by the ship to repair it';
  }
  HUD.toast.textContent = G.toastT > 0 ? G.toast : ''; HUD.toast.style.opacity = G.toastT > 0 ? Math.min(1, G.toastT * 2) : 0;
  HUD.hint.style.opacity = playing && G.time < 30 ? Math.min(1, (30 - G.time) / 3) : 0;
}
let shownState = '';
function fmtTime(s) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ' min ' + (r < 10 ? '0' : '') + r + ' s'; }
function updateOverlay() {
  if (G.state === shownState) return; shownState = G.state;
  const ov = HUD.ov, pol = Math.round(G.blackCount / NC * 100) + '%';
  if (G.state === 'title') {
    ov.className = 'show';
    ov.innerHTML = '<div class="col"><h1>Black Tide</h1><p class="sub">Survive on a tiny planet the slime is eating.</p>' +
      '<div class="keys"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Walk, and the planet rolls under you</span><span><kbd>Shift</kbd></span><span>Run while your stamina lasts</span><span><kbd>Space</kbd></span><span>Hold to spray silk; it cleans tar</span><span><kbd>G</kbd></span><span>Hold to keep a web under you</span></div>' +
      '<p>A black slime hunts you and never stops. Every tile it crosses turns to tar, and the tar keeps creeping outward. Silk slows the slime, bridges the tar and builds walls. Find the five ship parts, repair the ship and leave.</p>' +
      '<div class="go"><button id="go">Start game</button><span>or press any key</span></div><p class="touch">This game needs a keyboard.</p></div>';
    $('go').onclick = () => begin();
  } else if (G.state === 'dead') {
    ov.className = 'show dead';
    ov.innerHTML = '<div class="col"><h1>The tide took you</h1><dl><dt>You survived</dt><dd>' + fmtTime(G.time) + '</dd><dt>Ship parts found</dt><dd>' + G.got + ' of 5</dd><dt>Planet under tar</dt><dd>' + pol + '</dd></dl><div class="go"><button id="go">Play again</button><span>or press R</span></div></div>';
    $('go').onclick = () => restart();
  } else if (G.state === 'win') {
    ov.className = 'show win';
    ov.innerHTML = '<div class="col"><h1>You escaped</h1><dl><dt>Time on the planet</dt><dd>' + fmtTime(G.time) + '</dd><dt>Planet under tar at lift-off</dt><dd>' + pol + '</dd></dl><div class="go"><button id="go">Play again</button><span>or press R</span></div></div>';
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
  if (G.state === 'title' && !e.repeat && e.code !== 'Tab' && e.code !== 'Escape' && e.code !== 'F11') begin();
  else if ((G.state === 'dead' || G.state === 'win') && (e.code === 'KeyR' || e.code === 'Enter')) restart();
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) { keys[k] = false; e.preventDefault(); } });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function fit() {
  const s = Math.min(window.innerWidth / VW, window.innerHeight / VH), w = Math.max(1, Math.floor(VW * s)), h = Math.max(1, Math.floor(VH * s)), el = $('wrap');
  el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.setProperty('--u', (w / VW) + 'px');
  const bw = Math.min(MAXW, Math.round(w * Math.min(2, window.devicePixelRatio || 1))), bh = Math.round(bw * VH / VW);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; BG = null; }
  SS = bw / VW;
}
window.addEventListener('resize', fit);
let lastTs = 0, slowT = 0, slowN = 0;
function frame(ts) {
  const raw = (ts - lastTs) / 1000 || 0, dt = Math.min(0.05, raw); lastTs = ts;
  update(dt); render(ts / 1000); updateHud(); updateOverlay();
  // if this machine cannot keep up, draw fewer pixels rather than drop frames
  if (raw < 0.25) { slowT += raw; if (++slowN >= 90) { if (slowT / slowN > 0.027 && MAXW > 1120) { MAXW = Math.max(1120, Math.round(cv.width * 0.75)); fit(); } slowT = 0; slowN = 0; } }
  requestAnimationFrame(frame);
}
newGame(); buildHud(); fit(); requestAnimationFrame(frame);
