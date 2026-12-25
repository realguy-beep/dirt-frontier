'use strict';
// ---------- Stylised look: colour grade (free, done inside tone mapping), soft clouds ----------

// Warm, richer colour grade applied in the tone-mapping step every material already runs,
// so it costs nothing extra on weak GPUs. Used when renderer.toneMapping = CustomToneMapping.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
    color = ACESFilmicToneMapping( color * 1.06 );
    float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    color = mix( vec3( l ), color, 1.25 );                 // richer, more painterly colours
    color *= vec3( 1.045, 1.0, 0.94 );                      // warm sunshine
    color += vec3( 0.012, 0.010, 0.022 ) * ( 1.0 - l );     // lift shadows towards soft blue
    color = mix( color, color * color * ( 3.0 - 2.0 * color ), 0.22 ); // gentle S-curve
    return clamp( color, 0.0, 1.0 );
  }`);

// Puffy low-poly clouds drifting high over the map: one instanced draw call.
class Clouds {
  constructor(scene, count = 34) {
    const parts = [], rnd = mulberry32(911);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const s = 0.55 + rnd() * 0.5;
      g.scale(s * 1.2, s * 0.85, s);
      g.translate((rnd() - 0.5) * 2.4, (rnd() - 0.2) * 0.5, (rnd() - 0.5) * 1.2);
      parts.push(g);
    }
    const geo = mergeGeoms(parts);
    geo.deleteAttribute('color');
    // keep the round sphere normals: soft, puffy shading
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, fog: false, emissive: 0x8a929e, emissiveIntensity: 0.55 });
    this.mesh = new THREE.InstancedMesh(geo, this.material, count);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.items = [];
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2, r = 150 + rnd() * 1000;
      const sc = 22 + rnd() * 45;
      this.items.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 170 + rnd() * 110, sx: sc * (1 + rnd() * 0.8), sy: sc * (0.6 + rnd() * 0.3), sz: sc, rot: rnd() * Math.PI });
    }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.update(0);
    scene.add(this.mesh);
  }

  setTint(hex, night) {
    this.material.color.set(0xffffff).lerp(new THREE.Color(hex), 0.3);
    this.material.emissive.set(night ? 0x0c1020 : 0x8a929e);
    this.mesh.visible = this.enabled && !night;
  }

  setEnabled(on) { this.enabled = on; }

  update(dt) {
    const L = 1300;
    for (let i = 0; i < this.items.length; i++) {
      const c = this.items[i];
      c.x += dt * 3.2;                         // slow drift with the wind
      if (c.x > L) c.x -= 2 * L;
      this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, c.rot);
      this._m.compose(this._p.set(c.x, c.y, c.z), this._q, this._s.set(c.sx, c.sy, c.sz));
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------- Swaying grass around the camera ----------
// One instanced draw call. Tufts live on a fixed square that wraps around the camera, and the
// vertex shader reads height + colour from textures of the terrain, so nothing is rebuilt as you drive.
class Grass {
  // opts.flowers = { density, colors: [4 hex] } makes a wildflower layer; opts.share reuses another layer's textures
  constructor(terrain, size, count, opts = {}) {
    const t = terrain, vn = t.vn, cfg = t.map.grass, wl = t.waterLevel, FL = opts.flowers;
    if (opts.share) { this.hTex = opts.share.hTex; this.iTex = opts.share.iTex; this.shared = true; } else {
    // height texture (exact terrain heights, read with texelFetch + manual bilinear)
    this.hTex = new THREE.DataTexture(new Float32Array(t.heights), vn, vn, THREE.RedFormat, THREE.FloatType);
    this.hTex.minFilter = this.hTex.magFilter = THREE.NearestFilter;
    this.hTex.generateMipmaps = false; this.hTex.needsUpdate = true;
    // colour + density texture: grass takes the ground colour under it so it blends in seamlessly
    const info = new Uint8Array(vn * vn * 4), n = t.noise, tint = cfg.tint !== undefined ? new THREE.Color(cfg.tint) : null;
    const enc = v => { v = Math.max(0, Math.min(1, v)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255); };
    const hAt = (i, j) => t.heights[clamp(j, 0, vn - 1) * vn + clamp(i, 0, vn - 1)];
    for (let j = 0; j < vn; j++) {
      for (let i = 0; i < vn; i++) {
        const k = j * vn + i, x = -t.half + i * t.cell, z = -t.half + j * t.cell;
        let r = t.colors[k * 3], g = t.colors[k * 3 + 1], b = t.colors[k * 3 + 2];
        if (tint) { r += (tint.r - r) * 0.7; g += (tint.g - g) * 0.7; b += (tint.b - b) * 0.7; }
        const sx = hAt(i - 1, j) - hAt(i + 1, j), sz = hAt(i, j - 1) - hAt(i, j + 1);
        const slope = Math.hypot(sx, sz) / (2 * t.cell);
        let d = cfg.density;
        d *= 1 - smoothstep(0.5, 0.95, slope);
        d *= smoothstep(5.5, 9.5, t.roadDist[k]);
        d *= 1 - smoothstep(0.02, 0.25, t.mud[k]);
        if (wl !== null && t.heights[k] < wl + 0.5) d = 0;
        // meadows and clearings rather than an even carpet
        d *= smoothstep(-0.45, 0.25, n.fbm(x * 0.006 - 40, z * 0.006 + 12, 2)) * 0.6 + 0.4;
        if (cfg.density < 0.5) d *= smoothstep(0.0, 0.35, n.noise2(x * 0.03 + 5, z * 0.03));
        info[k * 4] = enc(r); info[k * 4 + 1] = enc(g); info[k * 4 + 2] = enc(b); info[k * 4 + 3] = Math.round(clamp(d, 0, 1) * 255);
      }
    }
    this.iTex = new THREE.DataTexture(info, vn, vn, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.iTex.colorSpace = THREE.SRGBColorSpace;
    this.iTex.minFilter = this.iTex.magFilter = THREE.LinearFilter;
    this.iTex.generateMipmaps = false; this.iTex.needsUpdate = true;
    }

    // one tuft = 7 tapered blades leaning outwards; y runs 0..1 along each blade
    const rnd = mulberry32(5), pos = [];
    if (FL) {
      // three little flowers: a thin stem (y < 0.86) topped by a crossed pair of petal diamonds
      for (let f = 0; f < 3; f++) {
        const a = f / 3 * Math.PI * 2 + rnd(), rad = 0.1 + rnd() * 0.25, cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
        const h = 0.9 + rnd() * 0.1, r = 0.13;
        pos.push(cx - 0.02, 0, cz, cx + 0.02, 0, cz, cx, 0.85, cz);
        pos.push(cx - r, h, cz, cx, h, cz - r, cx + r, h, cz, cx - r, h, cz, cx + r, h, cz, cx, h, cz + r);
        pos.push(cx - r * 0.8, h - 0.06, cz, cx + r * 0.8, h - 0.06, cz, cx, h + 0.1, cz);
      }
    } else for (let b = 0; b < 7; b++) {
      const a = b / 7 * Math.PI * 2 + rnd() * 0.6, rad = 0.04 + rnd() * 0.3;
      const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad, h = 0.55 + rnd() * 0.45, w = 0.05 + rnd() * 0.04;
      const lean = 0.12 + rnd() * 0.28, pa = rnd() * Math.PI, px = Math.cos(pa) * w, pz = Math.sin(pa) * w;
      pos.push(cx - px, 0, cz - pz, cx + px, 0, cz + pz, cx + Math.cos(a) * lean, h, cz + Math.sin(a) * lean);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const tuft = new Float32Array(count * 3), r2 = mulberry32(t.map.seed + 17);
    for (let i = 0; i < count; i++) { tuft[i * 3] = r2() * size; tuft[i * 3 + 1] = r2() * size; tuft[i * 3 + 2] = r2(); }
    geo.setAttribute('aTuft', new THREE.InstancedBufferAttribute(tuft, 3));
    geo.instanceCount = count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

    const U = this.uniforms = {
      uHeight: { value: this.hTex }, uInfo: { value: this.iTex },
      uCam: { value: new THREE.Vector2() }, uCar: { value: new THREE.Vector3(0, -1e4, 0) },
      uSize: { value: size }, uHalf: { value: t.half }, uCell: { value: t.cell }, uVn: { value: vn },
      uTime: { value: 0 }, uBladeH: { value: FL ? 0.55 : cfg.height || 0.7 },
      uPal: { value: (FL ? FL.colors : [0, 0, 0, 0]).map(c => new THREE.Color(c)) }, uFDens: { value: FL ? FL.density : 1 },
    };
    const mat = this.material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      REAL.uniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          ${FL ? '#define FLOWERS' : ''}
          uniform vec3 uPal[4]; uniform float uFDens;
          uniform sampler2D uHeight; uniform sampler2D uInfo;
          uniform vec2 uCam; uniform vec3 uCar;
          uniform float uSize, uHalf, uCell, uVn, uTime, uBladeH;
          attribute vec3 aTuft;
          varying vec3 vGCol;
          float gH(ivec2 c) { return texelFetch(uHeight, clamp(c, ivec2(0), ivec2(int(uVn) - 1)), 0).r; }`)
        .replace('#include <beginnormal_vertex>', `
          vec2 org = uCam - uSize * 0.5;
          vec2 wp = org + mod(aTuft.xy - org, uSize);
          vec2 gq = (wp + uHalf) / uCell;
          ivec2 gi = ivec2(floor(gq)); vec2 gf = fract(gq);
          float h00 = gH(gi), h10 = gH(gi + ivec2(1, 0)), h01 = gH(gi + ivec2(0, 1)), h11 = gH(gi + ivec2(1, 1));
          float gh = mix(mix(h00, h10, gf.x), mix(h01, h11, gf.x), gf.y);
          vec4 info = texture2D(uInfo, (gq + 0.5) / uVn);
          float rnd = aTuft.z;
          float s = step(rnd, info.a) * (1.0 - smoothstep(0.6, 0.97, length(wp - uCam) / (uSize * 0.5)));
          #ifdef FLOWERS
            // flowers grow in clumps: only some 10 m cells have them
            s *= step(0.6, fract(sin(dot(floor(wp / 10.0), vec2(12.9898, 78.233))) * 43758.5453)) * step(fract(rnd * 31.7), uFDens);
          #endif
          // the car squashes the grass it drives over
          float press = mix(0.2, 1.0, smoothstep(1.3, 3.0, distance(wp, uCar.xz)) + step(3.0, abs(gh - uCar.y)));
          float sz = s * (0.75 + 0.5 * fract(rnd * 17.31));
          float ang = fract(rnd * 53.7) * 6.2832, ca = cos(ang), sa = sin(ang);
          float hgt = position.y;
          vec3 gp = vec3(ca * position.x - sa * position.z, position.y * uBladeH * min(press, 1.0), sa * position.x + ca * position.z) * sz;
          float wv = sin(uTime * 1.7 + wp.x * 0.21 + wp.y * 0.17) + 0.45 * sin(uTime * 3.3 + wp.x * 0.6 - wp.y * 0.4);
          gp.xz += vec2(0.8, 0.45) * wv * 0.09 * hgt * hgt * sz;
          vec3 objectNormal = normalize(mix(normalize(vec3(h00 - h10, uCell, h00 - h01)), vec3(0.0, 1.0, 0.0), 0.3));
          vGCol = info.rgb * mix(0.7, 1.25, hgt) * (0.88 + 0.24 * fract(rnd * 7.77))
                * mix(vec3(1.0), vec3(1.1, 1.06, 0.8), hgt * fract(rnd * 3.31));
          #ifdef FLOWERS
            vGCol = hgt > 0.86 ? uPal[int(fract(rnd * 91.7) * 3.999)] * (0.9 + 0.2 * fract(rnd * 5.3)) : info.rgb * 0.8;
          #endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(wp.x + gp.x, gh + gp.y - 0.04, wp.y + gp.z);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGCol;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vGCol;')
        .replace('#include <emissivemap_fragment>', REAL.leaf('0.16'))
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    mat.customProgramCacheKey = () => (FL ? 'grass-flowers' : 'grass');
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  update(time, cam, car) {
    const U = this.uniforms;
    U.uTime.value = time;
    U.uCam.value.set(cam.x, cam.z);
    U.uCar.value.copy(car);
  }

  dispose() { if (!this.shared) { this.hTex.dispose(); this.iTex.dispose(); } }
}
