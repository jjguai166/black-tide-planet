'use strict';
// ============================================================ Tunable values
const CFG = {
  N: 20,                 // N×N cells per face, 6 faces
  VIEW_W: 560, VIEW_H: 350,
  CAM_DIST: 1.5,         // camera distance from the planet centre, in planet radii (closer = stronger curvature)
  LIMB_PX: 160,          // on-screen radius of the planet, in game pixels
  HP: 100,
  WALK: 2.5,             // walk speed, cells per second
  RUN_MULT: 1.6,
  STAMINA_DRAIN: 4,      // seconds of running until empty
  STAMINA_REGEN: 6,      // seconds to refill
  WRAP_SLOW: 0.5,        // speed multiplier inside a webbed tree or bush
  SLIME_SPEED: 0.8,      // slime speed relative to player walk
  SLIME_SLOW: 0.62,      // slime speed after a silk hit
  SLIME_SLOW_T: 1.2,
  CORRODE_T: 1.5,        // seconds for a slime to corrode one web cell
  HOLD_MAX: 3,           // silk and webs can hold a slime back this long in total …
  RAGE_T: 5,             // … then it shrugs silk off and tears through webs for this long
  FENCE_HITS: 7,         // power-silk shots needed to break one fence tile
  DMG: 30,               // damage per second
  SPREAD_MIN: 22, SPREAD_MAX: 34,     // per-cell wait before it creeps into a neighbour (seconds); with INFECT_T this is ~30 s per cell
  INFECT_T: 2,           // seconds to creep into a neighbouring cell
  FIRE_INT: 0.22,        // seconds per silk shot while the key is held
  SILK_CAP: 10,          // seconds of continuous spraying before the glands overheat
  SILK_COOLDOWN: 5,
  SILK_REGEN: 2,         // seconds of spray regained per second of rest
  FRENZY_T: 30, FRENZY_INT: 0.07,   // silk frenzy: very fast fire that costs nothing
  VIGOR_T: 30,           // endless stamina
  RANGE: 8,              // range in cells
  SILK_SPEED: 20,        // silk flight speed, cells per second
  WEB_LIFE: 10, WEB_LIFE_UP: 5, WEB_BLACK_LIFE: 3,
  ITEMS_ON_FIELD: 4, ITEM_RESPAWN: 20,
  PURIFY_T: 30, PURIFY_RADIUS: 1,   // purify clears the hit cell and its neighbours
  SPEED_UP: 0.15, RATE_UP: 0.25, HEAL: 30, MAX_STACK: 3,
  HINT_WAIT: 300,        // seconds without a new part before the hint pointer shows
  REPAIR_T: 45,          // ship repair time (seconds)
  REPAIR_RADIUS: 1.6,    // repair zone radius (cells)
  SPLIT_AT_PARTS: 3,     // the slime splits when this many parts are collected
  SPLIT_T: 2,
  TANGLE_T: 4,
  TREE_DENSITY: 0.07, BUSH_DENSITY: 0.07,
};

const N = CFG.N, NN = N * N, NC = 6 * NN;
const HALF_PI = Math.PI / 2, CELL_ANG = HALF_PI / N;
const TREE = 1, BUSH = 2, FENCE = 3;
const PART_NAMES = ['Gear', 'Thruster', 'Mini rocket', 'Metal plate', 'Plastic pipe'];
const ITEM_NAMES = { speed: 'Speed up', rate: 'Silk fire rate', life: 'Web duration', heal: 'Health', purify: 'Wide purify', power: 'Power silk', frenzy: 'Silk frenzy', vigor: 'Endless stamina' };

// ------------------------------------------------------------ grid data
const CX = new Float32Array(NC), CY = new Float32Array(NC), CZ = new Float32Array(NC);
const NB = new Int32Array(NC * 4);
const TER = new Uint8Array(NC), OBJ = new Uint8Array(NC), DECO = new Uint8Array(NC), OVAR = new Uint8Array(NC);
const BLACK = new Uint8Array(NC), IMM = new Uint8Array(NC), INFK = new Uint8Array(NC), WTOUCH = new Uint8Array(NC);
const INF = new Float32Array(NC), SPREADT = new Float32Array(NC), WEBT = new Float32Array(NC), DIST = new Float32Array(NC);
const CR = new Uint8Array(NC), CG = new Uint8Array(NC), CB = new Uint8Array(NC);
const RES = new Uint8Array(NC), FHP = new Uint8Array(NC);
const V3 = [0, 0, 0];

function cellOf(x, y, z) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f, a, b;
  if (ax >= ay && ax >= az) { f = x > 0 ? 0 : 1; a = y / ax; b = z / ax; }
  else if (ay >= az) { f = y > 0 ? 2 : 3; a = z / ay; b = x / ay; }
  else { f = z > 0 ? 4 : 5; a = x / az; b = y / az; }
  let i = ((Math.atan(a) / HALF_PI + 0.5) * N) | 0, j = ((Math.atan(b) / HALF_PI + 0.5) * N) | 0;
  if (i < 0) i = 0; else if (i >= N) i = N - 1;
  if (j < 0) j = 0; else if (j >= N) j = N - 1;
  return f * NN + j * N + i;
}
function pointAt(f, ci, cj, out) {
  const a = Math.tan((ci / N - 0.5) * HALF_PI), b = Math.tan((cj / N - 0.5) * HALF_PI);
  let x, y, z;
  switch (f) {
    case 0: x = 1; y = a; z = b; break;
    case 1: x = -1; y = a; z = b; break;
    case 2: x = b; y = 1; z = a; break;
    case 3: x = b; y = -1; z = a; break;
    case 4: x = a; y = b; z = 1; break;
    default: x = a; y = b; z = -1;
  }
  const l = Math.hypot(x, y, z);
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
}
(function initGeometry() {
  for (let f = 0; f < 6; f++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = f * NN + j * N + i;
    pointAt(f, i + 0.5, j + 0.5, V3); CX[c] = V3[0]; CY[c] = V3[1]; CZ[c] = V3[2];
    const d = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let k = 0; k < 4; k++) {
      pointAt(f, i + 0.5 + d[k][0], j + 0.5 + d[k][1], V3);
      NB[c * 4 + k] = cellOf(V3[0], V3[1], V3[2]);
    }
  }
})();
function sideOf(t, s) { for (let k = 0; k < 4; k++) if (NB[t * 4 + k] === s) return k; return 0; }
function isNb(a, b) { return NB[a * 4] === b || NB[a * 4 + 1] === b || NB[a * 4 + 2] === b || NB[a * 4 + 3] === b; }
function cellAt(f, i, j) { return f * NN + j * N + i; }

// ------------------------------------------------------------ random and noise
let rnd = Math.random;
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function h3(x, y, z, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(s, 1013904223)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(xi, yi, zi, s), h3(xi + 1, yi, zi, s), u), L(h3(xi, yi + 1, zi, s), h3(xi + 1, yi + 1, zi, s), u), v),
    L(L(h3(xi, yi, zi + 1, s), h3(xi + 1, yi, zi + 1, s), u), L(h3(xi, yi + 1, zi + 1, s), h3(xi + 1, yi + 1, zi + 1, s), u), v), w);
}

// ------------------------------------------------------------ sphere helpers
function dotC(c, x, y, z) { return CX[c] * x + CY[c] * y + CZ[c] * z; }
function angCells(ax, ay, az, bx, by, bz) { let d = ax * bx + ay * by + az * bz; if (d > 1) d = 1; else if (d < -1) d = -1; return Math.acos(d) / CELL_ANG; }
const TMP = [0, 0, 0];
// step ang radians along the great circle from p toward t (away=true moves away); result in TMP
function stepToward(px, py, pz, tx, ty, tz, ang, away) {
  let d = px * tx + py * ty + pz * tz;
  let dx = tx - d * px, dy = ty - d * py, dz = tz - d * pz;
  const l = Math.hypot(dx, dy, dz);
  if (l < 1e-7) { TMP[0] = px; TMP[1] = py; TMP[2] = pz; return; }
  dx /= l; dy /= l; dz /= l;
  if (away) { dx = -dx; dy = -dy; dz = -dz; }
  else { const rest = Math.acos(Math.max(-1, Math.min(1, d))); if (ang > rest) ang = rest; }
  const c = Math.cos(ang), s = Math.sin(ang);
  let x = px * c + dx * s, y = py * c + dy * s, z = pz * c + dz * s;
  const n = Math.hypot(x, y, z); TMP[0] = x / n; TMP[1] = y / n; TMP[2] = z / n;
}

// ------------------------------------------------------------ game state
const keys = { up: false, down: false, left: false, right: false, shift: false, space: false, g: false };
let G = null;

function spreadTime() { return CFG.SPREAD_MIN + rnd() * (CFG.SPREAD_MAX - CFG.SPREAD_MIN); }
function setBlack(c) {
  if (IMM[c] || BLACK[c]) return;
  BLACK[c] = 1; INF[c] = 0; SPREADT[c] = spreadTime();
  if (WEBT[c] > CFG.WEB_BLACK_LIFE) WEBT[c] = CFG.WEB_BLACK_LIFE;
}
function cleanseCell(c) { if (BLACK[c]) { BLACK[c] = 0; SPREADT[c] = 0; } INF[c] = 0; }
function cleanse(c) {
  cleanseCell(c);
  fx('sparkle', CX[c], CY[c], CZ[c]);
}
function webLife() { return CFG.WEB_LIFE + CFG.WEB_LIFE_UP * G.up.life; }
function placeWeb(c) {
  if (BLACK[c] || INF[c] > 0) { cleanse(c); let held = false; for (const s of G.slimes) if (s.cell === c) held = true; if (!held) return; }
  WEBT[c] = webLife();
  WTOUCH[c] = 0;
  fx('web', CX[c], CY[c], CZ[c]);
}
function fx(type, x, y, z) { if (G) G.fx.push({ type, x, y, z, t: 0 }); }
function toast(text) { G.toast = text; G.toastT = 2.6; }

function pickSpot(chosen, sep, pred) {
  for (let tries = 0; tries < 4000; tries++) {
    if (tries && tries % 500 === 0) sep *= 0.85;
    const f = (rnd() * 6) | 0, i = 3 + ((rnd() * (N - 6)) | 0), j = 3 + ((rnd() * (N - 6)) | 0);
    const c = cellAt(f, i, j);
    let ok = true;
    for (const o of chosen) if (angCells(CX[c], CY[c], CZ[c], CX[o], CY[o], CZ[o]) < sep) { ok = false; break; }
    if (ok && (!pred || pred(c))) { chosen.push(c); return c; }
  }
  const c = cellAt((rnd() * 6) | 0, 5, 5); chosen.push(c); return c;
}
function around(c, r) { // square of radius r around c on the same face (used only for centres far from face edges)
  const f = (c / NN) | 0, j = ((c % NN) / N) | 0, i = c % N, out = [];
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    const ii = i + di, jj = j + dj;
    if (ii >= 0 && ii < N && jj >= 0 && jj < N) out.push({ c: cellAt(f, ii, jj), di, dj });
  }
  return out;
}

function newGame(seed) {
  seed = (seed === undefined ? (Date.now() & 0x7fffffff) : seed) | 0;
  rnd = mulberry32(seed);
  for (const a of [TER, OBJ, DECO, OVAR, BLACK, IMM, INFK, WTOUCH, RES, FHP]) a.fill(0);
  for (const a of [INF, SPREADT, WEBT]) a.fill(0);
  DIST.fill(1e9);
  G = {
    seed, state: 'title', time: 0,
    R: new Float64Array(9), px: 0, py: 0, pz: 1, pcell: 0,
    hp: CFG.HP, stam: 1, exhausted: false, face: 0, fdx: 1, fdy: 0, walkPhase: 0, moving: false, running: false,
    silk: CFG.SILK_CAP, overheat: 0, fireCd: 0,
    up: { speed: 0, rate: 0, life: 0, power: 0 }, purify: 0, frenzy: 0, vigor: 0,
    parts: [], got: 0, sincePart: 0,
    items: [], itemTimers: [], proj: [], fx: [], slimes: [], creature: null,
    wreck: null, wreckCell: -1, repair: 0, repairing: false, launchT: 0,
    hurtT: 0, toast: '', toastT: 0, distT: 0, blackCount: 0, splitDone: false, shake: 0,
  };
  // terrain
  for (let c = 0; c < NC; c++) {
    const n1 = vnoise(CX[c] * 2.2 + 7, CY[c] * 2.2 + 3, CZ[c] * 2.2 + 11, seed);
    const n2 = vnoise(CX[c] * 5 + 31, CY[c] * 5 + 17, CZ[c] * 5 + 5, seed + 9);
    let t = 0;                       // 0 teal grass, 1 purple moss, 2 sand, 3 deep teal
    if (n1 < 0.40) t = 1; else if (n1 > 0.66) t = 3;
    if (n2 > 0.72) t = 2;
    TER[c] = t;
    const base = [[34, 122, 110], [98, 68, 136], [156, 138, 96], [24, 96, 112]][t];
    const v = ((rnd() * 13) | 0) - 6;
    CR[c] = base[0] + v; CG[c] = base[1] + v; CB[c] = base[2] + v;
  }
  // special locations
  const chosen = [];
  const spawn = pickSpot(chosen, 0);
  let slimeCell = spawn;
  for (let t = 0; t < 3000; t++) {
    const c = (rnd() * NC) | 0, d = angCells(CX[c], CY[c], CZ[c], CX[spawn], CY[spawn], CZ[spawn]);
    if (d > 11 && d < 15) { slimeCell = c; break; }
  }
  chosen.push(slimeCell);
  const SEP = 9;
  const pool = pickSpot(chosen, SEP), p1 = pickSpot(chosen, SEP), ring = pickSpot(chosen, SEP), thick = pickSpot(chosen, SEP);
  const crt = pickSpot(chosen, SEP), power = pickSpot(chosen, SEP), wreck = pickSpot(chosen, SEP);
  G.wreckCell = wreck;
  for (let c = 0; c < NC; c++) for (const o of chosen) {
    const r = o === spawn ? 3.2 : (o === thick ? 3.6 : 2.6);
    if (angCells(CX[c], CY[c], CZ[c], CX[o], CY[o], CZ[o]) < r) { RES[c] = 1; break; }
  }
  // obstacles and decoration
  for (let c = 0; c < NC; c++) {
    OVAR[c] = (rnd() * 4) | 0;
    if (RES[c]) continue;
    const nt = vnoise(CX[c] * 3.3 + 50, CY[c] * 3.3 + 60, CZ[c] * 3.3 + 70, seed + 21);
    const nb = vnoise(CX[c] * 3.7 + 90, CY[c] * 3.7 + 20, CZ[c] * 3.7 + 40, seed + 33);
    const r = rnd();
    if ((nt > 0.70 && r < 0.55) || r < CFG.TREE_DENSITY * 0.3) OBJ[c] = TREE;
    else if ((nb > 0.70 && r < 0.6) || r > 1 - CFG.BUSH_DENSITY * 0.3) OBJ[c] = BUSH;
    else if (rnd() < 0.2) DECO[c] = 1 + ((rnd() * 4) | 0);
  }
  // scattered fence runs
  for (let n = 0; n < 7; n++) {
    let c = (rnd() * NC) | 0; const k = rnd() < 0.5 ? 1 : 3, len = 3 + ((rnd() * 3) | 0);
    for (let s = 0; s < len; s++) { if (!RES[c]) { OBJ[c] = FENCE; DECO[c] = 0; } c = NB[c * 4 + k]; }
  }
  // fence ring / thicket / toxic pool
  for (const o of around(ring, 1)) if (o.c !== ring) OBJ[o.c] = FENCE;
  for (const o of around(thick, 2)) if (o.c !== thick) { OBJ[o.c] = BUSH; DECO[o.c] = 0; }
  for (const o of around(pool, 1)) { BLACK[o.c] = 1; SPREADT[o.c] = spreadTime(); DECO[o.c] = 0; }
  // parts
  const mk = (kind, c) => ({ kind, x: CX[c], y: CY[c], z: CZ[c], got: false, carried: false });
  G.parts = [mk(0, p1), mk(1, ring), mk(2, pool), mk(3, thick), mk(4, crt)];
  G.parts[4].carried = true;
  G.creature = { x: CX[crt], y: CY[crt], z: CZ[crt], hx: 0, hy: 0, hz: 0, tangle: 0, carrying: true, turnT: 0, flee: false, phase: 0 };
  newHeading(G.creature);
  // items
  G.items.push({ type: 'power', x: CX[power], y: CY[power], z: CZ[power] });
  for (let n = 0; n < CFG.ITEMS_ON_FIELD; n++) spawnItem(spawn);
  // slime
  G.slimes.push({ x: CX[slimeCell], y: CY[slimeCell], z: CZ[slimeCell], slow: 0, size: 1, seed: 1.3, split: 0, corrode: -1, cell: slimeCell, dx: 0, dy: 0 });
  setBlack(slimeCell);
  // player
  G.px = CX[spawn]; G.py = CY[spawn]; G.pz = CZ[spawn]; G.pcell = spawn;
  const R = G.R; let ux = 0, uy = 1, uz = 0;
  if (Math.abs(G.py) > 0.9) { ux = 1; uy = 0; }
  let x0 = uy * G.pz - uz * G.py, y0 = uz * G.px - ux * G.pz, z0 = ux * G.py - uy * G.px;
  const l = Math.hypot(x0, y0, z0); x0 /= l; y0 /= l; z0 /= l;
  R[0] = x0; R[1] = y0; R[2] = z0;
  R[3] = G.py * z0 - G.pz * y0; R[4] = G.pz * x0 - G.px * z0; R[5] = G.px * y0 - G.py * x0;
  R[6] = G.px; R[7] = G.py; R[8] = G.pz;
  return G;
}
function spawnItem(avoid) {
  const types = ['speed', 'rate', 'life', 'heal', 'frenzy', 'vigor'];
  for (let t = 0; t < 500; t++) {
    const c = (rnd() * NC) | 0;
    if (OBJ[c] || BLACK[c] || IMM[c] || c === G.wreckCell) continue;
    if (angCells(CX[c], CY[c], CZ[c], G.px, G.py, G.pz) < 5) continue;
    if (avoid !== undefined && angCells(CX[c], CY[c], CZ[c], CX[avoid], CY[avoid], CZ[avoid]) < 5) continue;
    let type = types[(rnd() * types.length) | 0];
    if (type === 'speed' && G.up.speed >= CFG.MAX_STACK) type = 'heal';
    if (type === 'rate' && G.up.rate >= CFG.MAX_STACK) type = 'heal';
    if (type === 'life' && G.up.life >= CFG.MAX_STACK) type = 'vigor';
    G.items.push({ type, x: CX[c], y: CY[c], z: CZ[c] });
    return;
  }
}
function newHeading(e) {
  let ax = rnd() - 0.5, ay = rnd() - 0.5, az = rnd() - 0.5;
  const d = ax * e.x + ay * e.y + az * e.z; ax -= d * e.x; ay -= d * e.y; az -= d * e.z;
  const l = Math.hypot(ax, ay, az) || 1; e.hx = ax / l; e.hy = ay / l; e.hz = az / l;
}

// ------------------------------------------------------------ player
function blockedForPlayer(c) {
  const o = OBJ[c];
  if (o === FENCE) return true;
  if (o === TREE || o === BUSH) return WEBT[c] <= 0;
  return false;
}
function rotateView(dx, dy, th) { // roll the planet so the player advances th radians in screen direction (dx,dy)
  const R = G.R, ax = dy, ay = -dx, c = Math.cos(th), s = Math.sin(th), k = 1 - c;
  const m00 = c + k * ax * ax, m01 = k * ax * ay, m02 = s * ay, m10 = m01, m11 = c + k * ay * ay, m12 = -s * ax, m20 = -s * ay, m21 = s * ax, m22 = c;
  for (let j = 0; j < 3; j++) {
    const a = R[j], b = R[3 + j], d = R[6 + j];
    R[j] = m00 * a + m01 * b + m02 * d; R[3 + j] = m10 * a + m11 * b + m12 * d; R[6 + j] = m20 * a + m21 * b + m22 * d;
  }
  // re-orthonormalise
  let l = Math.hypot(R[6], R[7], R[8]); R[6] /= l; R[7] /= l; R[8] /= l;
  let d = R[0] * R[6] + R[1] * R[7] + R[2] * R[8]; R[0] -= d * R[6]; R[1] -= d * R[7]; R[2] -= d * R[8];
  l = Math.hypot(R[0], R[1], R[2]); R[0] /= l; R[1] /= l; R[2] /= l;
  R[3] = R[7] * R[2] - R[8] * R[1]; R[4] = R[8] * R[0] - R[6] * R[2]; R[5] = R[6] * R[1] - R[7] * R[0];
  G.px = R[6]; G.py = R[7]; G.pz = R[8]; G.pcell = cellOf(G.px, G.py, G.pz);
}
function tryMove(dx, dy, th) {
  const l = Math.hypot(dx, dy); if (l < 1e-6) return false;
  dx /= l; dy /= l; th *= l;
  const R = G.R, tx = dx * R[0] + dy * R[3], ty = dx * R[1] + dy * R[4], tz = dx * R[2] + dy * R[5];
  const la = th + 0.32 * CELL_ANG, c = Math.cos(la), s = Math.sin(la);
  const cell = cellOf(G.px * c + tx * s, G.py * c + ty * s, G.pz * c + tz * s);
  if (cell !== G.pcell && blockedForPlayer(cell)) return false;
  rotateView(dx, dy, th);
  return true;
}
function updatePlayer(dt) {
  let dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), dy = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  const moving = dx !== 0 || dy !== 0;
  if (moving) { const l = Math.hypot(dx, dy); dx /= l; dy /= l; G.fdx = dx; G.fdy = dy; G.face = Math.atan2(dy, dx); }
  const run = keys.shift && moving && !G.exhausted && G.stam > 0;
  if (G.vigor > 0) { G.stam = 1; G.exhausted = false; }
  else if (run) { G.stam -= dt / CFG.STAMINA_DRAIN; if (G.stam <= 0) { G.stam = 0; G.exhausted = true; } }
  else { G.stam = Math.min(1, G.stam + dt / CFG.STAMINA_REGEN); if (G.stam > 0.3) G.exhausted = false; }
  let sp = CFG.WALK * (1 + CFG.SPEED_UP * G.up.speed) * (run ? CFG.RUN_MULT : 1);
  const o = OBJ[G.pcell]; if (o === TREE || o === BUSH) sp *= CFG.WRAP_SLOW;
  G.moving = false; G.running = run;
  if (moving) {
    const th = sp * CELL_ANG * dt;
    if (tryMove(dx, dy, th) || (dx && dy && (tryMove(dx, 0, th * Math.abs(dx)) || tryMove(0, dy, th * Math.abs(dy))))) { G.moving = true; G.walkPhase += dt * sp * 5; }
  }
}

// ------------------------------------------------------------ silk
function fireInterval() { return G.frenzy > 0 ? CFG.FRENZY_INT : CFG.FIRE_INT * Math.pow(1 - CFG.RATE_UP, G.up.rate); }
function updateSilk(dt) {
  G.fireCd -= dt;
  if (G.overheat > 0) { G.overheat -= dt; if (G.overheat <= 0) { G.overheat = 0; G.silk = CFG.SILK_CAP; } return; }
  const want = keys.space || keys.g;
  if (want && G.silk > 0) {
    if (G.frenzy <= 0) G.silk -= dt;                 // the meter is seconds of spraying
    if (G.fireCd <= 0) {
      if (keys.g && !keys.space) placeWeb(G.pcell);
      else {
        const R = G.R;
        G.proj.push({ ox: G.px, oy: G.py, oz: G.pz, tx: G.fdx * R[0] + G.fdy * R[3], ty: G.fdx * R[1] + G.fdy * R[4], tz: G.fdx * R[2] + G.fdy * R[5], s: 0.3 * CELL_ANG, start: G.pcell, prev: G.pcell, x: G.px, y: G.py, z: G.pz });
      }
      G.fireCd = fireInterval();
    }
    if (G.silk <= 0) { G.silk = 0; G.overheat = CFG.SILK_COOLDOWN; }
  } else if (!want) G.silk = Math.min(CFG.SILK_CAP, G.silk + dt * CFG.SILK_REGEN);
}
function destroyObj(c) { OBJ[c] = 0; WEBT[c] = 0; fx('poof', CX[c], CY[c], CZ[c]); }
function updateProjectiles(dt) {
  for (let n = G.proj.length - 1; n >= 0; n--) {
    const p = G.proj[n];
    let remain = CFG.SILK_SPEED * CELL_ANG * dt, done = false;
    while (remain > 0 && !done) {
      const st = Math.min(remain, 0.2 * CELL_ANG); remain -= st; p.s += st;
      const c = Math.cos(p.s), s = Math.sin(p.s);
      p.x = p.ox * c + p.tx * s; p.y = p.oy * c + p.ty * s; p.z = p.oz * c + p.tz * s;
      for (const sl of G.slimes) if (angCells(p.x, p.y, p.z, sl.x, sl.y, sl.z) < 0.75 * sl.size) {
        if (!(sl.rage > 0)) sl.slow = CFG.SLIME_SLOW_T; fx(sl.rage > 0 ? 'puff' : 'burst', sl.x, sl.y, sl.z); done = true; break;
      }
      if (done) break;
      const cr = G.creature;
      if (cr && cr.carrying && angCells(p.x, p.y, p.z, cr.x, cr.y, cr.z) < 0.7) { cr.tangle = CFG.TANGLE_T; fx('burst', cr.x, cr.y, cr.z); done = true; break; }
      const cell = cellOf(p.x, p.y, p.z);
      if (cell !== p.start) {
        const o = OBJ[cell];
        if (o === FENCE) { if (G.up.power && ++FHP[cell] >= CFG.FENCE_HITS) { FHP[cell] = 0; destroyObj(cell); } else fx('puff', p.x, p.y, p.z); done = true; }
        else if (o === TREE || o === BUSH) {
          if (G.up.power) destroyObj(cell);
          else if (WEBT[cell] > 0) placeWeb(p.prev);
          else { WEBT[cell] = webLife(); WTOUCH[cell] = 0; fx('web', CX[cell], CY[cell], CZ[cell]); }
          done = true;
        }
        else if (WEBT[cell] > 0) { placeWeb(p.prev); done = true; }
        else if (BLACK[cell] || INF[cell] > 0) { placeWeb(cell); done = true; }
      }
      if (!done) { p.prev = cell; if (p.s >= CFG.RANGE * CELL_ANG) { placeWeb(cell); done = true; } }
    }
    if (done) G.proj.splice(n, 1);
  }
}

// ------------------------------------------------------------ slime
const HEAP = new Float64Array(NC * 8);
function computeDist() {
  DIST.fill(1e9);
  let n = 0;
  const WCOST = CFG.CORRODE_T * CFG.SLIME_SPEED * CFG.WALK;
  const pc = G.pcell; DIST[pc] = 0; HEAP[n++] = pc;
  while (n > 0) {
    const top = HEAP[0], last = HEAP[--n];
    if (n > 0) {
      HEAP[0] = last; let i = 0;
      for (; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < n && HEAP[l] < HEAP[m]) m = l; if (r < n && HEAP[r] < HEAP[m]) m = r; if (m === i) break; const t = HEAP[m]; HEAP[m] = HEAP[i]; HEAP[i] = t; i = m; }
    }
    const u = top % 4096, d = ((top - u) / 4096) / 64;
    if (d > DIST[u] + 1e-3) continue;
    const nd = d + 1 + (WEBT[u] > 0 ? WCOST : 0);
    for (let k = 0; k < 4; k++) {
      const v = NB[u * 4 + k];
      if (nd < DIST[v] - 1e-3) {
        DIST[v] = nd; let i = n++; HEAP[i] = Math.round(nd * 64) * 4096 + v;
        while (i > 0) { const p = (i - 1) >> 1; if (HEAP[p] <= HEAP[i]) break; const t = HEAP[p]; HEAP[p] = HEAP[i]; HEAP[i] = t; i = p; }
      }
    }
  }
}
function clearLine(s) {
  const d = Math.max(-1, Math.min(1, s.x * G.px + s.y * G.py + s.z * G.pz)), ang = Math.acos(d);
  if (ang > 30 * CELL_ANG) return false;
  let tx = G.px - d * s.x, ty = G.py - d * s.y, tz = G.pz - d * s.z; const l = Math.hypot(tx, ty, tz); if (l < 1e-7) return true;
  tx /= l; ty /= l; tz /= l;
  for (let a = 0.4 * CELL_ANG; a < ang; a += 0.4 * CELL_ANG) {
    const c = Math.cos(a), sn = Math.sin(a), cell = cellOf(s.x * c + tx * sn, s.y * c + ty * sn, s.z * c + tz * sn);
    if (cell !== s.cell && WEBT[cell] > 0) return false;
  }
  return true;
}
function updateSlime(s, dt) {
  if (s.split > 0) return;
  if (s.slow > 0) s.slow -= dt;
  // being held back builds up; past the limit the slime goes into a rage and nothing holds it
  if (s.rage > 0) { s.rage -= dt; s.slow = 0; }
  else if (s.slow > 0 || s.corrode >= 0) { s.held = (s.held || 0) + dt; if (s.held >= CFG.HOLD_MAX) { s.held = 0; s.rage = CFG.RAGE_T; s.slow = 0; } }
  else s.held = Math.max(0, (s.held || 0) - dt * 0.5);
  const sp = (s.slow > 0 ? CFG.SLIME_SLOW : CFG.SLIME_SPEED) * CFG.WALK * CELL_ANG * dt;
  const c = s.cell, pc = G.pcell;
  const tx = G.px, ty = G.py, tz = G.pz;
  if (angCells(s.x, s.y, s.z, tx, ty, tz) < 0.5 * s.size) { s.corrode = -1; return; }   // stop overlapping once it touches the hero
  stepToward(s.x, s.y, s.z, tx, ty, tz, sp, false);
  const c2 = cellOf(TMP[0], TMP[1], TMP[2]);
  if (c2 !== c && WEBT[c2] > 0 && s.rage > 0) { WEBT[c2] = 0; WTOUCH[c2] = 0; fx('puff', CX[c2], CY[c2], CZ[c2]); }
  if (c2 !== c && WEBT[c2] > 0) {
    if (!WTOUCH[c2]) { WTOUCH[c2] = 1; if (WEBT[c2] > CFG.CORRODE_T) WEBT[c2] = CFG.CORRODE_T; }
    s.corrode = c2; return;
  }
  s.corrode = -1;
  s.x = TMP[0]; s.y = TMP[1]; s.z = TMP[2];
  if (c2 !== c) { s.cell = c2; setBlack(c2); }
}
function startSplit() {
  const s = G.slimes[0]; if (!s || G.splitDone) return;
  G.splitDone = true; s.split = CFG.SPLIT_T; toast('The slime is splitting…');
}
function updateSplit(dt) {
  const s = G.slimes[0];
  if (!s || s.split <= 0) return;
  s.split -= dt;
  if (s.split <= 0) {
    s.split = 0; s.size = 0.85;
    const o = NB[s.cell * 4 + ((rnd() * 4) | 0)];
    G.slimes.push({ x: CX[o], y: CY[o], z: CZ[o], slow: 0, size: 0.85, seed: 4.1, split: 0, corrode: -1, cell: o, dx: 0, dy: 0 });
    setBlack(o);
  }
}

// ------------------------------------------------------------ pollution and web timers
function updateCells(dt) {
  let bc = 0;
  for (let c = 0; c < NC; c++) {
    if (WEBT[c] > 0) { WEBT[c] -= dt; if (WEBT[c] <= 0) { WEBT[c] = 0; WTOUCH[c] = 0; } }
    if (BLACK[c]) {
      bc++;
      if ((SPREADT[c] -= dt) <= 0) {
        SPREADT[c] = spreadTime();
        let pick = -1, cnt = 0;
        for (let k = 0; k < 4; k++) { const v = NB[c * 4 + k]; if (!BLACK[v] && INF[v] === 0 && !IMM[v]) { cnt++; if (rnd() * cnt < 1) pick = v; } }
        if (pick >= 0) { INF[pick] = 1e-4; INFK[pick] = sideOf(pick, c); }
      }
    } else if (INF[c] > 0) { INF[c] += dt / CFG.INFECT_T; if (INF[c] >= 1) setBlack(c); }
  }
  G.blackCount = bc;
}

// ------------------------------------------------------------ the creature carrying a part
function updateCreature(dt) {
  const e = G.creature; if (!e) return;
  e.phase += dt * 10;
  if (e.tangle > 0) { e.tangle -= dt; return; }
  const d = angCells(e.x, e.y, e.z, G.px, G.py, G.pz);
  e.flee = e.carrying && d < 5.5;
  if (e.flee) {
    stepToward(e.x, e.y, e.z, G.px, G.py, G.pz, 3.0 * CELL_ANG * dt, true);
    e.x = TMP[0]; e.y = TMP[1]; e.z = TMP[2]; newHeading(e);
  } else {
    e.turnT -= dt; if (e.turnT <= 0) { e.turnT = 1 + rnd() * 2.5; newHeading(e); }
    const a = 1.3 * CELL_ANG * dt, c = Math.cos(a), s = Math.sin(a);
    const x = e.x * c + e.hx * s, y = e.y * c + e.hy * s, z = e.z * c + e.hz * s;
    e.hx = e.hx * c - e.x * s; e.hy = e.hy * c - e.y * s; e.hz = e.hz * c - e.z * s;
    e.x = x; e.y = y; e.z = z;
  }
}

// ------------------------------------------------------------ pickups
function updatePickups(dt) {
  for (let n = G.items.length - 1; n >= 0; n--) {
    const it = G.items[n];
    if (angCells(it.x, it.y, it.z, G.px, G.py, G.pz) < 0.65) {
      G.items.splice(n, 1); fx('pickup', it.x, it.y, it.z);
      const u = G.up;
      if (it.type === 'speed') u.speed = Math.min(CFG.MAX_STACK, u.speed + 1);
      else if (it.type === 'rate') u.rate = Math.min(CFG.MAX_STACK, u.rate + 1);
      else if (it.type === 'life') u.life = Math.min(CFG.MAX_STACK, u.life + 1);
      else if (it.type === 'heal') G.hp = Math.min(CFG.HP, G.hp + CFG.HEAL);
      else if (it.type === 'purify') G.purify = CFG.PURIFY_T;
      else if (it.type === 'power') u.power = 1;
      else if (it.type === 'frenzy') { G.frenzy = CFG.FRENZY_T; G.overheat = 0; G.silk = CFG.SILK_CAP; }
      else if (it.type === 'vigor') G.vigor = CFG.VIGOR_T;
      toast('Picked up: ' + ITEM_NAMES[it.type]);
      if (it.type !== 'power') G.itemTimers.push(CFG.ITEM_RESPAWN);
    }
  }
  for (let n = G.itemTimers.length - 1; n >= 0; n--) if ((G.itemTimers[n] -= dt) <= 0) { G.itemTimers.splice(n, 1); spawnItem(); }
  if (G.purify > 0) G.purify = Math.max(0, G.purify - dt);
  if (G.frenzy > 0) G.frenzy = Math.max(0, G.frenzy - dt);
  if (G.vigor > 0) G.vigor = Math.max(0, G.vigor - dt);
  const cr = G.creature;
  for (const p of G.parts) {
    if (p.got) continue;
    if (p.carried) { p.x = cr.x; p.y = cr.y; p.z = cr.z; if (cr.tangle <= 0) continue; }
    if (angCells(p.x, p.y, p.z, G.px, G.py, G.pz) < 0.75) {
      p.got = true; G.got++; G.sincePart = 0; fx('pickup', p.x, p.y, p.z);
      if (p.carried) { cr.carrying = false; cr.tangle = 0; }
      toast('Part found: ' + PART_NAMES[p.kind] + ' (' + G.got + '/5)');
      if (G.got >= CFG.SPLIT_AT_PARTS) startSplit();
      if (G.got >= 5) spawnWreck();
    }
  }
  G.sincePart += dt;
}

// ------------------------------------------------------------ ending
function spawnWreck() {
  const c = G.wreckCell;
  G.wreck = { x: CX[c], y: CY[c], z: CZ[c] };
  for (const o of around(c, 1)) { cleanseCell(o.c); OBJ[o.c] = 0; DECO[o.c] = 0; WEBT[o.c] = 0; IMM[o.c] = 1; }
  toast('All parts found! Reach the wrecked ship and hold it until repairs finish');
}
function updateWreck(dt) {
  if (!G.wreck) return;
  const w = G.wreck;
  G.repairing = angCells(w.x, w.y, w.z, G.px, G.py, G.pz) < CFG.REPAIR_RADIUS;
  if (G.repairing) {
    G.repair += dt;
    if (G.repair >= CFG.REPAIR_T) { G.repair = CFG.REPAIR_T; G.state = 'launch'; G.launchT = 0; fx('boom', w.x, w.y, w.z); }
  }
}
function updateDamage(dt) {
  let hurt = BLACK[G.pcell] && WEBT[G.pcell] <= 0;
  for (const s of G.slimes) if (angCells(s.x, s.y, s.z, G.px, G.py, G.pz) < 0.68 * s.size) hurt = true;
  if (G.hurtT > 0) G.hurtT -= dt;
  if (hurt) { G.hp -= CFG.DMG * dt; G.hurtT = 0.15; if (G.hp <= 0) { G.hp = 0; G.state = 'dead'; } }
}
function updateFx(dt) { for (let n = G.fx.length - 1; n >= 0; n--) { const f = G.fx[n]; f.t += dt; if (f.t > (f.type === 'boom' ? 1.2 : 0.5)) G.fx.splice(n, 1); } if (G.toastT > 0) G.toastT -= dt; }

function update(dt) {
  if (!G) return;
  if (G.state === 'title') { rotateView(1, 0.25, 0.12 * dt); return; }
  if (G.state === 'dead' || G.state === 'win') return;
  if (G.state === 'launch') {
    G.launchT += dt; updateCells(dt); updateFx(dt);
    if (G.launchT > 8) G.state = 'win';
    return;
  }
  G.time += dt;
  updatePlayer(dt); updateSilk(dt); updateProjectiles(dt);
  updateSplit(dt);
  for (const s of G.slimes) updateSlime(s, dt);
  if (G.slimes.length > 1) {
    const a = G.slimes[0], b = G.slimes[1];
    if (angCells(a.x, a.y, a.z, b.x, b.y, b.z) < 1.1) { stepToward(b.x, b.y, b.z, a.x, a.y, a.z, 0.6 * CELL_ANG * dt, true); const c2 = cellOf(TMP[0], TMP[1], TMP[2]); if (!(WEBT[c2] > 0)) { b.x = TMP[0]; b.y = TMP[1]; b.z = TMP[2]; if (c2 !== b.cell) { b.cell = c2; setBlack(c2); } } }
  }
  updateCells(dt); updateCreature(dt); updatePickups(dt); updateWreck(dt); updateDamage(dt); updateFx(dt);
}
function startGame() { if (G) { G.state = 'play'; G.time = 0; } }

if (typeof module !== 'undefined') module.exports = { CFG, N, NC, NB, CX, CY, CZ, BLACK, OBJ, WEBT, IMM, keys, newGame, update, startGame, cellOf, angCells, getG: () => G, CELL_ANG, TREE, BUSH, FENCE };
