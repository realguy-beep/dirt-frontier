'use strict';
// ---------- Cozy world: campsite, cottages, fences, signposts, hay bales and ambient critters ----------

const _cm4 = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3();

// one coloured, positioned piece of a merged prop mesh
function cozyPart(list, geo, hex, x, y, z, ry = 0, rx = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  _ce.set(rx, ry, rz, 'YXZ'); _cq.setFromEuler(_ce);
  g.applyMatrix4(_cm4.compose(_cp.set(x, y, z), _cq, _cs));
  list.push(g);
  return g;
}

// move a group of local-space parts into the world
function cozyPlace(local, out, x, y, z, yaw) {
  _ce.set(0, yaw, 0); _cq.setFromEuler(_ce);
  _cm4.compose(_cp.set(x, y, z), _cq, _cs);
  for (const g of local) { g.applyMatrix4(_cm4); out.push(g); }
}

// a triangular prism with the ridge along x: pitched roofs and tents
function prism(len, halfBase, height) {
  const g = new THREE.CylinderGeometry(1, 1, len, 3).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
  return g.scale(1, height / 1.5, halfBase / 0.866).translate(0, height * 0.5 / 1.5, 0);
}

function cozyStyle(map) { return map.random ? map.style : map.id; }

// Built by Terrain after the ground exists and before trees are scattered (trees keep out of the way)
function buildCozyProps(T) {
  const map = T.map, style = cozyStyle(map), rnd = mulberry32(map.seed * 13 + 7), wl = T.waterLevel;
  const green = style === 'pine' || style === 'autumn', cold = style === 'frost', ash = style === 'ash';
  const parts = [], glow = [], nrm = new THREE.Vector3();
  T.keepOut = []; T.smokeSources = [];
  const wood = ash ? 0x3e342c : 0x8a6440, woodLight = ash ? 0x5a4a3c : 0xc49a62;
  const dryAt = (x, z) => wl === null || T.groundHeight(x, z) > wl + 0.8;
  const nearCp = (x, z, r) => T.checkpoints.some(c => (c.x - x) ** 2 + (c.z - z) ** 2 < r * r);
  const addKeep = (x, z, r) => T.keepOut.push({ x, z, r });

  // ---- campsite by the start: tent, campfire, log benches ----
  const c0 = T.checkpoints[0], px = c0.dir.z, pz = -c0.dir.x;
  const fx = c0.x - px * 15, fz = c0.z - pz * 15;
  if (dryAt(fx, fz)) {
    const fy = T.groundHeight(fx, fz), yaw = Math.atan2(c0.dir.x, c0.dir.z);
    const L = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2;
      cozyPart(L, new THREE.IcosahedronGeometry(0.22, 0).scale(1, 0.7, 1), 0x8a8680, Math.cos(a) * 0.85, 0.08, Math.sin(a) * 0.85);
    }
    for (let i = 0; i < 4; i++) cozyPart(L, new THREE.CylinderGeometry(0.09, 0.09, 1.3, 6), 0x5a3a22, 0, 0.25, 0, i * Math.PI / 4, Math.PI / 2 - 0.35);
    // tent
    cozyPart(L, prism(2.6, 1.4, 1.7), style === 'autumn' ? 0x4a7a5a : 0xd86a3a, -4.2, 0, 1.2, 0.4);
    cozyPart(L, prism(0.04, 0.5, 0.9), 0x2a1c12, -4.2 + Math.cos(0.4) * 1.31, 0, 1.2 - Math.sin(0.4) * 1.31, 0.4);
    // log benches
    cozyPart(L, new THREE.CylinderGeometry(0.22, 0.24, 2.2, 8), 0x6a4a2c, 2.2, 0.22, 0.3, 0.3, 0, Math.PI / 2);
    cozyPart(L, new THREE.CylinderGeometry(0.22, 0.24, 2.0, 8), 0x6a4a2c, 0.2, 0.22, -2.3, 1.7, 0, Math.PI / 2);
    cozyPlace(L, parts, fx, fy, fz, yaw);
    // flickering flames + warm light
    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.15, 7).translate(0, 0.57, 0), new THREE.MeshBasicMaterial({ color: 0xff7a22 }));
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.8, 6).translate(0, 0.4, 0), new THREE.MeshBasicMaterial({ color: 0xffd25a }));
    outer.position.set(fx, fy + 0.05, fz); inner.position.set(fx, fy + 0.05, fz);
    T.add(outer); T.add(inner);
    T.fire = { outer, inner, light: null };
    if (T.quality !== 'min') {
      const light = new THREE.PointLight(0xff9a48, 6, 22, 2);
      light.position.set(fx, fy + 1.4, fz);
      T.scene.add(light); T.fire.light = light;
    }
    T.smokeSources.push({ x: fx, y: fy + 1.1, z: fz, fire: true });
    T.addObstacle({ x: fx, z: fz, r: 1.1, top: fy + 0.6, base: fy });
    const tx = fx + Math.cos(yaw) * -4.2 + Math.sin(yaw) * 1.2, tz = fz - Math.sin(yaw) * -4.2 + Math.cos(yaw) * 1.2;
    T.addObstacle({ x: tx, z: tz, r: 1.5, top: fy + 1.7, base: fy });
    addKeep(fx - px * 2, fz - pz * 2, 8);
  }

  // ---- open spots in the countryside for cottages and hay ----
  // landmarks claim their ground first
  const spots = (T.sites || []).map(st => ({ x: st.x, z: st.z }));
  // distance to the trail (the terrain only stores it within ~17 m of the road)
  const trailDist = (x, z) => {
    let b = 1e18;
    for (let i = 0; i < T.route.length; i += 2) { const p = T.route[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < b) b = d; }
    return Math.sqrt(b);
  };
  const findSpot = (dMin, dMax, flat, sep) => {
    for (let k = 0; k < 400; k++) {
      const x = (rnd() * 2 - 1) * 420 * WS, z = (rnd() * 2 - 1) * 420 * WS, d = trailDist(x, z);
      if (d < dMin || d > dMax || !dryAt(x, z) || nearCp(x, z, 40) || T.mudAt(x, z) > 0.01) continue;
      T.getNormal(x, z, nrm);
      if (nrm.y < flat - (k / 400) * 0.05) continue;   // accept a little more slope if flat ground is scarce
      if (spots.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < sep * sep)) continue;
      if ((T.sites || []).some(st => (st.x - x) ** 2 + (st.z - z) ** 2 < 45 * 45)) continue;
      const s = { x, z, y: T.groundHeight(x, z) };
      spots.push(s);
      return s;
    }
    return null;
  };

  // ---- cottages with smoking chimneys and warm windows ----
  if (!ash) {
    const nC = green ? 6 : cold ? 4 : 3;
    const walls = green ? [0xf1e6cf, 0xe8d6b4, 0xf4efe4] : cold ? [0x8a5a3a, 0x7a4e30] : [0xd8b48a, 0xc89a6a];
    const roofs = cold ? [0xf4f7fb] : [0xa83a2a, 0x6a4a8a, 0x3a5a7a, 0x8a4a2a];
    for (let c = 0; c < nC; c++) {
      const s = findSpot(20, 130, 0.93, 60);
      if (!s) break;
      // face the trail
      let best = 0, bd = 1e9;
      for (let a = 0; a < 8; a++) {
        const ang = a / 8 * Math.PI * 2, d = trailDist(s.x + Math.sin(ang) * 15, s.z + Math.cos(ang) * 15);
        if (d < bd) { bd = d; best = ang; }
      }
      const L = [], G = [], wall = walls[c % walls.length], roof = roofs[Math.floor(rnd() * roofs.length)];
      cozyPart(L, new THREE.BoxGeometry(6, 3.2, 5), wall, 0, 1.4, 0);
      cozyPart(L, new THREE.BoxGeometry(6.3, 2.4, 5.3), 0x7a6a5a, 0, -0.95, 0);     // stone footing, deep enough for a slope
      cozyPart(L, prism(7, 3.3, 2.5), roof, 0, 3.0, 0);
      cozyPart(L, new THREE.BoxGeometry(0.7, 2.2, 0.7), 0x8a6a5a, 1.8, 4.3, -1.0);   // chimney
      cozyPart(L, new THREE.BoxGeometry(1.0, 1.9, 0.12), 0x5a3a22, 0, 0.95, 2.52);  // door
      for (const wx of [-1.9, 1.9]) {
        cozyPart(G, new THREE.BoxGeometry(1.0, 0.85, 0.1), 0xffe2a0, wx, 1.75, 2.52);
        cozyPart(L, new THREE.BoxGeometry(1.25, 0.12, 0.2), 0xffffff, wx, 1.27, 2.56);   // sills
      }
      for (const wz of [-1.1, 1.1]) cozyPart(G, new THREE.BoxGeometry(0.1, 0.85, 0.9), 0xffe2a0, 3.02, 1.75, wz);
      // little picket fence garden in front
      for (let i = -3; i <= 3; i++) cozyPart(L, new THREE.BoxGeometry(0.1, 0.8, 0.1), 0xf4efe4, i * 1.05, 0.4, 5.2);
      cozyPart(L, new THREE.BoxGeometry(6.4, 0.08, 0.06), 0xf4efe4, 0, 0.55, 5.2);
      const y = s.y - 0.15;
      cozyPlace(L, parts, s.x, y, s.z, best);
      cozyPlace(G, glow, s.x, y, s.z, best);
      const cx = s.x + Math.cos(best) * 1.8 + Math.sin(best) * -1.0, cz = s.z - Math.sin(best) * 1.8 + Math.cos(best) * -1.0;
      T.smokeSources.push({ x: cx, y: y + 5.5, z: cz });
      T.addObstacle({ x: s.x, z: s.z, r: 3.9, top: y + 6, base: y });
      addKeep(s.x, s.z, 9);
    }
  }

  // ---- round hay bales in the meadows ----
  if (green) {
    for (let f = 0; f < 5; f++) {
      const s = findSpot(14, 120, 0.97, 50);
      if (!s) break;
      for (let b = 0; b < 6; b++) {
        const x = s.x + (rnd() - 0.5) * 22, z = s.z + (rnd() - 0.5) * 22;
        if (trailDist(x, z) < 9 || !dryAt(x, z) || T.mudAt(x, z) > 0.01) continue;
        const y = T.groundHeight(x, z), yaw = rnd() * Math.PI;
        cozyPart(parts, new THREE.CylinderGeometry(0.85, 0.85, 1.3, 14), style === 'autumn' ? 0xd0a24a : 0xdcc070, x, y + 0.78, z, yaw, 0, Math.PI / 2);
        T.addObstacle({ x, z, r: 0.95, top: y + 1.6, base: y });
        addKeep(x, z, 2);
      }
    }
  }

  // ---- wooden fences along stretches of the trail ----
  const R = T.route, N = R.length;
  for (let f = 0; f < 5; f++) {
    const i0 = Math.floor(rnd() * N), len = 18 + Math.floor(rnd() * 22), side = rnd() < 0.5 ? -1 : 1;
    let prev = null;
    for (let k = 0; k < len; k++) {
      const i = (i0 + k) % N;
      if (T.bridgeFlag[i] || nearCp(R[i].x, R[i].z, 22) || (T.mudSpots || []).some(m => (m.x - R[i].x) ** 2 + (m.z - R[i].z) ** 2 < (m.r + 6) ** 2)) { prev = null; continue; }
      const a = R[i], b = R[(i + 1) % N], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const x = a.x + dz / l * 8 * side, z = a.z - dx / l * 8 * side;
      if (!dryAt(x, z)) { prev = null; continue; }
      const y = T.groundHeight(x, z);
      cozyPart(parts, new THREE.BoxGeometry(0.16, 1.15, 0.16), wood, x, y + 0.5, z);
      T.addObstacle({ x, z, r: 0.28, top: y + 1.1, base: y - 0.3 });
      if (prev) {
        const mx = (x + prev.x) / 2, mz = (z + prev.z) / 2, ry = Math.atan2(x - prev.x, z - prev.z), d = Math.hypot(x - prev.x, z - prev.z);
        const pitch = -Math.atan2(y - prev.y, d);
        for (const h of [0.5, 0.88]) cozyPart(parts, new THREE.BoxGeometry(0.07, 0.12, d + 0.1), woodLight, mx, (y + prev.y) / 2 + h, mz, ry, pitch);
      }
      prev = { x, y, z };
    }
  }

  // ---- signposts at the trail-side ----
  for (const ci of [1, 3, 5, 7, 9]) {
    const c = T.checkpoints[ci]; if (!c) continue;
    const qx = c.dir.z, qz = -c.dir.x, x = c.x - qx * 9.5, z = c.z - qz * 9.5;
    if (!dryAt(x, z)) continue;
    const y = T.groundHeight(x, z), yaw = Math.atan2(c.dir.x, c.dir.z), L = [];
    cozyPart(L, new THREE.BoxGeometry(0.18, 2.6, 0.18), wood, 0, 1.3, 0);
    cozyPart(L, new THREE.BoxGeometry(0.08, 0.34, 1.7), woodLight, 0.1, 2.15, 0.45, 0.15);
    cozyPart(L, new THREE.BoxGeometry(0.08, 0.34, 1.5), woodLight, 0.1, 1.7, -0.35, -0.25);
    cozyPart(L, new THREE.BoxGeometry(0.3, 0.12, 0.3), 0x6a4a2c, 0, 2.62, 0);
    cozyPlace(L, parts, x, y, z, yaw);
    T.addObstacle({ x, z, r: 0.25, top: y + 2.6, base: y });
  }

  if (parts.length) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    const m = new THREE.Mesh(mergeGeoms(parts), mat);
    m.castShadow = true; m.receiveShadow = true;
    T.add(m);
  }
  if (glow.length) {
    T.cozyGlow = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, emissive: 0xffb050, emissiveIntensity: 0.4, roughness: 0.4 });
    T.add(new THREE.Mesh(mergeGeoms(glow), T.cozyGlow));
  }
}

// ---------- ambient life: butterflies, birds, fireflies ----------
// Flapping is done in the vertex shader: each wing rotates about the body axis by an
// instance-phased sine, so the CPU only moves one matrix per critter.
function flapMaterial(color, speed, amp) {
  const U = { uTime: { value: 0 } };
  const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `
        float fl = sin(uTime * ${speed.toFixed(1)} + aPhase * 6.2832) * ${amp.toFixed(2)} + 0.15;
        vec3 transformed = vec3(position.x * cos(fl), position.y + abs(position.x) * sin(fl), position.z);`);
  };
  m.customProgramCacheKey = () => 'flap' + speed + '_' + amp;
  m.userData.U = U;
  return m;
}

function wingGeom(w, l, n) {
  // two wings hinged on the body axis (x<0 left, x>0 right); n instances
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, l * 0.5, -w, 0, l * 0.2, -w * 0.8, 0, -l * 0.5, 0, 0, l * 0.5, -w * 0.8, 0, -l * 0.5, 0, 0, -l * 0.3,
    0, 0, l * 0.5, w * 0.8, 0, -l * 0.5, w, 0, l * 0.2, 0, 0, l * 0.5, 0, 0, -l * 0.3, w * 0.8, 0, -l * 0.5,
  ], 3));
  g.computeVertexNormals();
  const ph = new Float32Array(n);
  for (let i = 0; i < n; i++) ph[i] = Math.random();
  g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
  return g;
}

class Critters {
  constructor(scene, terrain, map) {
    const style = cozyStyle(map), night = !!map.env.night;
    this.scene = scene; this.t = terrain; this.objs = [];
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    if (!night && (style === 'pine' || style === 'autumn')) this.makeButterflies(30);
    if (!night && style !== 'ash') this.makeBirds(style === 'dunes' || style === 'canyon' ? 0x3a2a22 : 0x2a2c34);
    if (night) this.makeFireflies(90);
  }

  makeButterflies(n) {
    const cols = [0xffd84a, 0xffffff, 0xff9a3a, 0x8ab8ff, 0xffa8d0];
    this.bMat = flapMaterial(0xffffff, 22, 1.0);
    const mesh = new THREE.InstancedMesh(wingGeom(0.28, 0.3, n), this.bMat, n);
    mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) mesh.setColorAt(i, c.set(cols[i % cols.length]));
    this.butterflies = { mesh, items: Array.from({ length: n }, () => ({ x: 0, z: 0, h: 0, a: Math.random() * 6.3, t: Math.random() * 10, init: false })) };
    this.add(mesh);
  }

  makeBirds(color) {
    const flocks = 3, per = 7, n = flocks * per;
    this.wMat = flapMaterial(color, 7, 0.55);
    const mesh = new THREE.InstancedMesh(wingGeom(0.9, 0.55, n), this.wMat, n);
    mesh.frustumCulled = false;
    const r = mulberry32(this.t.map.seed + 3);
    this.birds = { mesh, per, flocks: Array.from({ length: flocks }, () => ({
      cx: (r() * 2 - 1) * 300 * WS, cz: (r() * 2 - 1) * 300 * WS, rad: 110 + r() * 120, y: 75 + r() * 45, a: r() * 6.3, sp: (0.05 + r() * 0.04) * (r() < 0.5 ? -1 : 1),
    })) };
    this.add(mesh);
  }

  makeFireflies(n) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const x = cv.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    this.ffTex = new THREE.CanvasTexture(cv);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = new THREE.PointsMaterial({ size: 0.55, map: this.ffTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.fireflies = { pts, items: Array.from({ length: n }, () => ({ x: 0, z: 0, h: 0, ph: Math.random() * 10, init: false })) };
    this.add(pts);
  }

  add(o) { this.scene.add(o); this.objs.push(o); }

  // scatter a critter somewhere around the camera, mostly ahead of it
  respawn(it, cam, r0, r1) {
    const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0);
    it.x = cam.x + Math.cos(a) * r; it.z = cam.z + Math.sin(a) * r; it.init = true;
  }

  update(dt, time, cam) {
    const T = this.t, wl = T.waterLevel;
    if (this.butterflies) {
      const B = this.butterflies;
      this.bMat.userData.U.uTime.value = time;
      B.items.forEach((it, i) => {
        if (!it.init || (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2 > 45 * 45) this.respawn(it, cam, 8, 40);
        it.t += dt; it.a += (Math.sin(it.t * 0.9 + i) * 1.6) * dt;
        it.x += Math.sin(it.a) * 1.4 * dt; it.z += Math.cos(it.a) * 1.4 * dt;
        let g = T.getHeight(it.x, it.z);
        if (wl !== null) g = Math.max(g, wl);
        const y = g + 0.7 + Math.sin(it.t * 2.3 + i) * 0.35 + Math.sin(it.t * 0.7) * 0.4;
        this.e.set(0, it.a, Math.sin(it.t * 3 + i) * 0.3); this.q.setFromEuler(this.e);
        B.mesh.setMatrixAt(i, this.m4.compose(this.p.set(it.x, y, it.z), this.q, this.s));
      });
      B.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.birds) {
      const B = this.birds;
      this.wMat.userData.U.uTime.value = time;
      let k = 0;
      for (const f of B.flocks) {
        f.a += f.sp * dt;
        const hx = f.cx + Math.cos(f.a) * f.rad, hz = f.cz + Math.sin(f.a) * f.rad;
        const yaw = Math.atan2(-Math.sin(f.a) * f.sp, Math.cos(f.a) * f.sp);
        for (let j = 0; j < B.per; j++) {
          // loose V formation
          const row = Math.ceil(j / 2), sd = j % 2 ? 1 : -1;
          const bx = -row * 2.2, bz = row * 2.6 * sd;
          const x = hx + Math.cos(yaw) * bz + Math.sin(yaw) * bx, z = hz - Math.sin(yaw) * bz + Math.cos(yaw) * bx;
          const y = f.y + Math.sin(time * 0.8 + j) * 0.6 - row * 0.3;
          this.e.set(0, yaw, 0); this.q.setFromEuler(this.e);
          B.mesh.setMatrixAt(k++, this.m4.compose(this.p.set(x, y, z), this.q, this.s));
        }
      }
      B.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.fireflies) {
      const F = this.fireflies, pos = F.pts.geometry.attributes.position, col = F.pts.geometry.attributes.color;
      F.items.forEach((it, i) => {
        if (!it.init || (it.x - cam.x) ** 2 + (it.z - cam.z) ** 2 > 50 * 50) { this.respawn(it, cam, 4, 45); it.h = 0.4 + Math.random() * 2; }
        it.ph += dt;
        it.x += Math.sin(it.ph * 0.5 + i) * 0.4 * dt; it.z += Math.cos(it.ph * 0.43 + i * 2) * 0.4 * dt;
        const y = T.getHeight(it.x, it.z) + it.h + Math.sin(it.ph * 0.8) * 0.3;
        pos.setXYZ(i, it.x, y, it.z);
        const blink = Math.max(0, Math.sin(it.ph * (1.2 + (i % 5) * 0.2))) ** 3;
        col.setXYZ(i, 0.85 * blink, 1.0 * blink, 0.35 * blink);
      });
      pos.needsUpdate = true; col.needsUpdate = true;
    }
  }

  dispose() {
    for (const o of this.objs) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); }
    if (this.ffTex) this.ffTex.dispose();
    this.objs = [];
  }
}
