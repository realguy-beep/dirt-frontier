'use strict';
// ---------- Landmarks: one or two big, readable "weenies" per map that the trail is routed past ----------
// planSites() runs before the trail is planned and picks the ground; the trail then gets a waypoint
// beside each landmark (or straight through it, for the rock arches). shapeSites() levels a pad
// after the road is carved, and buildLandmarks() puts the models up before trees are scattered.

const LANDMARK_SETS = {
  pine: ['tower', 'jetty'], dunes: ['arch', 'oasis'], frost: ['hut', 'mast'], canyon: ['arch', 'windpump'],
  moon: ['observatory', 'arch'], autumn: ['windmill', 'stones'], ash: ['watchtower', 'vents'], crags: ['gorge', 'pillars', 'tower', 'stones'],
};
const LM_LIM = 330 * WS;

function lmSlope(T, x, z) {
  const e = 4;
  return Math.hypot(T.groundHeight(x + e, z) - T.groundHeight(x - e, z), T.groundHeight(x, z + e) - T.groundHeight(x, z - e)) / (2 * e);
}
function lmDry(T, x, z, m = 1) { return T.waterLevel === null || T.groundHeight(x, z) > T.waterLevel + m; }

// best of n random candidates in a ring around the trail centre (picks among the top few for variety)
function lmFind(T, rnd, taken, score, rMin = 120 * WS, rMax = 310 * WS, n = 260) {
  const c = T.trailCenter, cand = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = rMin + rnd() * (rMax - rMin);
    const x = clamp(c.x + Math.cos(a) * d, -LM_LIM, LM_LIM), z = clamp(c.z + Math.sin(a) * d, -LM_LIM, LM_LIM);
    if (taken.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < (170 * WS) ** 2)) continue;
    const sc = score(x, z, T.groundHeight(x, z), lmSlope(T, x, z));
    if (sc !== null && sc !== undefined) cand.push({ x, z, sc });
  }
  if (!cand.length) return null;
  cand.sort((a, b) => b.sc - a.sc);
  return cand[Math.floor(rnd() * Math.min(4, cand.length))];
}

// a trail waypoint `dist` metres from the site, towards the loop centre if that ground is usable
function lmVia(T, s, dist) {
  const c = T.trailCenter, base = Math.atan2(c.z - s.z, c.x - s.x);
  for (const off of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, Math.PI]) {
    const x = s.x + Math.cos(base + off) * dist, z = s.z + Math.sin(base + off) * dist;
    if (Math.abs(x) < 345 * WS && Math.abs(z) < 345 * WS && lmDry(T, x, z) && lmSlope(T, x, z) < 0.3) return { x, z };
  }
  return { x: s.x + Math.cos(base) * dist, z: s.z + Math.sin(base) * dist };
}

const SITE_RULES = {
  high: (T) => (x, z, h, sl) => sl < 0.32 && lmDry(T, x, z, 3) ? h - 30 * sl : null,
  flat: (T, rnd) => (x, z, h, sl) => sl < 0.2 && lmDry(T, x, z, 2) ? -sl * 60 + rnd() * 2 : null,
};

const SITE_KINDS = {
  tower: { rule: 'high', r: 5, pad: true, via: 30 },
  mast: { rule: 'high', r: 3, pad: true, via: 38 },
  observatory: { rule: 'high', r: 5.5, pad: true, via: 30 },
  windmill: { rule: 'high', r: 4.5, pad: true, via: 28 },
  watchtower: { rule: 'high', r: 4.5, pad: true, via: 28 },
  hut: { rule: 'flat', r: 5, pad: true, via: 26 },
  windpump: { rule: 'flat', r: 6.5, pad: true, via: 26 },
  stones: { rule: 'flat', r: 10, pad: true, via: 24 },
  oasis: { rule: 'flat', r: 13, pad: true, via: 30, pond: 8 },
  arch: { rule: 'flat', r: 13, onTrail: true },
  pillars: { rule: 'flat', r: 46, onTrail: true },   // stone forest the trail slaloms through
  gorge: { rule: 'high', r: 70, onTrail: true },     // the trail cuts a narrow slot through a rock hill
  jetty: { r: 4, via: 28 },
  vents: { r: 4 },
};

function planSites(T, rnd) {
  const style = cozyStyle(T.map), wl = T.waterLevel, sites = [];
  for (const kind of LANDMARK_SETS[style] || []) {
    const K = SITE_KINDS[kind];
    if (kind === 'jetty') {
      if (wl === null || T.map.water.lava) continue;
      const f = lmFind(T, rnd, sites, (x, z, h, sl) => h > wl + 0.3 && h < wl + 1.4 && sl < 0.3 ? rnd() : null, 60 * WS, 340 * WS, 900);
      if (!f) continue;
      const e = 5, gx = T.groundHeight(f.x - e, f.z) - T.groundHeight(f.x + e, f.z), gz = T.groundHeight(f.x, f.z - e) - T.groundHeight(f.x, f.z + e);
      const yaw = Math.atan2(gx, gz);   // facing downhill, out over the water
      const via = { x: f.x - Math.sin(yaw) * K.via, z: f.z - Math.cos(yaw) * K.via };
      sites.push({ kind, x: f.x, z: f.z, r: K.r, yaw, via });
      continue;
    }
    if (kind === 'vents') {
      if (wl === null) continue;
      for (let v = 0; v < 3; v++) {
        const f = lmFind(T, rnd, [], (x, z, h, sl) => h > wl + 0.6 && h < wl + 3.5 && sl < 0.4 ? rnd() : null, 40 * WS, 360 * WS, 500);
        if (f) sites.push({ kind, x: f.x, z: f.z, r: K.r });
      }
      continue;
    }
    const f = lmFind(T, rnd, sites, SITE_RULES[K.rule](T, rnd));
    if (!f) continue;
    const s = { kind, x: f.x, z: f.z, r: K.r, pad: !!K.pad, pond: K.pond || 0 };
    if (K.onTrail) { s.onTrail = true; s.via = { x: f.x, z: f.z }; }
    else s.via = lmVia(T, s, K.via);
    s.yaw = Math.atan2(s.via.x - s.x, s.via.z - s.z) || rnd() * 6.28;
    sites.push(s);
  }
  return sites;
}

// level a pad for each building (softly, and never over the trail), dig the oasis pond
function shapeSites(T) {
  const H = T.heights, vn = T.vn, cell = T.cell, half = T.half;
  for (const s of T.sites) {
    if (s.kind === 'gorge') { carveGorge(T, s); continue; }
    s.y = T.groundHeight(s.x, s.z);
    if (!s.pad) continue;
    let sum = 0;
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; sum += T.groundHeight(s.x + Math.cos(a) * s.r * 0.6, s.z + Math.sin(a) * s.r * 0.6); }
    const y = s.y = (sum / 8 + s.y) / 2, R = s.r + 8;
    const i0 = Math.max(0, Math.floor((s.x - R + half) / cell)), i1 = Math.min(T.seg, Math.ceil((s.x + R + half) / cell));
    const j0 = Math.max(0, Math.floor((s.z - R + half) / cell)), j1 = Math.min(T.seg, Math.ceil((s.z + R + half) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * vn + i, d = Math.hypot(-half + i * cell - s.x, -half + j * cell - s.z);
      let w = 1 - smoothstep(s.r + 1, R, d);
      w *= smoothstep(6, 14, T.roadDist[k]);
      if (w > 0) H[k] = lerp(H[k], y, w);
      if (s.pond && d < s.pond) H[k] = Math.min(H[k], y - 0.75 * (1 - (d / s.pond) ** 2) - 0.05);
    }
  }
}

// nearest trail point to a site, moved off checkpoint gates; null if that is on a bridge
function lmTrailPoint(T, s, gateGap) {
  const R = T.route, N = R.length;
  let bi = 0, bd = 1e18;
  for (let i = 0; i < N; i++) { const d = (R[i].x - s.x) ** 2 + (R[i].z - s.z) ** 2; if (d < bd) { bd = d; bi = i; } }
  for (let t = 0; t < 60 && T.checkpoints.some(c => (c.x - R[bi].x) ** 2 + (c.z - R[bi].z) ** 2 < gateGap * gateGap); t++) bi = (bi + 3) % N;
  return T.bridgeFlag[bi] ? null : bi;
}

// a craggy rock hill raised around a stretch of trail, which runs through it in a slot ~20 m wide:
// the one chokepoint every lap has to thread
function carveGorge(T, s) {
  const bi = lmTrailPoint(T, s, 40);
  if (bi === null) return;
  const p = T.route[bi], H = T.heights, vn = T.vn, cell = T.cell, half = T.half, n = T.noise, RG = s.r;
  s.x = p.x; s.z = p.z; s.y = p.h;
  const i0 = Math.max(0, Math.floor((p.x - RG + half) / cell)), i1 = Math.min(T.seg, Math.ceil((p.x + RG + half) / cell));
  const j0 = Math.max(0, Math.floor((p.z - RG + half) / cell)), j1 = Math.min(T.seg, Math.ceil((p.z + RG + half) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * vn + i, x = -half + i * cell, z = -half + j * cell, dc = Math.hypot(x - p.x, z - p.z);
    if (dc > RG) continue;
    const rd = T.roadDist[k], wall = rd < 17 ? smoothstep(9.5, 15, rd) : 1;   // sheer sides from ~10 m off the trail
    const top = 15 + n.ridged(x * 0.03, z * 0.03, 2) * 9;                      // jagged crest
    H[k] = Math.max(H[k], p.h + top * wall * (1 - smoothstep(RG * 0.6, RG, dc)) - 1);
  }
  s.built = true;
}

// ---------- model helpers (vertex-coloured parts merged into one mesh) ----------
const _lmUp = new THREE.Vector3(0, 1, 0), _lmQ = new THREE.Quaternion(), _lmM = new THREE.Matrix4(), _lmD = new THREE.Vector3(), _lmS = new THREE.Vector3(1, 1, 1), _lmP = new THREE.Vector3();
// a round beam between two local points
function lmBeam(list, ax, ay, az, bx, by, bz, r, hex, seg = 6) {
  _lmD.set(bx - ax, by - ay, bz - az);
  const L = _lmD.length();
  const g = cozyPart(list, new THREE.CylinderGeometry(r, r, L, seg), hex, 0, 0, 0);
  _lmQ.setFromUnitVectors(_lmUp, _lmD.multiplyScalar(1 / L));
  g.applyMatrix4(_lmM.compose(_lmP.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _lmQ, _lmS));
  return g;
}
function lmMix(a, b, t) { return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex(); }

// local +z faces the trail; every builder fills L (solid) and Gl (glowing windows) in local space
const LM_BUILD = {
  tower(ctx, s) {
    const { L, Gl } = ctx, H = 15, wood = 0x7a5232, dark = 0x4a3220;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of legs) lmBeam(L, a * 3.2, -0.5, b * 3.2, a * 1.9, H, b * 1.9, 0.18, wood);
    const at = (a, y) => a * (3.2 - 1.3 * y / H);
    for (let lv = 0; lv < 3; lv++) {
      const y0 = lv * 5, y1 = y0 + 5;
      for (let e = 0; e < 4; e++) {
        const [a0, b0] = legs[e], [a1, b1] = legs[(e + 1) % 4];
        lmBeam(L, at(a0, y0), y0, at(b0, y0), at(a1, y1), y1, at(b1, y1), 0.07, dark);
        lmBeam(L, at(a1, y0), y0, at(b1, y0), at(a0, y1), y1, at(b0, y1), 0.07, dark);
        lmBeam(L, at(a0, y1), y1, at(b0, y1), at(a1, y1), y1, at(b1, y1), 0.08, wood);
      }
    }
    // zig-zag stairs up the front
    for (let k = 0; k < 6; k++) {
      const y0 = k * 2.5, sd = k % 2 ? -1 : 1;
      cozyPart(L, new THREE.BoxGeometry(2.6, 0.12, 0.8), wood, 0, y0 + 1.25, at(1, y0 + 1.25) + 0.6, 0, -0.75 * sd);
    }
    cozyPart(L, new THREE.BoxGeometry(5.8, 0.3, 5.8), wood, 0, H + 0.15, 0);
    for (const [a, b] of legs) cozyPart(L, new THREE.CylinderGeometry(0.07, 0.07, 1.1, 5), dark, a * 2.8, H + 0.85, b * 2.8);
    for (let e = 0; e < 4; e++) cozyPart(L, new THREE.BoxGeometry(5.6, 0.1, 0.1), wood, 0, H + 1.3, 2.8, e * Math.PI / 2);
    cozyPart(L, new THREE.BoxGeometry(4.2, 2.6, 4.2), 0xb8865a, 0, H + 1.6, 0);
    for (let e = 0; e < 4; e++) {
      const g = cozyPart(Gl, new THREE.BoxGeometry(3.2, 1, 0.06), 0xffffff, 0, H + 2.0, 2.12, 0);
      g.rotateY(e * Math.PI / 2);
    }
    cozyPart(L, new THREE.ConeGeometry(3.7, 2.2, 4), 0x8a3424, 0, H + 4.0, 0, Math.PI / 4);
    lmBeam(L, 0, H + 5, 0, 0, H + 7.6, 0, 0.05, 0x3a3a3a);
    cozyPart(L, new THREE.BoxGeometry(0.04, 0.7, 1.1), 0xe8402a, 0, H + 7.2, -0.58);
    for (const [a, b] of legs) ctx.obstacle(a * 3.2, b * 3.2, 0.45, 4);
  },

  jetty(ctx, s, T) {
    const { L, Gl } = ctx, wl = T.waterLevel, wood = 0x8a6440, dark = 0x5a3e26;
    ctx.yOverride = wl + 0.55;
    // walk out to where the water gets deep enough, so most of the jetty stands in the lake
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    let d = 0;
    while (d < 40 && T.groundHeight(s.x + fx * d, s.z + fz * d) > wl - 0.4) d += 1;
    s.x += fx * (d - 4); s.z += fz * (d - 4);
    for (let z = -2; z < 17; z += 0.55) cozyPart(L, new THREE.BoxGeometry(3, 0.12, 0.48), lmMix(wood, 0xb08a5a, ctx.rnd() * 0.6), 0, 0, z);
    for (let z = -1.5; z <= 16.5; z += 3) for (const x of [-1.6, 1.6]) lmBeam(L, x, -3, z, x, 0.9, z, 0.13, dark);
    for (const x of [-1.6, 1.6]) cozyPart(L, new THREE.BoxGeometry(0.1, 0.1, 18), dark, x, 0.85, 7.5);
    // lantern post at the end
    lmBeam(L, 1.6, 0.9, 16.5, 1.6, 2.6, 16.5, 0.06, dark);
    cozyPart(Gl, new THREE.BoxGeometry(0.28, 0.36, 0.28), 0xffffff, 1.6, 2.75, 16.5);
    // rowboat tied alongside
    const hull = cozyPart(L, new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xd8e2e6, 0, 0, 0);
    hull.scale(0.85, 0.55, 2.2).translate(3.2, 0.1, 10);
    cozyPart(L, new THREE.TorusGeometry(1, 0.06, 5, 20).rotateX(Math.PI / 2).scale(0.85, 1, 2.2), 0xc8402a, 3.2, 0.1, 10);
    cozyPart(L, new THREE.BoxGeometry(1.4, 0.08, 0.4), wood, 3.2, -0.05, 10);
    lmBeam(L, 3.0, 0, 10.5, 4.2, 0.4, 12.4, 0.04, wood);   // an oar
  },

  // a stone forest: tall stacked-slab pillars crowding both sides of the trail, blocking the view ahead
  pillars(ctx, s, T) {
    const bi = lmTrailPoint(T, s, 30);
    if (bi === null) return false;
    const R = T.route, N = R.length, p = R[bi];
    s.x = p.x; s.z = p.z; s.y = T.groundHeight(p.x, p.z); s.yaw = 0;
    const near = [];
    for (let k = -40; k <= 40; k++) near.push(R[(bi + k + N) % N]);
    const { L, rnd } = ctx, cols = [0x948e82, 0xaaa396, 0x7a756c, 0xbab3a6], taken = [];
    for (let t = 0, made = 0; t < 400 && made < 48; t++) {
      const a = rnd() * 6.283, d = 6 + Math.sqrt(rnd()) * (s.r - 6), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (near.some(q => (q.x - s.x - x) ** 2 + (q.z - s.z - z) ** 2 < 6 * 6)) continue;   // keep the trail open
      if (taken.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 4.5 * 4.5)) continue;
      taken.push([x, z]);
      const g = ctx.groundAt(x, z), hgt = 5 + rnd() * 10, w = 1.6 + rnd() * 1.8, layers = 2 + Math.floor(rnd() * 3);
      for (let l = 0, y = g - 1; l < layers; l++) {
        const lh = (hgt + 1) / layers, sw = w * (1 - l * 0.12) * (0.85 + rnd() * 0.3);
        // faceted, slightly tapering drums, each a touch off-centre like weathered stacked stone
        const drum = new THREE.CylinderGeometry(sw * 0.42, sw * 0.5, lh, 5 + Math.floor(rnd() * 3)).scale(1, 1, 0.75 + rnd() * 0.4);
        cozyPart(L, drum, cols[Math.floor(rnd() * 4)], x + (rnd() - 0.5) * 0.5, y + lh / 2, z + (rnd() - 0.5) * 0.5, rnd() * 3, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08);
        y += lh;
      }
      ctx.obstacle(x, z, w * 0.55, g + hgt);
      made++;
    }
  },

  arch(ctx, s, T) {
    // stands over the trail: find the nearest trail point (away from the gates) and span it
    const R = T.route, N = R.length;
    let bi = 0, bd = 1e18;
    for (let i = 0; i < N; i++) { const d = (R[i].x - s.x) ** 2 + (R[i].z - s.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    for (let t = 0; t < 40 && T.checkpoints.some(c => (c.x - R[bi].x) ** 2 + (c.z - R[bi].z) ** 2 < 32 * 32); t++) bi = (bi + 3) % N;
    if (T.bridgeFlag[bi]) return false;
    const p = R[bi], q = R[(bi + 4) % N], o = R[(bi - 4 + N) % N];
    s.x = p.x; s.z = p.z; s.y = p.h; s.yaw = Math.atan2(q.x - o.x, q.z - o.z);
    const style = cozyStyle(T.map);
    const [ca, cb] = style === 'canyon' ? [0xa84a2a, 0xd88a5a] : style === 'moon' ? [0x7a6656, 0xa08a70] : [0xc08a52, 0xe0b882];
    const { L, rnd } = ctx, RA = 9.5, LEG = 3;
    const n = 16;
    for (let k = 0; k < n; k++) {
      const a = (k + 0.5) / n * Math.PI, t = 2.4 + rnd() * 1.1, d = 3.4 + rnd() * 1.4;
      const w = 2 * RA * Math.sin(Math.PI / n / 2) * 2.3;
      cozyPart(L, new THREE.BoxGeometry(w, t, d), lmMix(ca, cb, rnd()), Math.cos(a) * RA, LEG + Math.sin(a) * RA, (rnd() - 0.5) * 0.6, 0, 0, a + Math.PI / 2);
    }
    for (const sd of [-1, 1]) {
      const lx = p.x + Math.cos(s.yaw) * sd * RA, lz = p.z - Math.sin(s.yaw) * sd * RA;
      const bot = Math.min(0, T.groundHeight(lx, lz) - p.h) - 1.5;
      for (let k = 0; k < 3; k++) {
        const y0 = bot + k / 3 * (LEG + 1 - bot), y1 = bot + (k + 1) / 3 * (LEG + 1 - bot);
        cozyPart(L, new THREE.BoxGeometry(3.4 + rnd() * 0.8, y1 - y0 + 0.4, 4 + rnd()), lmMix(ca, cb, rnd()), sd * RA, (y0 + y1) / 2, 0);
      }
      for (let b = 0; b < 4; b++) cozyPart(L, new THREE.IcosahedronGeometry(0.5 + rnd() * 0.9, 0), lmMix(ca, cb, rnd()), sd * (RA + 1.5 + rnd() * 2), bot + 1.6, (rnd() - 0.5) * 8);
      ctx.obstacle(sd * RA, 0, 2.3, LEG + RA + 2);
    }
  },

  oasis(ctx, s, T) {
    const { L, Gl, rnd } = ctx, P = s.pond;
    const pond = new THREE.Mesh(new THREE.CircleGeometry(P + 0.4, 32).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3aa8b0, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 }));
    pond.position.set(s.x, s.y - 0.18, s.z); pond.receiveShadow = true;
    T.add(pond);
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283 + rnd() * 0.3; cozyPart(L, new THREE.IcosahedronGeometry(0.35 + rnd() * 0.4, 0).scale(1, 0.6, 1), 0xb09070, Math.cos(a) * (P + 0.6), -0.05, Math.sin(a) * (P + 0.6)); }
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * 6.283 + rnd() * 0.6, d = P + 2 + rnd() * 3, x = Math.cos(a) * d, z = Math.sin(a) * d;
      const lean = 0.18 + rnd() * 0.2, la = rnd() * 6.283, hgt = 5.5 + rnd() * 2.5;
      let px = x, py = 0, pz = z;
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, nx = x + Math.cos(la) * lean * hgt * t * t, nz = z + Math.sin(la) * lean * hgt * t * t, ny = hgt * t;
        lmBeam(L, px, py, pz, nx, ny, nz, 0.26 - t * 0.09, i % 2 ? 0x8a6a44 : 0x7a5a3a);
        px = nx; py = ny; pz = nz;
      }
      for (let f = 0; f < 8; f++) {
        const ry = f / 8 * 6.283 + rnd() * 0.3, droop = 0.35 + rnd() * 0.35;
        const dx = Math.sin(ry) * Math.cos(droop) * 1.5, dz = Math.cos(ry) * Math.cos(droop) * 1.5;
        cozyPart(L, new THREE.BoxGeometry(0.55, 0.05, 3.2), lmMix(0x3e7a32, 0x6aa040, rnd()), px + dx, py - Math.sin(droop) * 1.5, pz + dz, ry, droop);
      }
      for (let c = 0; c < 3; c++) cozyPart(L, new THREE.SphereGeometry(0.16, 8, 6), 0x5a3a1e, px + Math.cos(c * 2) * 0.25, py - 0.25, pz + Math.sin(c * 2) * 0.25);
      ctx.obstacle(x, z, 0.4, hgt);
    }
    // a striped shade awning with a lantern
    const ax = -(P + 4), az = 3;
    for (const [dx, dz, h] of [[-1.4, -1.2, 2.4], [1.4, -1.2, 2.4], [-1.4, 1.2, 1.8], [1.4, 1.2, 1.8]]) lmBeam(L, ax + dx, 0, az + dz, ax + dx, h, az + dz, 0.06, 0x6a4a2a);
    for (let k = 0; k < 5; k++) cozyPart(L, new THREE.BoxGeometry(0.6, 0.05, 2.7), k % 2 ? 0xf2e6cc : 0xd8602a, ax - 1.2 + k * 0.6, 2.1, az, 0, 0.22);
    cozyPart(L, new THREE.BoxGeometry(2.4, 0.05, 1.6), 0x8a3a2a, ax, 0.03, az);
    cozyPart(Gl, new THREE.BoxGeometry(0.22, 0.3, 0.22), 0xffffff, ax + 1.4, 1.75, az - 1.2);
  },

  hut(ctx, s) {
    const { L, Gl } = ctx, logs = 0x7a5236;
    cozyPart(L, new THREE.BoxGeometry(6.4, 0.6, 5.4), 0x8a8680, 0, 0.1, 0);
    cozyPart(L, new THREE.BoxGeometry(6, 3, 5), logs, 0, 1.9, 0);
    for (let y = 0.7; y < 3.3; y += 0.42) for (const sd of [-1, 1]) {
      cozyPart(L, new THREE.CylinderGeometry(0.2, 0.2, 6.3, 6), 0x5e3e26, 0, y, sd * 2.5, 0, 0, Math.PI / 2);
      cozyPart(L, new THREE.CylinderGeometry(0.2, 0.2, 5.3, 6), 0x5e3e26, sd * 3, y, 0, 0, Math.PI / 2);
    }
    cozyPart(L, prism(7, 3.3, 2.8), 0x5a3a2a, 0, 3.4, 0, Math.PI / 2);
    cozyPart(L, prism(7.2, 3.45, 2.95), 0xf4f7fb, 0, 3.55, 0, Math.PI / 2);
    cozyPart(L, new THREE.BoxGeometry(0.9, 2.6, 0.9), 0x8a8680, 1.7, 5.2, -1);
    ctx.smoke(1.7, 6.6, -1);
    cozyPart(L, new THREE.BoxGeometry(1.1, 2, 0.08), 0x3a2414, 0, 1.4, 2.52);
    for (const x of [-1.9, 1.9]) cozyPart(Gl, new THREE.BoxGeometry(1, 0.8, 0.06), 0xffffff, x, 2.1, 2.54);
    for (const z of [-1.2, 1.2]) cozyPart(Gl, new THREE.BoxGeometry(0.06, 0.8, 1), 0xffffff, 3.04, 2.1, z);
    for (let k = 0; k < 9; k++) cozyPart(L, new THREE.CylinderGeometry(0.16, 0.16, 1.2, 7), 0x9a7048, -3.6, 0.35 + Math.floor(k / 3) * 0.3, -1 + (k % 3) * 0.33, 0, 0, Math.PI / 2);
    for (const x of [1.0, 1.25]) cozyPart(L, new THREE.BoxGeometry(0.1, 1.9, 0.04), 0xd83a2a, x, 1.2, 2.75, 0, 0.18);
    ctx.obstacle(0, 0, 4.1, 6);
  },

  mast(ctx, s) {
    const { L, Gl } = ctx, H = 30, legs = [0, 1, 2].map(i => i / 3 * 6.283);
    const P = (i, y) => { const r = 1.3 - y / H * 0.85; return [Math.cos(legs[i]) * r, y, Math.sin(legs[i]) * r]; };
    for (let y = 0; y < H; y += 3) {
      const col = Math.floor(y / 6) % 2 ? 0xf2f2f2 : 0xd8402a;
      for (let i = 0; i < 3; i++) {
        lmBeam(L, ...P(i, y), ...P(i, y + 3), 0.09, col);
        lmBeam(L, ...P(i, y), ...P((i + 1) % 3, y + 3), 0.04, col);
      }
    }
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), ctx.blink());
    top.position.set(0, H + 0.3, 0); ctx.attach(top);
    for (let i = 0; i < 3; i++) {
      const a = legs[i] + 0.5, ax = Math.cos(a) * 15, az = Math.sin(a) * 15, g = ctx.groundAt(ax, az);
      lmBeam(L, ...P(i, 21), ax, g - 0.2, az, 0.03, 0x4a4a4a, 4);
      cozyPart(L, new THREE.BoxGeometry(0.8, 0.8, 0.8), 0x8a8680, ax, g, az);
      ctx.obstacle(ax, az, 0.5, 0.6);
    }
    cozyPart(L, new THREE.BoxGeometry(3, 2.4, 2.4), 0xd8d4c8, 3.2, 1.2, 2.2);
    cozyPart(L, new THREE.BoxGeometry(3.2, 0.2, 2.6), 0x5a5a5a, 3.2, 2.5, 2.2);
    cozyPart(Gl, new THREE.BoxGeometry(0.9, 0.6, 0.06), 0xffffff, 3.2, 1.5, 3.42);
    ctx.obstacle(0, 0, 1.6, H); ctx.obstacle(3.2, 2.2, 1.8, 2.6);
  },

  windpump(ctx, s) {
    const { L } = ctx, H = 10, steel = 0x9a9ea2;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]], at = (a, y) => a * (1.8 - 1.45 * y / H);
    for (const [a, b] of legs) lmBeam(L, a * 1.8, -0.3, b * 1.8, a * 0.35, H, b * 0.35, 0.07, steel);
    for (let y = 0; y < H; y += 2.5) for (let e = 0; e < 4; e++) {
      const [a0, b0] = legs[e], [a1, b1] = legs[(e + 1) % 4];
      lmBeam(L, at(a0, y), y, at(b0, y), at(a1, y + 2.5), y + 2.5, at(b1, y + 2.5), 0.03, steel, 4);
    }
    cozyPart(L, new THREE.BoxGeometry(1.2, 0.1, 1.2), 0x6a6e72, 0, H, 0);
    cozyPart(L, new THREE.BoxGeometry(0.06, 1.1, 1.8), 0xd84a2a, 0, H + 0.7, -1.6);   // tail vane
    lmBeam(L, 0, H + 0.6, 0.5, 0, H + 0.6, -1.0, 0.05, steel);
    // the bladed wheel spins on its own mesh
    const W = [];
    for (let k = 0; k < 18; k++) {
      const a = k / 18 * 6.283;
      cozyPart(W, new THREE.BoxGeometry(0.32, 1.25, 0.03), 0xc8ccd0, Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0, 0.3, 0, a - Math.PI / 2);
    }
    cozyPart(W, new THREE.TorusGeometry(1.7, 0.04, 4, 24), steel, 0, 0, 0);
    cozyPart(W, new THREE.CylinderGeometry(0.2, 0.2, 0.3, 8), 0x4a4a4a, 0, 0, 0, 0, Math.PI / 2);
    ctx.spinner(W, 0, H + 0.6, 0.7, 1.6);
    // water tank on stilts and a trough
    for (const [a, b] of legs) lmBeam(L, 5 + a * 1.3, 0, 1 + b * 1.3, 5 + a * 1.3, 3, 1 + b * 1.3, 0.12, 0x6a4a2a);
    cozyPart(L, new THREE.CylinderGeometry(2, 2, 2.4, 18), 0x8a8e90, 5, 4.2, 1);
    cozyPart(L, new THREE.CylinderGeometry(2.1, 2.1, 0.2, 18), 0x6a6e70, 5, 5.5, 1);
    cozyPart(L, new THREE.BoxGeometry(4, 0.6, 1), 0x8a8e90, 0.5, 0.3, 3.5);
    cozyPart(L, new THREE.BoxGeometry(3.8, 0.05, 0.8), 0x3a8a9a, 0.5, 0.56, 3.5);
    for (const [a, b] of legs) ctx.obstacle(a * 1.8, b * 1.8, 0.3, 3);
    ctx.obstacle(5, 1, 2.2, 5.6); ctx.obstacle(0.5, 3.5, 1.3, 0.6);
  },

  windmill(ctx, s) {
    const { L, Gl } = ctx;
    cozyPart(L, new THREE.CylinderGeometry(3.7, 3.9, 1.2, 12), 0x8a847a, 0, 0.3, 0);
    cozyPart(L, new THREE.CylinderGeometry(2.4, 3.4, 10, 12), 0xece2cc, 0, 5.5, 0);
    cozyPart(L, new THREE.CylinderGeometry(2.6, 2.6, 0.3, 12), 0x6a4a2a, 0, 7, 0);   // gallery
    cozyPart(L, new THREE.ConeGeometry(2.9, 3.2, 12), 0x5a3426, 0, 12.1, 0);
    cozyPart(L, new THREE.BoxGeometry(1.2, 2.2, 0.2), 0x4a2e1c, 0, 1.6, 3.35, 0, -0.1);
    for (const [y, a] of [[4.2, 0.4], [8.4, -0.3], [8.4, 2.6], [4.2, 3.5]]) {
      const r = 3.4 - (y - 0.5) / 10 * 1.0 + 0.02;
      cozyPart(Gl, new THREE.BoxGeometry(0.7, 0.9, 0.1), 0xffffff, Math.sin(a) * r, y, Math.cos(a) * r, a);
    }
    const W = [];
    cozyPart(W, new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10), 0x4a3020, 0, 0, 0, 0, Math.PI / 2);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a);
      const g = [];
      cozyPart(g, new THREE.BoxGeometry(0.25, 8.4, 0.2), 0x5a3a24, 0, 4.4, 0);
      cozyPart(g, new THREE.BoxGeometry(1.5, 6.2, 0.06), 0xf0e6d0, 0.85, 5.1, 0.05);
      for (let r = 2.2; r < 8.4; r += 1.05) cozyPart(g, new THREE.BoxGeometry(1.6, 0.07, 0.1), 0x5a3a24, 0.8, r, 0.1);
      const m = new THREE.Matrix4().makeRotationZ(a);
      for (const p of g) { p.applyMatrix4(m); W.push(p); }
      void c; void sn;
    }
    ctx.spinner(W, 0, 10.6, 3.1, 0.7);
    ctx.obstacle(0, 0, 3.8, 12);
  },

  stones(ctx, s) {
    const { L, rnd } = ctx, n = 9, R = 8;
    const pos = [];
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283 + (rnd() - 0.5) * 0.15, h = 2.2 + rnd() * 1.4;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      pos.push([x, z, h, a]);
      cozyPart(L, new THREE.BoxGeometry(1.2 + rnd() * 0.5, h, 0.75 + rnd() * 0.3), lmMix(0x8a8a80, 0x6a7450, rnd() * 0.5), x, h / 2 - 0.2, z, -a + Math.PI / 2, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12);
      ctx.obstacle(x, z, 0.85, h);
    }
    // one trilithon: a lintel across two neighbours
    const [ax, az, ah] = pos[0], [bx, bz, bh] = pos[1], top = Math.min(ah, bh) - 0.15;
    cozyPart(L, new THREE.BoxGeometry(Math.hypot(bx - ax, bz - az) + 1.4, 0.6, 0.9), 0x7e7e74, (ax + bx) / 2, top + 0.3, (az + bz) / 2, -Math.atan2(bz - az, bx - ax));
    cozyPart(L, new THREE.BoxGeometry(2.4, 0.5, 1.4), 0x8a8a80, 0, 0.2, 0, 0.4);
    ctx.obstacle(0, 0, 1.3, 0.5);
  },

  observatory(ctx, s) {
    const { L, Gl } = ctx;
    cozyPart(L, new THREE.CylinderGeometry(4.2, 4.4, 4.5, 20), 0xe6e2da, 0, 2.25, 0);
    cozyPart(L, new THREE.SphereGeometry(4.3, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0xb8bec8, 0, 4.5, 0);
    // the open slit glows, and a telescope pokes out of it
    const slit = cozyPart(Gl, new THREE.BoxGeometry(1.3, 4.6, 0.3), 0xffffff, 0, 0, 0);
    slit.translate(0, 2.3, 0).rotateX(0.62).translate(0, 4.6, 0.25);
    cozyPart(L, new THREE.CylinderGeometry(0.45, 0.55, 4, 12), 0x3a3e48, 0, 7.6, 2.0, 0, 0.62);
    cozyPart(Gl, new THREE.BoxGeometry(1.4, 2.2, 0.1), 0xffffff, 0, 1.2, 4.32);
    for (const a of [1.1, -1.1, 2.3, -2.3]) cozyPart(Gl, new THREE.BoxGeometry(0.7, 0.7, 0.1), 0xffffff, Math.sin(a) * 4.32, 2.8, Math.cos(a) * 4.32, a);
    // lantern posts down the path to the trail
    for (let k = 1; k <= 4; k++) {
      const z = 4 + k * 5, g = ctx.groundAt(1.6, z);
      lmBeam(L, 1.6, g - 0.3, z, 1.6, g + 1.6, z, 0.06, 0x3a3a3a);
      cozyPart(Gl, new THREE.BoxGeometry(0.25, 0.3, 0.25), 0xffffff, 1.6, g + 1.75, z);
    }
    ctx.obstacle(0, 0, 4.5, 8.8);
  },

  watchtower(ctx, s) {
    const { L, Gl, rnd } = ctx, n = 12;
    for (let lv = 0; lv < 9; lv++) {
      for (let k = 0; k < n; k++) {
        if (lv > 4 && rnd() < (lv - 4) * 0.2) continue;   // crumbled top
        const a = (k + (lv % 2) * 0.5) / n * 6.283;
        cozyPart(L, new THREE.BoxGeometry(1.7, 1.15, 1.1), lmMix(0x3a3532, 0x5a524c, rnd()), Math.cos(a) * 3, lv * 1.15 + 0.55, Math.sin(a) * 3, -a + Math.PI / 2);
      }
    }
    for (const [y, a] of [[2.3, 0.2], [5.8, 2.3], [5.8, -1.9]]) cozyPart(Gl, new THREE.BoxGeometry(0.6, 0.9, 0.1), 0xffffff, Math.sin(a) * 3.58, y, Math.cos(a) * 3.58, a);
    for (let b = 0; b < 10; b++) { const a = rnd() * 6.283, d = 4.5 + rnd() * 3; cozyPart(L, new THREE.BoxGeometry(1, 0.7, 0.8), 0x46403c, Math.cos(a) * d, 0.2, Math.sin(a) * d, rnd() * 3, rnd() * 0.5); }
    ctx.smoke(0, 8.5, 0, true);
    ctx.obstacle(0, 0, 3.7, 9);
  },

  vents(ctx, s) {
    const { L, Gl } = ctx;
    cozyPart(L, new THREE.ConeGeometry(2.2, 1.6, 9), 0x2a2422, 0, 0.6, 0);
    cozyPart(Gl, new THREE.CircleGeometry(0.55, 10).rotateX(-Math.PI / 2), 0xffffff, 0, 1.42, 0);
    ctx.smoke(0, 1.6, 0);
    ctx.obstacle(0, 0, 1.6, 1.4);
  },
};

function buildLandmarks(T) {
  if (!T.sites || !T.sites.length) return;
  const solid = [], stone = [], glow = [], spin = [];
  T.spinners = T.spinners || [];
  for (const s of T.sites) {
    const fn = LM_BUILD[s.kind];
    if (!fn) continue;
    const L = [], Gl = [], extra = [];
    const W0 = (x, z) => { const c = Math.cos(s.yaw || 0), n = Math.sin(s.yaw || 0); return [s.x + x * c + z * n, s.z - x * n + z * c]; };
    const ctx = {
      groundAt: (x, z) => { const [wx, wz] = W0(x, z); return T.groundHeight(wx, wz) - (ctx.yOverride ?? s.y); },
      L, Gl, rnd: mulberry32(Math.round(s.x * 7 + s.z * 13) + 99), yOverride: null,
      obstacle: (x, z, r, h) => extra.push(['ob', x, z, r, h]),
      smoke: (x, y, z, fire) => extra.push(['sm', x, y, z, fire]),
      spinner: (parts, x, y, z, speed) => extra.push(['sp', parts, x, y, z, speed]),
      attach: (mesh) => extra.push(['at', mesh]),
      blink: () => T.blinkMat || (T.blinkMat = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff2a1a, emissiveIntensity: 2 })),
    };
    if (fn(ctx, s, T) === false) continue;
    s.built = true;
    const y = ctx.yOverride ?? s.y, yaw = s.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const W = (x, z) => [s.x + x * cs + z * sn, s.z - x * sn + z * cs];
    cozyPlace(L, ['pillars', 'arch', 'stones'].includes(s.kind) ? stone : solid, s.x, y, s.z, yaw);
    cozyPlace(Gl, glow, s.x, y, s.z, yaw);
    for (const e of extra) {
      if (e[0] === 'ob') { const [wx, wz] = W(e[1], e[2]); T.addObstacle({ x: wx, z: wz, r: e[3], top: y + e[4], base: y - 1 }); }
      else if (e[0] === 'sm') { const [wx, wz] = W(e[1], e[3]); T.smokeSources.push({ x: wx, y: y + e[2], z: wz, fire: !!e[4] }); }
      else if (e[0] === 'sp') {
        const [, parts, x, yy, z, speed] = e, [wx, wz] = W(x, z);
        const m = new THREE.Mesh(mergeGeoms(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
        m.position.set(wx, y + yy, wz); m.rotation.y = yaw; m.castShadow = true;
        T.add(m); T.spinners.push({ mesh: m, speed, phase: s.x });
      } else if (e[0] === 'at') {
        const m = e[1], [wx, wz] = W(m.position.x, m.position.z);
        m.position.set(wx, y + m.position.y, wz); T.add(m);
      }
    }
    if (T.keepOut) T.keepOut.push({ x: s.x, z: s.z, r: s.r + 7 });
  }
  for (const parts of [solid, stone]) {
    if (!parts.length) continue;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const m = new THREE.Mesh(mergeGeoms(parts), parts === stone ? REAL.rock(mat) : mat);
    m.castShadow = true; m.receiveShadow = true;
    T.add(m);
  }
  if (glow.length) {
    if (!T.cozyGlow) T.cozyGlow = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xffb050, emissiveIntensity: 0.4, roughness: 0.4 });
    T.add(new THREE.Mesh(mergeGeoms(glow), T.cozyGlow));
  }
}
