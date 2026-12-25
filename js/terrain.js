'use strict';
// ---------- Heightfield terrain, road carving, props and obstacle queries ----------

const WORLD_SIZE = 1536;
const WS = WORLD_SIZE / 1024;   // layout scale: every map is laid out 1.5x wider than the original 1 km worlds

// Plank (wood) or chequer-plate (steel) pattern for bridge decks; boxes map v along their length
const _deckTex = {};
function deckTexture(steel) {
  const k = steel ? 's' : 'w';
  if (_deckTex[k]) return _deckTex[k];
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), r = mulberry32(steel ? 5 : 9);
  if (steel) {
    x.fillStyle = '#8c8884'; x.fillRect(0, 0, 64, 128);
    x.fillStyle = '#6e6a66';
    for (let j = 0; j < 128; j += 8) for (let i = (j / 8) % 2 * 8; i < 64; i += 16) x.fillRect(i + 2, j + 2, 9, 3);
    x.fillStyle = '#5a5652'; x.fillRect(0, 0, 64, 2);
  } else {
    for (let j = 0; j < 128; j += 16) {
      const v = 150 + Math.floor(r() * 50);
      x.fillStyle = `rgb(${v},${v * 0.82 | 0},${v * 0.66 | 0})`; x.fillRect(0, j, 64, 16);
      x.fillStyle = 'rgba(40,24,12,0.8)'; x.fillRect(0, j, 64, 2);
      x.fillStyle = 'rgba(60,36,18,0.35)'; for (let n = 0; n < 4; n++) x.fillRect(r() * 64, j + 3 + r() * 10, 10 + r() * 20, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (_deckTex[k] = t);
}

// Merge non-indexed geometries (position, normal, color) into one BufferGeometry
function mergeGeoms(list) {
  let total = 0;
  const parts = list.map(g => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (!ng.attributes.normal) ng.computeVertexNormals();
    total += ng.attributes.position.count;
    return ng;
  });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const hasUv = parts.every(g => g.attributes.uv), uvs = hasUv ? new Float32Array(total * 2) : null;
  let o = 0;
  for (const g of parts) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
    nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), o * 3);
    else col.fill(1, o * 3, (o + n) * 3);
    if (hasUv) uvs.set(g.attributes.uv.array.subarray(0, n * 2), o * 2);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (hasUv) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

// Give every vertex of a (non-indexed, flat) geometry a colour computed per face.
function paintGeom(geom, fn) {
  if (!geom.attributes.normal) geom.computeVertexNormals();
  const g = geom.index ? geom.toNonIndexed() : geom;
  const p = g.attributes.position, n = g.attributes.normal, cnt = p.count;
  const col = new Float32Array(cnt * 3), c = new THREE.Color();
  for (let f = 0; f < cnt; f += 3) {
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const ny = (n.getY(f) + n.getY(f + 1) + n.getY(f + 2)) / 3;
    fn(c, cy, ny, f / 3);
    for (let k = 0; k < 3; k++) { col[(f + k) * 3] = c.r; col[(f + k) * 3 + 1] = c.g; col[(f + k) * 3 + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const PropLib = {
  build(spec) {
    const rnd = mulberry32(42);
    const base = new THREE.Color(spec.color ?? 0x556b2f);
    const snow = new THREE.Color(0xf4f7fb);
    const bark = new THREE.Color(0x4a3426);
    const tint = (c, k) => { c.copy(base).multiplyScalar(k); };
    switch (spec.kind) {
      case 'pine': {
        const trunk = paintGeom(new THREE.CylinderGeometry(0.14, 0.3, 2.6, 7).translate(0, 1.3, 0), c => c.copy(bark));
        // soft layered tiers with drooping, wavy skirts
        const tiers = [[2.05, 2.3, 2.5], [1.72, 2.1, 3.45], [1.38, 1.9, 4.35], [1.02, 1.7, 5.2], [0.62, 1.45, 6.0]];
        const v = new THREE.Vector3();
        const leaves = tiers.map(([r, h, y], ti) => {
          const g = new THREE.ConeGeometry(r, h, 11, 1);
          const p = g.attributes.position, nn = g.attributes.normal;
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), z = p.getZ(i);
            if (p.getY(i) < 0 && (x || z)) {
              const a = Math.atan2(z, x);
              p.setY(i, p.getY(i) - 0.28 * (Math.sin(a * 5 + ti * 1.7) * 0.5 + 0.5));
            }
            v.set(nn.getX(i) + x * 0.5, nn.getY(i) + 0.25, nn.getZ(i) + z * 0.5).normalize();
            nn.setXYZ(i, v.x, v.y, v.z);
          }
          g.translate(0, y, 0);
          return paintGeom(g, (c, cy, ny) => {
            tint(c, 0.62 + ti * 0.12 + rnd() * 0.12);
            if (ny < -0.1) c.multiplyScalar(0.5);
            if (spec.snow && ny > 0.2) c.lerp(snow, 0.75 + rnd() * 0.2);
          });
        });
        return { geom: mergeGeoms([trunk, ...leaves]), r: 0.38, top: 6.6 };
      }
      case 'broadleaf': {
        const pb = geo => paintGeom(geo, c => c.copy(bark).multiplyScalar(1.15));
        const parts = [
          pb(new THREE.CylinderGeometry(0.16, 0.34, 3.3, 7).translate(0, 1.65, 0)),
          pb(new THREE.CylinderGeometry(0.07, 0.13, 1.7, 5).rotateZ(-0.75).translate(0.55, 2.95, 0)),
          pb(new THREE.CylinderGeometry(0.07, 0.12, 1.6, 5).rotateZ(0.7).translate(-0.5, 3.1, 0.1)),
        ];
        // fluffy canopy: lumpy blobs whose normals point away from the canopy centre
        const C = new THREE.Vector3(0, 4.4, 0), v = new THREE.Vector3(), warm = new THREE.Color(0xffe08a);
        const blob = (r, x, y, z) => {
          const g = new THREE.IcosahedronGeometry(r, 1);
          const p = g.attributes.position, nn = g.attributes.normal;
          for (let i = 0; i < p.count; i++) {
            const k = 1 + (Math.sin(p.getX(i) * 3.1 + p.getY(i) * 2.3) * 0.5 + Math.cos(p.getZ(i) * 2.7) * 0.5) * 0.1;
            p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.86 + y, p.getZ(i) * k + z);
            v.set(p.getX(i) - C.x, (p.getY(i) - C.y) * 1.25, p.getZ(i) - C.z).normalize().multiplyScalar(0.7);
            v.x += nn.getX(i) * 0.3; v.y += nn.getY(i) * 0.3; v.z += nn.getZ(i) * 0.3; v.normalize();
            nn.setXYZ(i, v.x, v.y, v.z);
          }
          return paintGeom(g, (c, cy) => {
            const t = clamp((cy - 2.9) / 3.3, 0, 1);
            tint(c, 0.58 + t * 0.6 + rnd() * 0.1);
            if (t > 0.55) c.lerp(warm, (t - 0.55) * 0.25);
          });
        };
        parts.push(blob(1.75, 0, 4.5, 0), blob(1.3, 1.15, 3.9, 0.4), blob(1.25, -1.05, 4.05, -0.5),
          blob(1.2, 0.2, 5.5, -0.3), blob(1.1, -0.35, 3.8, 1.05), blob(1.05, 0.55, 4.1, -1.15));
        return { geom: mergeGeoms(parts), r: 0.42, top: 6.4 };
      }
      case 'cactus': {
        const g = new THREE.Color(0x5a8040);
        const pc = (geo) => paintGeom(geo, (c, cy, ny) => { c.copy(g).multiplyScalar(0.85 + rnd() * 0.25); });
        const parts = [
          pc(new THREE.CylinderGeometry(0.3, 0.36, 4.2, 8).translate(0, 2.1, 0)),
          pc(new THREE.SphereGeometry(0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 4.2, 0)),
          pc(new THREE.CylinderGeometry(0.2, 0.2, 0.75, 6).rotateZ(Math.PI / 2).translate(0.5, 1.8, 0)),
          pc(new THREE.CylinderGeometry(0.2, 0.2, 1.4, 6).translate(0.85, 2.45, 0)),
          pc(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 6).rotateZ(Math.PI / 2).translate(-0.45, 2.5, 0)),
          pc(new THREE.CylinderGeometry(0.18, 0.18, 1.1, 6).translate(-0.78, 3.0, 0)),
        ];
        return { geom: mergeGeoms(parts), r: 0.4, top: 4.4 };
      }
      case 'rock': {
        // round boulders, sharp leaning shards, stiff blocky slabs and tall spires
        const shape = spec.shape || 'round';
        const S = {
          round: [() => new THREE.IcosahedronGeometry(1, 1), [1.15, 0.7, 1], 0.28, 0.25],
          sharp: [() => new THREE.OctahedronGeometry(1, 0), [0.7, 1.7, 0.6], 0.22, 0.45],
          slab: [() => new THREE.BoxGeometry(1.9, 0.75, 1.25, 2, 1, 2), [1, 1, 1], 0.12, 0.22],
          spire: [() => new THREE.CylinderGeometry(0.3, 0.85, 3.6, 6, 4), [1, 1, 1], 0.2, 1.55],
        }[shape];
        const g = S[0]();
        const p = g.attributes.position;
        const n = new SimplexNoise(7 + shape.length);
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const k = 1 + n.noise2(x * 1.7 + z, y * 1.7 - z) * S[2];
          const lean = shape === 'sharp' ? Math.max(0, y) * 0.35 : 0;   // shards lean like split stone
          p.setXYZ(i, (x * k + lean) * S[1][0], y * k * S[1][1], z * k * S[1][2]);
        }
        g.translate(0, S[3], 0);
        g.computeVertexNormals();
        g.computeBoundingBox();
        const bb = g.boundingBox;
        const moss = spec.moss !== undefined ? new THREE.Color(spec.moss) : null;
        const geo = paintGeom(g, (c, cy, ny) => {
          tint(c, 0.72 + rnd() * 0.3 + Math.max(0, ny) * 0.2);
          if (moss && ny > 0.45) c.lerp(moss, smoothstep(0.45, 0.8, ny) * 0.85);
          if (spec.snow && ny > 0.35) c.lerp(snow, 0.85);
        });
        return { geom: geo, r: Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z) * 0.85, top: bb.max.y, rockScale: true };
      }
      case 'deadtree': {
        const wood = new THREE.Color(0x6a5a4a);
        const pw = (geo) => paintGeom(geo, c => c.copy(wood).multiplyScalar(0.8 + rnd() * 0.3));
        const parts = [pw(new THREE.CylinderGeometry(0.1, 0.22, 3.4, 5).translate(0, 1.7, 0))];
        const br = [[0.9, 2.2, 0.6, 0.9], [-0.8, 2.6, -0.5, -1.0], [0.4, 3.0, -0.7, 0.6]];
        for (const [x, y, z, a] of br) {
          const b = new THREE.CylinderGeometry(0.04, 0.08, 1.4, 4);
          b.rotateZ(a); b.rotateY(Math.atan2(z, x));
          b.translate(x * 0.5, y, z * 0.5);
          parts.push(pw(b));
        }
        return { geom: mergeGeoms(parts), r: 0.25, top: 3.4 };
      }
      case 'shrub':
      default: {
        // a little cluster of round, soft bushes
        const parts = [[0.62, 0, 0.32, 0], [0.48, 0.5, 0.25, 0.2], [0.45, -0.42, 0.22, -0.25]].map(([r, x, y, z]) => {
          const g = new THREE.IcosahedronGeometry(r, 1);
          g.scale(1, 0.78, 1); g.translate(x, y, z);
          return paintGeom(g, (c, cy, ny) => tint(c, 0.6 + clamp(ny, 0, 1) * 0.45 + rnd() * 0.12));
        });
        return { geom: mergeGeoms(parts), r: 0, top: 0.8 };
      }
    }
  },
};

class Terrain {
  constructor(map, quality, scene) {
    this.map = map; this.scene = scene; this.quality = quality;
    this.size = WORLD_SIZE; this.half = WORLD_SIZE / 2;
    // grid resolution, prop density and prop draw distance per quality level
    const Q = { high: [704, 1, 560], low: [448, 0.55, 380], min: [352, 0.35, 250] }[quality] || [512, 1, 520];
    this.seg = Q[0]; this.propMul = Q[1]; this.propDist = Q[2];
    this.propChunks = [];
    this.cell = this.size / this.seg;
    this.vn = this.seg + 1;
    this.noise = new SimplexNoise(map.seed);
    this.rand = mulberry32(map.seed * 7 + 3);
    this.waterLevel = map.water ? map.water.level : null;
    this.meshes = [];
    this.obstacles = new Map();
    this.generateHeights();
    this.generateRoute();
    this.carveRoad();
    if (typeof shapeSites === 'function') shapeSites(this);
    this.placeMud();
    this.buildMesh();
    this.buildWater();
    if (typeof buildCozyProps === 'function') buildCozyProps(this);
    if (typeof buildLandmarks === 'function') buildLandmarks(this);
    this.scatterProps();
    this.buildBridges();
    this.placeTrailRocks();
    this.buildHorizon();
    const G = { high: [150, 34000], low: [100, 13000] }[quality];
    if (G && map.grass && Terrain.webgl2 && typeof Grass !== 'undefined') {
      this.grass = new Grass(this, G[0], G[1]);
      this.add(this.grass.mesh);
      if (map.grass.flowers) {
        this.flowers = new Grass(this, G[0] * 0.8, Math.round(G[1] * 0.3), { flowers: map.grass.flowers, share: this.grass });
        this.add(this.flowers.mesh);
      }
    }
  }

  // Stylised = painterly ground and soft round foliage; classic = grainy ground and faceted props
  setLook(stylised) {
    this.lookU.uPaint.value = stylised ? 1 : 0;
    REAL.U.uReal.value = stylised ? 0 : 1;
    this.fireBase = this.map.env.night ? 40 : 8;
    if (this.cozyGlow) this.cozyGlow.emissiveIntensity = this.map.env.night ? 2.4 : 0.35;
    this.groundMat.normalScale.setScalar(stylised ? 0.35 : 0.45);
    for (const m of this.propMats) m.flatShading = !stylised;
  }

  // Two layers of hazy hills far beyond the map edge, so the horizon reads as a big open landscape
  buildHorizon() {
    const col = this.colors, avg = new THREE.Color(0, 0, 0);
    let cnt = 0;
    for (let k = 0; k < col.length; k += 3 * 97) { avg.r += col[k]; avg.g += col[k + 1]; avg.b += col[k + 2]; cnt++; }
    avg.multiplyScalar(1 / cnt);
    this.horizonBase = avg;
    const SEG = 180, n = this.noise, pos = [], cols = [], idx = [];
    const layers = [[1180 * WS, 35, 170, 0.45, 3], [1360 * WS, 80, 300, 0.68, 7]];
    this.horizonLayers = layers;
    for (const [R, h0, h1, , off] of layers) {
      const base = pos.length / 3;
      for (let i = 0; i <= SEG; i++) {
        const a = i / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const f = n.fbm(ca * 2.2 + off, sa * 2.2 - off, 4) * 0.5 + 0.5;
        const h = h0 + (h1 - h0) * f * f;
        pos.push(ca * R, h, sa * R, ca * R, -80, sa * R);
        cols.push(0, 0, 0, 0, 0, 0);
        if (i < SEG) { const v = base + i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = -5;
    this.horizon = m;
    this.add(m);
  }

  // colour the far hills by blending the land colour into the sky's horizon haze
  tintHorizon(env) {
    if (!this.horizon) return;
    const hz = new THREE.Color(env.skyHorizon), top = new THREE.Color(env.skyTop), c = new THREE.Color();
    const land = this.horizonBase.clone().multiplyScalar(env.night ? 0.5 : 0.85).lerp(top, 0.12);
    const ca = this.horizon.geometry.attributes.color, per = (180 + 1) * 2;
    this.horizonLayers.forEach(([, , , haze], L) => {
      for (let i = 0; i < per; i += 2) {
        c.copy(land).lerp(hz, haze); ca.setXYZ(L * per + i, c.r, c.g, c.b);
        c.copy(land).lerp(hz, Math.min(1, haze + 0.4)); ca.setXYZ(L * per + i + 1, c.r, c.g, c.b);
      }
    });
    ca.needsUpdate = true;
  }

  generateHeights() {
    const vn = this.vn, H = this.heights = new Float32Array(vn * vn), n = this.noise;
    for (let j = 0; j < vn; j++) {
      const z = -this.half + j * this.cell;
      for (let i = 0; i < vn; i++) {
        const x = -this.half + i * this.cell;
        let h = this.map.height(x / WS, z / WS, n);   // same landscape, stretched over the bigger world
        const e = Math.max(Math.abs(x), Math.abs(z));
        if (e > 400 * WS) {
          const w = smoothstep(400 * WS, 505 * WS, e);
          h += w * (70 + n.fbm(x * 0.01, z * 0.01, 3) * 20);
        }
        H[j * vn + i] = h;
      }
    }
    // smooth out small lumps and sharp creases: a few separable [1 2 1] blur passes (about 3-4 m wide)
    const T = new Float32Array(vn * vn), passes = Math.max(2, Math.round(10 / this.cell));
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < vn; j++) for (let i = 0; i < vn; i++) {
        const k = j * vn + i;
        T[k] = (H[k - (i > 0)] + 2 * H[k] + H[k + (i < vn - 1)]) * 0.25;
      }
      for (let j = 0; j < vn; j++) for (let i = 0; i < vn; i++) {
        const k = j * vn + i;
        H[k] = (T[k - (j > 0) * vn] + 2 * T[k] + T[k + (j < vn - 1) * vn]) * 0.25;
      }
    }
  }

  // Drivable height: the bridge deck where there is one, otherwise the ground
  getHeight(x, z) {
    let h = this.groundHeight(x, z);
    if (this.bridgeGrid) h = this.deckHeight(x, z, h);
    return this.rockGrid ? this.rockHeight(x, z, h) : h;
  }

  // trail rocks are part of the drivable surface: wheels climb over them (a jolt, not a wall)
  rockHeight(x, z, h) {
    const list = this.rockGrid.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (!list) return h;
    for (const r of list) {
      const q = 1 - ((x - r.x) ** 2 + (z - r.z) ** 2) / (r.r * r.r);
      if (q > 0) h = Math.max(h, r.y + r.h * Math.sqrt(q));
    }
    return h;
  }

  // rocky stretches scattered along the trail, so it can't be taken flat out everywhere
  placeTrailRocks() {
    const R = this.route, N = R.length, rnd = mulberry32(((this.map.trailSeed ?? this.map.seed) * 31 + 7) >>> 0);
    const spec = this.map.props.find(p => p.kind === 'rock');
    const base = new THREE.Color(spec ? spec.color : 0x86827a), c = new THREE.Color();
    const near = (list, p, d) => (list || []).some(s => (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < d * d);
    const rocks = [], parts = [], grid = this.rockGrid = new Map();
    const sections = Math.round(N / 50 * (this.map.trailRocks || 1));
    for (let s = 0; s < sections; s++) {
      const ci = Math.floor(((s + 0.2 + rnd() * 0.6) / sections) * N);
      if (ci < 30 || ci > N - 15) continue;   // keep the start line clear
      const count = 6 + Math.floor(rnd() * 7);
      for (let n = 0, tries = 0; n < count && tries < 40; tries++) {
        const i = clamp(ci + Math.round((rnd() * 2 - 1) * 12), 0, N - 1), a = R[i], b = R[(i + 1) % N];
        if (this.bridgeFlag[i]) continue;
        const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, off = (rnd() * 2 - 1) * 4.2;
        const p = { x: a.x - (b.z - a.z) / L * off, z: a.z + (b.x - a.x) / L * off };
        if (near(this.checkpoints, p, 22) || near(this.sites, p, 30) || near(this.mudSpots, p, 16) || near(rocks, p, 2.4)) continue;
        const r = 0.6 + rnd() * 0.6, h = 0.28 + rnd() * 0.32 * (r / 1.2), y = this.groundHeight(p.x, p.z) - 0.04;
        rocks.push({ x: p.x, z: p.z, r, h, y });
        n++;
        // mesh: a lumpy squashed ball, half buried, matching the bump the wheels feel
        const g = rnd() < 0.4 ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 1), pos = g.attributes.position;   // some sharp, some round
        for (let v = 0; v < pos.count; v++) {
          const k = 1 + this.noise.noise2(pos.getX(v) * 1.6 + p.x, pos.getZ(v) * 1.6 + p.z) * 0.12;
          pos.setXYZ(v, pos.getX(v) * k, pos.getY(v) * k, pos.getZ(v) * k);
        }
        g.scale(r, h, r * (0.85 + rnd() * 0.3)).rotateY(rnd() * 6.28).translate(p.x, y, p.z);
        c.copy(base).multiplyScalar(0.8 + rnd() * 0.35);
        parts.push(paintGeom(g, col => col.copy(c)));
      }
    }
    for (const r of rocks) {
      const x0 = Math.floor((r.x - r.r) / 8), x1 = Math.floor((r.x + r.r) / 8), z0 = Math.floor((r.z - r.r) / 8), z1 = Math.floor((r.z + r.r) / 8);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const key = gx * 4096 + gz;
        let arr = grid.get(key); if (!arr) grid.set(key, arr = []);
        arr.push(r);
      }
    }
    this.trailRocks = rocks;
    if (!parts.length) return;
    const geo = mergeGeoms(parts); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, REAL.rock(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true })));
    mesh.castShadow = true; mesh.receiveShadow = true;
    this.add(mesh);
  }

  deckHeight(x, z, h) {
    const segs = this.bridgeGrid.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (!segs) return h;
    const r = this.route, N = r.length, BW = this.bridgeHalfW;
    for (const k of segs) {
      const a = r[k], b = r[(k + 1) % N];
      const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz || 1;
      let t = ((x - a.x) * abx + (z - a.z) * abz) / L2;
      if (t < -0.02 || t > 1.02) continue;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (a.x + abx * t), dz = z - (a.z + abz * t);
      if (dx * dx + dz * dz < BW * BW) {
        const deck = a.h + (b.h - a.h) * t;
        if (deck > h) h = deck;
      }
    }
    return h;
  }

  // Height exactly matching the rendered terrain triangles
  groundHeight(x, z) {
    const fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    let i = Math.floor(fx), j = Math.floor(fz);
    const s = this.seg;
    if (i < 0) i = 0; else if (i > s - 1) i = s - 1;
    if (j < 0) j = 0; else if (j > s - 1) j = s - 1;
    let tx = fx - i, tz = fz - j;
    tx = tx < 0 ? 0 : tx > 1 ? 1 : tx;
    tz = tz < 0 ? 0 : tz > 1 ? 1 : tz;
    const vn = this.vn, H = this.heights, k = j * vn + i;
    if (tx + tz <= 1) return H[k] + (H[k + 1] - H[k]) * tx + (H[k + vn] - H[k]) * tz;
    const h11 = H[k + vn + 1];
    return h11 + (H[k + vn] - h11) * (1 - tx) + (H[k + 1] - h11) * (1 - tz);
  }

  getNormal(x, z, out) {
    const e = this.cell;
    const hl = this.getHeight(x - e, z), hr = this.getHeight(x + e, z);
    const hd = this.getHeight(x, z - e), hu = this.getHeight(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  // ---- Trail planning ----
  // A loop through random waypoints and the map's landmarks, around an off-centre point and with a
  // lumpy, uneven shape. Each leg is found with A* on an 8 m grid whose cost prefers gentle grades,
  // stays out of water and away from the trail already laid, so the path follows the contours like
  // a real track. The result is smoothed (Chaikin + moving average) and resampled every 3 m.
  planTrail() {
    const rnd = this.trailRand = mulberry32(((this.map.trailSeed ?? this.map.seed) * 2654435761) >>> 0);
    const LIM = 345 * WS, wl = this.waterLevel;
    const cx = (rnd() * 2 - 1) * 95 * WS, cz = (rnd() * 2 - 1) * 95 * WS;
    this.trailCenter = { x: cx, z: cz };
    this.sites = typeof planSites === 'function' ? planSites(this, rnd) : [];
    // try a few loop shapes; keep the one that never runs alongside itself and isn't a marathon
    let best = null, bestScore = 1e9;
    for (let attempt = 0; attempt < 8 && bestScore > 0; attempt++) {
      const pts = this.planLoop(mulberry32((this.map.trailSeed ?? this.map.seed) * 7919 + attempt * 104729 + 17), cx, cz, LIM);
      const N = pts.length, len = N * 3;
      let close = 0, wet = 0, hit = 0;
      for (let i = 0; i < N; i += 3) for (let j = i + 30; j < N && j < N - 30 + i; j += 3) if ((pts[j].x - pts[i].x) ** 2 + (pts[j].z - pts[i].z) ** 2 < 20 * 20) close++;
      // bridges: a river crossing is fine, a long run across a lake (over ~75 m) is not
      if (wl !== null) {
        let run = 0;
        for (let i = 0; i <= N; i++) {
          if (i < N && this.groundHeight(pts[i].x, pts[i].z) < wl + 0.2) run++;
          else { wet += Math.max(0, run - 25); run = 0; }
        }
      }
      // trail points inside a landmark's footprint
      for (const s of this.sites) if (!s.onTrail) for (const p of pts) if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < (s.r + 7) ** 2) hit++;
      const score = close * 20 + wet * 8 + hit * 50 + Math.max(0, len - 2300 * WS) / 8 + Math.max(0, 1300 * WS - len) / 8;
      if (score < bestScore) { bestScore = score; best = pts; this.trailScore = { close, wet, hit, len, attempt }; }
    }
    return best;
  }

  planLoop(rnd, cx, cz, LIM) {
    const wl = this.waterLevel;
    const fixed = this.sites.filter(s => s.via).map(s => ({ x: s.via.x, z: s.via.z, fixed: true }));
    // random waypoints on a lobed loop shape
    const K = 7 + Math.floor(rnd() * 4), a0 = rnd() * Math.PI * 2;
    const base = (195 + rnd() * 85) * WS, lobes = 2 + Math.floor(rnd() * 3), lobeAmp = 0.18 + rnd() * 0.3, lobePh = rnd() * 6.283;
    const squash = 0.7 + rnd() * 0.3, tilt = rnd() * Math.PI;
    let wps = [];
    for (let k = 0; k < K; k++) {
      const a = a0 + (k + (rnd() - 0.5) * 0.55) / K * Math.PI * 2;
      const r = base * (1 + lobeAmp * Math.sin(lobes * a + lobePh)) * (0.82 + rnd() * 0.36);
      let ux = Math.cos(a) * r, uz = Math.sin(a) * r * squash;
      const x = cx + ux * Math.cos(tilt) - uz * Math.sin(tilt), z = cz + ux * Math.sin(tilt) + uz * Math.cos(tilt);
      wps.push({ x: clamp(x, -LIM, LIM), z: clamp(z, -LIM, LIM) });
    }
    wps = wps.filter(w => !fixed.some(f => (f.x - w.x) ** 2 + (f.z - w.z) ** 2 < (85 * WS) ** 2));
    // nudge each free waypoint onto the flattest dry ground nearby
    const slopeAt = (x, z) => { const e = 4; return Math.hypot(this.groundHeight(x + e, z) - this.groundHeight(x - e, z), this.groundHeight(x, z + e) - this.groundHeight(x, z - e)) / (2 * e); };
    const badAt = (x, z) => slopeAt(x, z) * 10 + (wl !== null && this.groundHeight(x, z) < wl + 1 ? 50 : 0);
    for (const w of wps) {
      let bx = w.x, bz = w.z, bs = badAt(w.x, w.z);
      for (let t = 0; t < 30; t++) {
        const a = rnd() * 6.283, d = 8 + rnd() * (t < 14 ? 34 : 80), x = clamp(w.x + Math.cos(a) * d, -LIM, LIM), z = clamp(w.z + Math.sin(a) * d, -LIM, LIM);
        const b = badAt(x, z);
        if (b < bs) { bs = b; bx = x; bz = z; }
      }
      w.x = bx; w.z = bz; w.bad = bs;
    }
    // a waypoint that is still in the water (a lake) or on top of a landmark is dropped
    wps = wps.filter(w => w.bad < 50 && !this.sites.some(s => (s.x - w.x) ** 2 + (s.z - w.z) ** 2 < (s.r + 30) ** 2));
    const all = wps.concat(fixed);
    all.sort((p, q) => Math.atan2(p.z - cz, p.x - cx) - Math.atan2(q.z - cz, q.x - cx));
    // start at the flattest free waypoint (the camp goes there)
    let si = 0, sb = 1e9;
    all.forEach((w, i) => { if (!w.fixed && w.bad < sb) { sb = w.bad; si = i; } });
    const order = all.slice(si).concat(all.slice(0, si));
    if (rnd() < 0.5) order.splice(1, order.length - 1, ...order.slice(1).reverse());   // clockwise or not

    // ---- A* over a coarse cost grid ----
    const G = 8, NG = this.size / G, gh = new Float32Array(NG * NG), used = new Uint8Array(NG * NG);
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) gh[j * NG + i] = this.groundHeight(-this.half + (i + 0.5) * G, -this.half + (j + 0.5) * G);
    // distance from the shore (in cells) for every wet cell: a short bridge over a creek is fine,
    // a long one across the middle of a lake is not, so water gets dearer the further out it is
    const shore = new Float32Array(NG * NG);
    if (wl !== null) {
      for (let k = 0; k < NG * NG; k++) shore[k] = gh[k] < wl + 0.6 ? 1e6 : 0;
      for (let pass = 0; pass < 2; pass++) for (let j0 = 0; j0 < NG; j0++) for (let i0 = 0; i0 < NG; i0++) {
        const i = pass ? NG - 1 - i0 : i0, j = pass ? NG - 1 - j0 : j0, k = j * NG + i, s = pass ? 1 : -1;
        if (!shore[k]) continue;
        let m = shore[k];
        if (i + s >= 0 && i + s < NG) m = Math.min(m, shore[k + s] + 1);
        if (j + s >= 0 && j + s < NG) m = Math.min(m, shore[k + s * NG] + 1);
        shore[k] = m;
      }
    }
    // landmark footprints the trail must keep clear of (the arch is meant to be driven through)
    const block = new Uint8Array(NG * NG);
    for (const s of this.sites) {
      if (s.onTrail) continue;
      const rr = s.via ? Math.min(s.r + 12, Math.hypot(s.via.x - s.x, s.via.z - s.z) - 8) : s.r + 10;
      for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
        const x = -this.half + (i + 0.5) * G, z = -this.half + (j + 0.5) * G;
        if ((x - s.x) ** 2 + (z - s.z) ** 2 < (rr + G * 0.5) ** 2) block[j * NG + i] = 1;
      }
    }
    const cellOf = (x, z) => clamp(Math.floor((z + this.half) / G), 0, NG - 1) * NG + clamp(Math.floor((x + this.half) / G), 0, NG - 1);
    const lava = this.map.water && this.map.water.lava;
    const g = new Float32Array(NG * NG), from = new Int32Array(NG * NG), closed = new Uint8Array(NG * NG);
    const heap = [], push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    const leg = (A, B) => {
      const s0 = cellOf(A.x, A.z), t0 = cellOf(B.x, B.z), ti = t0 % NG, tj = (t0 / NG) | 0;
      g.fill(1e30); closed.fill(0); heap.length = 0;
      g[s0] = 0; from[s0] = -1; push(s0, 0);
      while (heap.length) {
        const [, k] = pop();
        if (closed[k]) continue;
        closed[k] = 1;
        if (k === t0) break;
        const i = k % NG, j = (k / NG) | 0;
        for (const [di, dj] of DIRS) {
          const ni = i + di, nj = j + dj;
          if (ni < 2 || nj < 2 || ni >= NG - 2 || nj >= NG - 2) continue;
          const nk = nj * NG + ni;
          if (closed[nk]) continue;
          const L = di && dj ? G * 1.4142 : G, grade = Math.abs(gh[nk] - gh[k]) / L;
          const x = -this.half + (ni + 0.5) * G, z = -this.half + (nj + 0.5) * G;
          let c = 1 + 28 * grade * grade + (grade > 0.2 ? (grade - 0.2) * 70 : 0);
          if (wl !== null && gh[nk] < wl + 0.6) c += (lava ? 70 : 26) + 30 * Math.max(0, shore[nk] - 1);
          if (block[nk]) c += 400;
          if (Math.max(Math.abs(x), Math.abs(z)) > LIM) c += 30;
          if (used[nk]) {
            const da = (x - A.x) ** 2 + (z - A.z) ** 2, db = (x - B.x) ** 2 + (z - B.z) ** 2;
            if (da > 24 * 24 && db > 24 * 24) c += 14;
          }
          const ng = g[k] + L * c;
          if (ng < g[nk]) {
            g[nk] = ng; from[nk] = k;
            const hi = Math.abs(ni - ti), hj = Math.abs(nj - tj);
            push(nk, ng + G * (Math.max(hi, hj) + 0.4142 * Math.min(hi, hj)));
          }
        }
      }
      const cells = [];
      for (let k = t0; k !== -1 && cells.length < NG * NG; k = from[k]) cells.push(k);
      cells.reverse();
      const out = [{ x: A.x, z: A.z }];
      for (let c = 1; c < cells.length - 1; c++) out.push({ x: -this.half + (cells[c] % NG + 0.5) * G, z: -this.half + (((cells[c] / NG) | 0) + 0.5) * G });
      // mark the corridor as used so later legs keep their distance
      for (const k of cells) { const i = k % NG, j = (k / NG) | 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < NG && jj < NG) used[jj * NG + ii] = 1; } }
      return out;
    };
    let poly = [];
    for (let k = 0; k < order.length; k++) poly = poly.concat(leg(order[k], order[(k + 1) % order.length]));
    // ---- smooth: Chaikin corner cutting, resample every 3 m, then a moving average ----
    for (let it = 0; it < 3; it++) {
      const q = [], M = poly.length;
      for (let i = 0; i < M; i++) {
        const a = poly[i], b = poly[(i + 1) % M];
        q.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
      }
      poly = q;
    }
    const resample = (src, step) => {
      const out = [], M = src.length;
      let carry = 0;
      for (let i = 0; i < M; i++) {
        const a = src[i], b = src[(i + 1) % M], L = Math.hypot(b.x - a.x, b.z - a.z);
        let t = carry;
        while (t < L) { out.push({ x: a.x + (b.x - a.x) * t / L, z: a.z + (b.z - a.z) * t / L, h: 0 }); t += step; }
        carry = t - L;
      }
      return out;
    };
    let pts = resample(poly, 3);
    for (let pass = 0; pass < 2; pass++) {
      const M = pts.length, R = 5;
      pts = pts.map((_, i) => {
        let sx = 0, sz = 0;
        for (let k = -R; k <= R; k++) { const q = pts[(i + k + M) % M]; sx += q.x; sz += q.z; }
        return { x: sx / (2 * R + 1), z: sz / (2 * R + 1), h: 0 };
      });
    }
    pts = resample(pts, 3);
    // cut hairpins: where the trail runs out and doubles back beside itself, join the two lanes at
    // their neck so it never drives down a parallel road (or across a doubled bridge)
    for (let guard = 0; guard < 6; guard++) {
      const M = pts.length;
      let cut = null;
      for (let i = 0; i < M && !cut; i += 2) for (let s = 24; s <= 110; s += 2) {
        const j = (i + s) % M;
        if ((pts[j].x - pts[i].x) ** 2 + (pts[j].z - pts[i].z) ** 2 < 15 * 15) { cut = [i, s]; }
      }
      if (!cut) break;
      // widen the cut to the last pair that is still close, so the whole spur goes
      let [i, s] = cut;
      while (s + 2 < M / 3) {
        const j = (i + s + 2) % M, ii = (i - 1 + M) % M;
        if ((pts[j].x - pts[ii].x) ** 2 + (pts[j].z - pts[ii].z) ** 2 < 15 * 15) { i = ii; s += 3; } else break;
      }
      const keep = [];
      for (let k = 0; k < M; k++) { const d = (k - i + M) % M; if (d === 0 || d >= s) keep.push(pts[k]); }
      pts = keep;
    }
    // re-smooth the joins
    for (let pass = 0; pass < 2; pass++) {
      const M = pts.length, R = 4;
      pts = pts.map((_, i) => {
        let sx = 0, sz = 0;
        for (let k = -R; k <= R; k++) { const q = pts[(i + k + M) % M]; sx += q.x; sz += q.z; }
        return { x: sx / (2 * R + 1), z: sz / (2 * R + 1), h: 0 };
      });
    }
    return resample(pts, 3);
  }

  generateRoute() {
    const pts = this.planTrail();
    const N = pts.length, wl = this.waterLevel;
    let hs = pts.map(p => this.getHeight(p.x, p.z));
    if (wl !== null) hs = hs.map(h => Math.max(h, wl + 1.2));
    for (let pass = 0; pass < 4; pass++) {
      const out = new Array(N), R = 9;
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += hs[(i + k + N) % N];
        out[i] = s / (2 * R + 1);
      }
      hs = out;
    }
    // relax the profile until no stretch is steeper than MAX_GRADE (turns cliffs into ramps/cuttings)
    const MAX_GRADE = 0.17;
    const seg = pts.map((p, i) => { const q = pts[(i + 1) % N]; return Math.hypot(q.x - p.x, q.z - p.z); });
    for (let it = 0; it < 5000; it++) {
      let worst = 0;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N, lim = MAX_GRADE * seg[i], d = hs[j] - hs[i];
        const ex = Math.abs(d) - lim;
        if (ex > 0) {
          const s = Math.sign(d) * ex * 0.5;
          hs[i] += s; hs[j] -= s;
          worst = Math.max(worst, ex);
        }
      }
      if (worst < 0.01) break;
    }
    if (wl !== null) hs = hs.map(h => Math.max(h, wl + 1.2));
    pts.forEach((p, i) => { p.h = hs[i]; });
    this.route = pts;
    // bridges: wherever the trail would otherwise be a tall embankment or run through water
    const raw = new Uint8Array(N), flag = this.bridgeFlag = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const g = this.getHeight(pts[i].x, pts[i].z);
      if (hs[i] - g > (this.map.bridgeGap || 5) || (wl !== null && g < wl + 0.2)) raw[i] = 1;
    }
    this.bridges = [];
    const start = raw.indexOf(0);
    if (start >= 0) {
      for (let s = 0; s < N; s++) {
        const i = (start + s) % N;
        if (!raw[i] || raw[(i - 1 + N) % N]) continue;
        let len = 0;
        while (raw[(i + len) % N] && len < N) len++;
        if (len < 5) continue;
        const i0 = i - 2, n = len + 4;   // run onto solid ground at both ends
        for (let k = 0; k < n; k++) flag[(i0 + k + N) % N] = 1;
        this.bridges.push({ i0: (i0 + N) % N, n });
      }
    }
    // keep it special: at most 6 bridges per map, the longest ones
    if (this.bridges.length > 6) {
      this.bridges.sort((a, b) => b.n - a.n).length = 6;
      flag.fill(0);
      for (const b of this.bridges) for (let k = 0; k < b.n; k++) flag[(b.i0 + k) % N] = 1;
    }
    // checkpoints spaced along arc length
    const cum = [0];
    for (let i = 1; i <= N; i++) {
      const a = pts[i - 1], b = pts[i % N];
      cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.routeLength = cum[N];
    const NC = 10;
    this.checkpoints = [];
    let idx = 0;
    for (let c = 0; c < NC; c++) {
      const target = (c / NC) * this.routeLength;
      while (idx < N - 1 && cum[idx + 1] < target) idx++;
      const p = pts[idx], nx = pts[(idx + 3) % N], pv = pts[(idx - 3 + N) % N];
      const dx = nx.x - pv.x, dz = nx.z - pv.z, l = Math.hypot(dx, dz) || 1;
      this.checkpoints.push({ x: p.x, z: p.z, y: p.h, dir: { x: dx / l, z: dz / l } });
    }
  }

  carveRoad() {
    const vn = this.vn, H = this.heights, cell = this.cell, half = this.half, seg = this.seg;
    const roadW = 5, R = 17;
    const dist = this.roadDist = new Float32Array(vn * vn).fill(1e9);
    const target = new Float32Array(vn * vn);
    const r = this.route, N = r.length, BF = this.bridgeFlag;
    const onBridge = this.underBridge = new Uint8Array(vn * vn);
    for (let k = 0; k < N; k++) {
      const a = r[k], b = r[(k + 1) % N];
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - R + half) / cell));
      const i1 = Math.min(seg, Math.ceil((Math.max(a.x, b.x) + R + half) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - R + half) / cell));
      const j1 = Math.min(seg, Math.ceil((Math.max(a.z, b.z) + R + half) / cell));
      const abx = b.x - a.x, abz = b.z - a.z, L2 = abx * abx + abz * abz || 1;
      for (let j = j0; j <= j1; j++) {
        const pz = -half + j * cell;
        for (let i = i0; i <= i1; i++) {
          const px = -half + i * cell;
          let t = ((px - a.x) * abx + (pz - a.z) * abz) / L2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = px - (a.x + abx * t), dz = pz - (a.z + abz * t);
          const d = Math.sqrt(dx * dx + dz * dz), idx = j * vn + i;
          if (d < dist[idx]) { dist[idx] = d; target[idx] = a.h + (b.h - a.h) * t; onBridge[idx] = BF[k] & BF[(k + 1) % N]; }
        }
      }
    }
    for (let i = 0; i < H.length; i++) {
      const d = dist[i];
      if (d >= R) continue;
      // under a bridge: leave the ground (or river) alone, only trim anything poking through the deck
      if (onBridge[i]) { if (d < 6) H[i] = Math.min(H[i], target[i] - 1.3 * (1 - smoothstep(4, 6, d))); }
      else H[i] = lerp(H[i], target[i], 1 - smoothstep(roadW, R, d));
    }
  }

  // Bog patches: a few across the trail plus noise-driven ones off-road. mud[] is 0..1 per vertex.
  placeMud() {
    const vn = this.vn, H = this.heights, cell = this.cell, half = this.half, n = this.noise, wl = this.waterLevel;
    const mud = this.mud = new Float32Array(vn * vn);
    const R = this.route, N = R.length, cps = this.checkpoints;
    // trail patches between the gates (not at the start)
    const spots = [0.15, 0.38, 0.62, 0.86].map((f, i) => {
      let pi = Math.floor(f * N) % N;
      const nearSite = k => (this.sites || []).some(s => (s.x - R[k].x) ** 2 + (s.z - R[k].z) ** 2 < 40 * 40);
      for (let s = 0; s < N && (this.bridgeFlag[pi] || nearSite(pi)); s++) pi = (pi + 1) % N;   // never under a bridge or at a landmark
      const p = R[pi];
      return { x: p.x, z: p.z, r: 11 + ((this.map.seed * 7 + i * 13) % 6), depth: 0.85 };
    });
    this.mudSpots = spots;
    const hAt = (i, j) => H[clamp(j, 0, this.seg) * vn + clamp(i, 0, this.seg)];
    for (let j = 0; j < vn; j++) {
      for (let i = 0; i < vn; i++) {
        const k = j * vn + i, x = -half + i * cell, z = -half + j * cell;
        // off-road bogs on flat-ish ground
        let m = smoothstep(0.34, 0.55, n.fbm(x * 0.011 + 71, z * 0.011 - 33, 2));
        if (m > 0) {
          const sx = hAt(i - 1, j) - hAt(i + 1, j), sz = hAt(i, j - 1) - hAt(i, j + 1);
          m *= 1 - smoothstep(0.3, 0.6, Math.hypot(sx, sz) / (2 * cell));
          if (wl !== null && H[k] < wl + 0.3) m = 0;
          m *= smoothstep(4, 14, this.roadDist[k]);
        }
        for (const sp of spots) {
          const d = Math.hypot(x - sp.x, z - sp.z);
          if (d < sp.r) m = Math.max(m, sp.depth * (1 - smoothstep(sp.r * 0.55, sp.r, d)));
        }
        // keep gates, outposts and the start clear
        for (const c of cps) { const d2 = (x - c.x) ** 2 + (z - c.z) ** 2; if (d2 < 900) { m *= smoothstep(18, 30, Math.sqrt(d2)); } }
        if (m > 0.01) { mud[k] = m; H[k] -= m * 0.22; }
      }
    }
  }

  mudAt(x, z) {
    const fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    const i = clamp(Math.floor(fx), 0, this.seg - 1), j = clamp(Math.floor(fz), 0, this.seg - 1);
    const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1), vn = this.vn, M = this.mud;
    const a = M[j * vn + i], b = M[j * vn + i + 1], c = M[(j + 1) * vn + i], d = M[(j + 1) * vn + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  roadDistance(x, z) {
    const i = clamp(Math.round((x + this.half) / this.cell), 0, this.seg);
    const j = clamp(Math.round((z + this.half) / this.cell), 0, this.seg);
    return this.roadDist[j * this.vn + i];
  }

  buildMesh() {
    const vn = this.vn, H = this.heights, cell = this.cell, half = this.half, map = this.map, n = this.noise;
    const count = vn * vn;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const P = {};
    for (const k in map.palette) P[k] = new THREE.Color(map.palette[k]);
    const c = new THREE.Color(), mudC = new THREE.Color();
    const wl = this.waterLevel;
    const hAt = (i, j) => H[clamp(j, 0, this.seg) * vn + clamp(i, 0, this.seg)];
    this.colors = col;
    for (let j = 0; j < vn; j++) {
      for (let i = 0; i < vn; i++) {
        const k = j * vn + i, x = -half + i * cell, z = -half + j * cell, h = H[k];
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        let nx = hAt(i - 1, j) - hAt(i + 1, j), ny = 2 * cell, nz = hAt(i, j - 1) - hAt(i, j + 1);
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        nor[k * 3] = nx; nor[k * 3 + 1] = ny; nor[k * 3 + 2] = nz;
        uv[k * 2] = x / 7; uv[k * 2 + 1] = z / 7;
        const slope = 1 - ny;
        map.color(c, h, slope, x, z, n, P, wl);
        // road surface
        const rd = this.roadDist[k];
        if (rd < 8 && !this.underBridge[k]) {
          const w = 1 - smoothstep(3.2, 7.5, rd);
          const rv = n.noise2(x * 0.15, z * 0.15) * 0.08;
          c.lerp(P.road, w * (0.82 + rv));
        }
        // bog patches: dark, wet-looking mud (or slush / soft sand / ash per biome)
        const md = this.mud[k];
        if (md > 0.01) {
          mudC.set(map.mud.color);
          const rv = n.noise2(x * 0.3, z * 0.3) * 0.12;
          c.lerp(mudC, smoothstep(0, 0.3, md) * 0.92).multiplyScalar(1 + rv);
        }
        // cheap ambient occlusion from local concavity
        const avg = (hAt(i - 3, j) + hAt(i + 3, j) + hAt(i, j - 3) + hAt(i, j + 3)) * 0.25;
        const ao = clamp(1 + (h - avg) * 0.05, 0.72, 1.12);
        c.multiplyScalar(ao);
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
    }
    const tex = getDetailTextures();
    const mat = this.groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0,
      map: tex.detail, normalMap: tex.normal, normalScale: new THREE.Vector2(0.9, 0.9),
    });
    // Painterly ground: big soft patches of lighter / warmer and darker / cooler colour, finer grain toned down
    const U = this.lookU = { uPaint: { value: 1 } };
    mat.onBeforeCompile = sh => {
      sh.uniforms.uPaint = U.uPaint;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform float uPaint;')
        .replace('#include <map_fragment>', `
          vec3 grain = texture2D(map, vMapUv).rgb;
          float m1 = texture2D(map, vWP.xz * 0.0037).r, m2 = texture2D(map, vWP.xz * 0.016 + 0.37).r;
          float mac = clamp((m1 * 0.6 + m2 * 0.4 - 0.74) * 4.0, -1.0, 1.0);
          vec3 paint = (1.0 + mac * 0.17) * mix(vec3(0.95, 0.99, 1.07), vec3(1.07, 1.02, 0.88), mac * 0.5 + 0.5);
          diffuseColor.rgb *= mix(grain, paint * mix(vec3(1.0), grain / 0.76, 0.3), uPaint);`);
      REAL.surface(sh, true);
    };
    // Split the terrain into 64x64-cell tiles that share one vertex buffer, so tiles
    // outside the camera view are skipped instead of drawing the whole map every frame.
    const aPos = new THREE.BufferAttribute(pos, 3), aNor = new THREE.BufferAttribute(nor, 3);
    const aCol = new THREE.BufferAttribute(col, 3), aUv = new THREE.BufferAttribute(uv, 2);
    const T = 64, tiles = this.seg / T;
    this.tileMeshes = [];
    for (let tj = 0; tj < tiles; tj++) {
      for (let ti = 0; ti < tiles; ti++) {
        const idx = new Uint32Array(T * T * 6);
        let o = 0, hMin = Infinity, hMax = -Infinity;
        for (let j = tj * T; j <= (tj + 1) * T; j++) {
          for (let i = ti * T; i <= (ti + 1) * T; i++) {
            const h = H[j * vn + i]; if (h < hMin) hMin = h; if (h > hMax) hMax = h;
            if (i === (ti + 1) * T || j === (tj + 1) * T) continue;
            const a = j * vn + i, b = a + 1, cc = a + vn, d = cc + 1;
            idx[o++] = a; idx[o++] = cc; idx[o++] = b;
            idx[o++] = b; idx[o++] = cc; idx[o++] = d;
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', aPos); geo.setAttribute('normal', aNor);
        geo.setAttribute('color', aCol); geo.setAttribute('uv', aUv);
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        const x0 = -half + ti * T * cell, z0 = -half + tj * T * cell;
        geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, hMin, z0), new THREE.Vector3(x0 + T * cell, hMax, z0 + T * cell));
        geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        this.tileMeshes.push(mesh);
        this.add(mesh);
      }
    }
  }

  buildWater() {
    if (this.waterLevel === null) return;
    const tex = getDetailTextures();
    const geo = new THREE.PlaneGeometry(this.size, this.size, 1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: this.map.water.color, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.86,
      normalMap: tex.waterNormal, normalScale: new THREE.Vector2(0.25, 0.25),
    });
    if (this.map.water.lava) {
      // glowing, opaque lava instead of water
      Object.assign(mat, { transparent: false, opacity: 1, roughness: 0.7, metalness: 0, emissiveIntensity: 1.8 });
      mat.emissive.set(this.map.water.emissive);
      mat.normalScale.set(1, 1);
    } else REAL.water(mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = this.waterLevel;
    m.receiveShadow = true;
    this.water = m;
    this.add(m);
  }

  add(obj) { this.scene.add(obj); this.meshes.push(obj); }

  // Plank / steel bridges along the flagged stretches of trail, plus railings you can bump into
  buildBridges() {
    if (!this.bridges.length) return;
    const r = this.route, N = r.length, BW = this.bridgeHalfW = 4.2;
    const steel = ['dunes', 'canyon', 'frost', 'moon', 'ash'].includes(this.map.id) ||
      (this.map.random && ['dunes', 'canyon', 'frost'].includes(this.map.style));
    const deckParts = [], frameParts = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
    const sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const box = (list, w, h, d, x, y, z, yaw, pitch) => {
      const g = new THREE.BoxGeometry(w, h, d);
      e.set(pitch, yaw, 0); q.setFromEuler(e); p.set(x, y, z);
      g.applyMatrix4(m4.compose(p, q, sc));
      list.push(g);
    };
    const grid = this.bridgeGrid = new Map();
    for (const br of this.bridges) {
      for (let s = 0; s < br.n - 1; s++) {
        const k = (br.i0 + s) % N, a = r[k], b = r[(k + 1) % N];
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), dh = b.h - a.h;
        const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dh, L);
        const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, mh = (a.h + b.h) / 2;
        const sx = Math.cos(yaw), sz = -Math.sin(yaw);   // sideways unit vector
        // deck planks + edge beams + hand rails
        box(deckParts, BW * 2, 0.3, L + 0.08, mx, mh - 0.15, mz, yaw, pitch);
        for (const sd of [-1, 1]) {
          const ox = sx * sd * (BW - 0.1), oz = sz * sd * (BW - 0.1);
          box(frameParts, 0.25, 0.55, L + 0.1, mx + ox, mh - 0.38, mz + oz, yaw, pitch);
          box(frameParts, 0.12, 0.12, L + 0.1, mx + ox, mh + 1.0, mz + oz, yaw, pitch);
          box(frameParts, 0.08, 0.08, L + 0.1, mx + ox, mh + 0.55, mz + oz, yaw, pitch);
          // posts
          box(frameParts, 0.16, 1.05, 0.16, a.x + ox, a.h + 0.5, a.z + oz, yaw, 0);
          // collision along the rail, one bump circle per metre
          const steps = Math.ceil(L);
          for (let t = 0; t < steps; t++) {
            const f = t / steps, y = a.h + dh * f;
            this.addObstacle({ x: a.x + dx * f + sx * sd * (BW + 0.15), z: a.z + dz * f + sz * sd * (BW + 0.15), r: 0.3, top: y + 1.1, base: y - 0.6 });
          }
        }
        // support piers where the ground drops away
        if (s % 3 === 1) {
          const g = this.groundHeight(a.x, a.z), wl = this.waterLevel;
          const foot = Math.min(g, wl !== null ? wl : g) - 1;
          const hgt = a.h - 0.5 - foot;
          if (hgt > 0.8) {
            for (const sd of [-1, 1]) {
              if (steel) box(frameParts, 0.5, hgt, 0.5, a.x + sx * sd * (BW - 0.6), foot + hgt / 2, a.z + sz * sd * (BW - 0.6), yaw, 0);
              else {
                const cyl = new THREE.CylinderGeometry(0.28, 0.34, hgt, 8);
                cyl.translate(a.x + sx * sd * (BW - 0.6), foot + hgt / 2, a.z + sz * sd * (BW - 0.6));
                frameParts.push(cyl);
              }
            }
            box(frameParts, BW * 2 - 0.6, 0.35, 0.35, a.x, a.h - 0.65, a.z, yaw, 0);
            if (hgt > 4) box(frameParts, BW * 2 - 0.6, 0.25, 0.25, a.x, a.h - 0.5 - hgt * 0.5, a.z, yaw, 0);
          }
        }
        // spatial lookup used by getHeight
        const x0 = Math.floor((Math.min(a.x, b.x) - BW) / 8), x1 = Math.floor((Math.max(a.x, b.x) + BW) / 8);
        const z0 = Math.floor((Math.min(a.z, b.z) - BW) / 8), z1 = Math.floor((Math.max(a.z, b.z) + BW) / 8);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const key = gx * 4096 + gz;
          let arr = grid.get(key); if (!arr) grid.set(key, arr = []);
          arr.push(k);
        }
      }
      const end = r[(br.i0 + br.n - 1) % N], prev = r[(br.i0 + br.n - 2) % N];
      const yaw = Math.atan2(end.x - prev.x, end.z - prev.z), sx = Math.cos(yaw), sz = -Math.sin(yaw);
      for (const sd of [-1, 1]) box(frameParts, 0.16, 1.05, 0.16, end.x + sx * sd * (BW - 0.1), end.h + 0.5, end.z + sz * sd * (BW - 0.1), yaw, 0);
    }
    const tex = getDetailTextures();
    const deckMat = new THREE.MeshStandardMaterial({ color: steel ? 0xb0aaa2 : 0xc08a58, roughness: 0.9, map: deckTexture(steel) });
    const frameMat = new THREE.MeshStandardMaterial({ color: steel ? 0xb8452c : 0x5a3c24, roughness: steel ? 0.55 : 0.95, metalness: steel ? 0.4 : 0 });
    for (const [parts, mat] of [[deckParts, deckMat], [frameParts, frameMat]]) {
      const geo = mergeGeoms(parts); geo.deleteAttribute('color');
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.add(mesh);
    }
  }

  addObstacle(o) {
    const key = Math.floor(o.x / 16) * 4096 + Math.floor(o.z / 16);
    let arr = this.obstacles.get(key);
    if (!arr) { arr = []; this.obstacles.set(key, arr); }
    arr.push(o);
  }

  forEachObstacle(x, z, cb) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const arr = this.obstacles.get((cx + a) * 4096 + cz + b);
      if (arr) for (const o of arr) cb(o);
    }
  }

  scatterProps() {
    const rnd = this.rand, n = this.noise, wl = this.waterLevel;
    const nrm = new THREE.Vector3();
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const e = new THREE.Euler(), col = new THREE.Color();
    const qmul = this.propMul, CH = 128, nCh = Math.ceil(this.size / CH);
    this.propMats = [];
    // every map's plain boulders also come as sharp shards and blocky slabs
    const specs = this.map.props.flatMap(s => s.kind !== 'rock' || s.shape ? [s] : [s,
      { ...s, shape: 'sharp', count: Math.round(s.count * 0.4), scale: [s.scale[0] * 0.7, s.scale[1] * 0.75] },
      { ...s, shape: 'slab', count: Math.round(s.count * 0.3) }]);
    for (const spec of specs) {
      const proto = PropLib.build(spec);
      const count = Math.round(spec.count * qmul * WS * WS);   // same density over the bigger area
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
      if (spec.kind === 'rock') REAL.rock(mat); else REAL.foliage(mat);
      this.propMats.push(mat);
      // instances are grouped into 128 m chunks so off-screen / far-away ones can be skipped
      const buckets = new Map();
      let placed = 0, tries = 0;
      const lim = this.half - 40;
      while (placed < count && tries < count * 10) {
        tries++;
        const x = (rnd() * 2 - 1) * lim, z = (rnd() * 2 - 1) * lim;
        if (this.roadDistance(x, z) < (spec.avoidRoad || 0)) continue;
        if (this.keepOut && this.keepOut.some(k => (k.x - x) ** 2 + (k.z - z) ** 2 < k.r * k.r)) continue;
        if (spec.cluster !== undefined && n.fbm(x * 0.007 + 100, z * 0.007 - 50, 2) < spec.cluster) continue;
        const h = this.getHeight(x, z);
        if (wl !== null && h < wl + 0.8) continue;
        this.getNormal(x, z, nrm);
        if (1 - nrm.y > (spec.maxSlope ?? 0.4)) continue;
        const sc = lerp(spec.scale[0], spec.scale[1], Math.pow(rnd(), 1.6));
        const tilt = spec.kind === 'rock' ? (spec.shape === 'spire' ? 0.12 : 0.4) : 0.08;
        e.set((rnd() - 0.5) * tilt, rnd() * Math.PI * 2, (rnd() - 0.5) * tilt);
        q.setFromEuler(e);
        p.set(x, h - (spec.kind === 'rock' ? 0.15 * sc : 0.05), z);
        s.set(sc, sc * (spec.kind === 'rock' ? 0.8 + rnd() * 0.5 : 0.9 + rnd() * 0.2), sc);
        m4.compose(p, q, s);
        const v = 0.85 + rnd() * 0.3;
        const key = clamp(Math.floor((x + this.half) / CH), 0, nCh - 1) * nCh + clamp(Math.floor((z + this.half) / CH), 0, nCh - 1);
        let bk = buckets.get(key);
        if (!bk) { bk = []; buckets.set(key, bk); }
        bk.push(m4.clone(), v);
        placed++;
        if (spec.collide && proto.r > 0) {
          const r = proto.rockScale ? proto.r * sc * 0.95 : proto.r * Math.max(1, sc * 0.9);
          if (!proto.rockScale || sc > 0.9) this.addObstacle({ x, z, r, top: h + proto.top * s.y, base: h });
        }
      }
      for (const [key, bk] of buckets) {
        const n2 = bk.length / 2;
        const mesh = new THREE.InstancedMesh(proto.geom, mat, n2);
        mesh.castShadow = spec.kind !== 'shrub';
        mesh.receiveShadow = true;
        for (let k = 0; k < n2; k++) {
          const g = bk[k * 2 + 1];
          mesh.setMatrixAt(k, bk[k * 2]);
          mesh.setColorAt(k, col.setRGB(g, g, g));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        const cx = -this.half + (Math.floor(key / nCh) + 0.5) * CH, cz = -this.half + (key % nCh + 0.5) * CH;
        this.propChunks.push({ mesh, cx, cz });
        this.add(mesh);
      }
    }
  }

  buildMinimap() {
    const S = 256, c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d'), img = ctx.createImageData(S, S);
    const nrm = new THREE.Vector3(), L = new THREE.Vector3(-0.5, 0.8, -0.4).normalize();
    const wl = this.waterLevel, wc = this.map.water ? new THREE.Color(this.map.water.color) : null;
    const toS = v => Math.round(Math.pow(clamp(v, 0, 1), 1 / 2.2) * 255);
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = -this.half + (px + 0.5) * (this.size / S), z = -this.half + (py + 0.5) * (this.size / S);
        const i = clamp(Math.round((x + this.half) / this.cell), 0, this.seg);
        const j = clamp(Math.round((z + this.half) / this.cell), 0, this.seg);
        const k = j * this.vn + i;
        let r = this.colors[k * 3], g = this.colors[k * 3 + 1], b = this.colors[k * 3 + 2];
        this.getNormal(x, z, nrm);
        const sh = 0.55 + Math.max(0, nrm.dot(L)) * 0.7;
        r *= sh; g *= sh; b *= sh;
        if (wl !== null && this.heights[k] < wl) { r = wc.r * 1.4; g = wc.g * 1.4; b = wc.b * 1.6; }
        const o = (py * S + px) * 4;
        img.data[o] = toS(r * 1.3); img.data[o + 1] = toS(g * 1.3); img.data[o + 2] = toS(b * 1.3); img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // route line
    ctx.beginPath();
    this.route.forEach((p, i) => {
      const x = (p.x + this.half) / this.size * S, y = (p.z + this.half) / this.size * S;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(60,40,24,0.55)'; ctx.lineWidth = 3.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,236,196,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
    // landmarks
    for (const st of this.sites || []) {
      if (!st.built) continue;
      const x = (st.x + this.half) / this.size * S, y = (st.z + this.half) / this.size * S;
      ctx.fillStyle = 'rgba(255,246,228,0.95)'; ctx.strokeStyle = 'rgba(60,40,20,0.8)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    return c;
  }

  update(time, camPos, carPos) {
    REAL.U.uTime.value = time;
    if (this.grass && camPos) this.grass.update(time, camPos, carPos || camPos);
    if (this.flowers && camPos) this.flowers.update(time, camPos, carPos || camPos);
    if (this.fire) {
      // flickering campfire
      const f = 1 + Math.sin(time * 13) * 0.08 + Math.sin(time * 23.7) * 0.06;
      this.fire.outer.scale.set(1, f, 1); this.fire.inner.scale.set(1, 2 - f, 1);
      this.fire.outer.rotation.y = time * 0.7;
      if (this.fire.light) this.fire.light.intensity = this.fireBase * (0.85 + Math.sin(time * 17) * 0.1 + Math.sin(time * 7.3) * 0.05);
    }
    if (this.spinners) for (const s of this.spinners) s.mesh.rotation[s.axis || 'z'] = time * s.speed + (s.phase || 0);
    if (this.blinkMat) this.blinkMat.emissiveIntensity = (time % 1.6) < 0.5 ? 3 : 0.15;
    // hide prop chunks beyond the draw distance (mostly lost in the haze anyway)
    if (camPos) {
      const lim = this.propDist + 91; // plus the chunk half-diagonal
      for (const c of this.propChunks) {
        const dx = c.cx - camPos.x, dz = c.cz - camPos.z;
        c.mesh.visible = dx * dx + dz * dz < lim * lim;
      }
    }
    if (this.water) {
      const t = this.water.material.normalMap;
      t.offset.set(time * 0.004, time * 0.0025);
    }
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      if (m.dispose) m.dispose();
    }
    this.meshes = [];
    if (this.grass) this.grass.dispose();
    if (this.fire && this.fire.light) { this.scene.remove(this.fire.light); this.fire.light.dispose(); }
  }
}
