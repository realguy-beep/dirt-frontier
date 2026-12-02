'use strict';
// ---------- Procedural textures, sky, particles, tyre tracks, weather ----------

const TEX = {};
function getDetailTextures() {
  if (TEX.detail) return TEX;
  const S = 256, rnd = mulberry32(99);
  const h = new Float32Array(S * S);
  const layers = [[4, 0.35], [8, 0.25], [16, 0.18], [32, 0.12], [64, 0.1]];
  for (const [L, amp] of layers) {
    const g = new Float32Array(L * L);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < S; y++) {
      const fy = y / S * L, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < S; x++) {
        const fx = x / S * L, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
        const x0 = ix % L, x1 = (ix + 1) % L, y0 = iy % L, y1 = (iy + 1) % L;
        const a = g[y0 * L + x0], b = g[y0 * L + x1], c = g[y1 * L + x0], d = g[y1 * L + x1];
        h[y * S + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
      }
    }
  }
  for (let i = 0; i < h.length; i++) h[i] += (rnd() - 0.5) * 0.08;
  let mn = 1e9, mx = -1e9;
  for (const v of h) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
  for (let i = 0; i < h.length; i++) h[i] = (h[i] - mn) / (mx - mn);

  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cd = mk(), cn = mk();
  const dctx = cd.getContext('2d'), nctx = cn.getContext('2d');
  const di = dctx.createImageData(S, S), ni = nctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x, v = h[i];
      const g = Math.min(255, Math.round((0.74 + v * 0.3) * 255));
      di.data[i * 4] = g; di.data[i * 4 + 1] = g; di.data[i * 4 + 2] = g; di.data[i * 4 + 3] = 255;
      const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
      const dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
      let nx = -dx * 5, ny = -dy * 5, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      ni.data[i * 4] = (nx * 0.5 + 0.5) * 255; ni.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      ni.data[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; ni.data[i * 4 + 3] = 255;
    }
  }
  dctx.putImageData(di, 0, 0); nctx.putImageData(ni, 0, 0);
  TEX.detail = new THREE.CanvasTexture(cd);
  TEX.detail.colorSpace = THREE.SRGBColorSpace;
  TEX.normal = new THREE.CanvasTexture(cn);
  TEX.waterNormal = new THREE.CanvasTexture(cn);
  for (const t of [TEX.detail, TEX.normal, TEX.waterNormal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  TEX.waterNormal.repeat.set(70, 70);
  return TEX;
}

// ---------- Sky dome ----------
class Sky {
  constructor() {
    this.uniforms = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() },
      stars: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor; uniform float stars;
        varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 col = y > 0.0 ? mix(horizon, top, pow(min(y * 1.35, 1.0), 0.6)) : mix(horizon, bottom, smoothstep(0.0, -0.25, y));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (smoothstep(0.9990, 0.9995, sd) * 18.0 + pow(sd, 90.0) * 0.7 + pow(sd, 6.0) * 0.16);
          if (stars > 0.0) {
            vec3 p = floor(d * 380.0);
            float h = hash(p);
            float s = step(0.9972, h) * smoothstep(0.02, 0.3, y) * (0.4 + 0.6 * hash(p + 1.7));
            col += vec3(0.9, 0.95, 1.0) * s * stars * 2.5;
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }
  set(env) {
    const u = this.uniforms;
    u.top.value.set(env.skyTop); u.horizon.value.set(env.skyHorizon); u.bottom.value.set(env.skyBottom);
    u.sunDir.value.set(...env.sunDir).normalize();
    u.sunColor.value.set(env.sunColor);
    u.stars.value = env.stars || 0;
  }
}

// ---------- Soft particle system (dust, snow powder, water spray, exhaust) ----------
class ParticleSystem {
  constructor(scene, max = 2500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    geo.setAttribute('aAlpha', this.aAlpha);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 400 }, uLight: { value: 1 } },
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        uniform float uScale;
        varying float vAlpha; varying vec3 vColor;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aAlpha <= 0.0 ? 0.0 : min(aSize * uScale / max(-mv.z, 0.5), 400.0);
          vAlpha = aAlpha; vColor = aColor;
        }`,
      fragmentShader: `
        uniform float uLight;
        varying float vAlpha; varying vec3 vColor;
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          float a = (1.0 - smoothstep(0.2, 1.0, d)) * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor * uLight * (0.85 + 0.15 * (0.5 - c.y)), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, size, life, alpha = 0.6, grow = 1.5, grav = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.size[i] = size; this.life[i] = life; this.maxLife[i] = life;
    this.a0[i] = alpha; this.alpha[i] = alpha; this.grow[i] = grow; this.grav[i] = grav;
  }
  clear() { this.alpha.fill(0); this.life.fill(0); this.aAlpha.needsUpdate = true; }
  update(dt) {
    const p = this.pos, v = this.vel;
    const damp = Math.exp(-1.8 * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const i3 = i * 3;
      v[i3] *= damp; v[i3 + 2] *= damp;
      v[i3 + 1] = v[i3 + 1] * damp - this.grav[i] * dt;
      p[i3] += v[i3] * dt; p[i3 + 1] += v[i3 + 1] * dt; p[i3 + 2] += v[i3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      // fade in quickly, fade out slowly
      this.alpha[i] = this.life[i] <= 0 ? 0 : this.a0[i] * Math.min(1, (1 - t) * 8) * t;
    }
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
  }
  dispose(scene) { scene.remove(this.points); this.points.geometry.dispose(); this.material.dispose(); }
}

// ---------- Tyre tracks: ring buffer of quads laid on the ground ----------
class TrackMarks {
  constructor(scene, colorHex, alpha = 0.45, max = 6000) {
    this.scene = scene; this.max = max; this.alpha = alpha;
    this.color = new THREE.Color(colorHex);
    this.positions = new Float32Array(max * 4 * 3);
    this.colors = new Float32Array(max * 4 * 4);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) {
      const v = i * 4, k = i * 6;
      idx[k] = v; idx[k + 1] = v + 2; idx[k + 2] = v + 1;
      idx[k + 3] = v + 1; idx[k + 4] = v + 2; idx[k + 5] = v + 3;
    }
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.count = 0; this.cursor = 0; this.dirty = false;
    this.last = new Map();
  }
  break(id) { this.last.delete(id); }
  clear() {
    this.count = 0; this.cursor = 0; this.last.clear();
    this.mesh.geometry.setDrawRange(0, 0);
  }
  // p: contact point, n: ground normal, side: lateral unit vector, width
  add(id, p, n, side, width, strength) {
    const hw = width * 0.5, lift = 0.035;
    const lx = p.x - side.x * hw + n.x * lift, ly = p.y - side.y * hw + n.y * lift, lz = p.z - side.z * hw + n.z * lift;
    const rx = p.x + side.x * hw + n.x * lift, ry = p.y + side.y * hw + n.y * lift, rz = p.z + side.z * hw + n.z * lift;
    const prev = this.last.get(id);
    if (!prev) { this.last.set(id, { lx, ly, lz, rx, ry, rz, cx: p.x, cy: p.y, cz: p.z, a: strength }); return; }
    const dx = p.x - prev.cx, dz = p.z - prev.cz, d2 = dx * dx + dz * dz;
    if (d2 < 0.35 * 0.35) return;
    if (d2 > 4) { this.last.set(id, { lx, ly, lz, rx, ry, rz, cx: p.x, cy: p.y, cz: p.z, a: strength }); return; }
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    const P = this.positions, b = i * 12;
    P[b] = prev.lx; P[b + 1] = prev.ly; P[b + 2] = prev.lz;
    P[b + 3] = prev.rx; P[b + 4] = prev.ry; P[b + 5] = prev.rz;
    P[b + 6] = lx; P[b + 7] = ly; P[b + 8] = lz;
    P[b + 9] = rx; P[b + 10] = ry; P[b + 11] = rz;
    const C = this.colors, c = i * 16, col = this.color;
    const a0 = prev.a * this.alpha, a1 = strength * this.alpha;
    for (let k = 0; k < 4; k++) {
      C[c + k * 4] = col.r; C[c + k * 4 + 1] = col.g; C[c + k * 4 + 2] = col.b;
      C[c + k * 4 + 3] = k < 2 ? a0 : a1;
    }
    prev.lx = lx; prev.ly = ly; prev.lz = lz; prev.rx = rx; prev.ry = ry; prev.rz = rz;
    prev.cx = p.x; prev.cy = p.y; prev.cz = p.z; prev.a = strength;
    this.dirty = true;
  }
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.count * 6);
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.material.dispose(); }
}

// ---------- Falling snow that wraps around the camera ----------
class Weather {
  constructor(scene, type) {
    this.scene = scene;
    const N = 7000, box = 90;
    const pos = new Float32Array(N * 3), rnd = new Float32Array(N), r = mulberry32(5);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = r() * box; pos[i * 3 + 1] = r() * box; pos[i * 3 + 2] = r() * box; rnd[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    this.uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uScale: { value: 400 } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime; uniform vec3 uCam; uniform float uBox; uniform float uScale;
        attribute float aRand; varying float vA;
        void main(){
          vec3 p = position;
          p.y -= uTime * (1.6 + aRand * 1.4);
          p.x += sin(uTime * 0.6 + aRand * 40.0) * 1.8 + uTime * 0.8;
          p.z += cos(uTime * 0.5 + aRand * 23.0) * 1.8;
          vec3 o = uCam - vec3(uBox * 0.5);
          p = mod(p - o, uBox) + o;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uScale * (0.06 + aRand * 0.06) / max(-mv.z, 0.5);
          float dist = length(p - uCam);
          vA = (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, dist)) * 0.9;
        }`,
      fragmentShader: `
        varying float vA;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.3, 1.0, d)) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.0), a);
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  update(time, cam, scale) {
    this.uniforms.uTime.value = time;
    this.uniforms.uCam.value.copy(cam);
    this.uniforms.uScale.value = scale;
  }
  dispose() { this.scene.remove(this.points); this.points.geometry.dispose(); this.material.dispose(); }
}
