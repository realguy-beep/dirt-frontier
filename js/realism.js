'use strict';
// ---------- "Realistic look": surface detail, translucency, water and screen effects ----------
// Material patches read uReal, so switching look is a uniform change; the stylised look is untouched.

const REAL = {
  U: {
    uReal: { value: 0 }, uTime: { value: 0 }, rDetail: { value: null }, rNormal: { value: null },
    uDirt: { value: new THREE.Color(0x6a4a30) },
    uWaterY: { value: -1e9 }, uWaterCol: { value: new THREE.Color() },
    uRefl: { value: null }, uReflOn: { value: 0 }, uReflM: { value: new THREE.Matrix4() },
  },
  decl: `
    uniform float uReal, uTime, uWaterY, uReflOn; uniform sampler2D rDetail, rNormal, uRefl; uniform vec3 uDirt, uWaterCol;`,
  // Sun shining through thin leaves, grass and cloth, seen when looking towards the sun
  leaf: k => `#include <emissivemap_fragment>
    #if NUM_DIR_LIGHTS > 0
      totalEmissiveRadiance += uReal * ${k} * diffuseColor.rgb * directionalLights[0].color
        * pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0);
    #endif`,

  uniforms(sh) {
    const t = getDetailTextures();
    this.U.rDetail.value = t.detail; this.U.rNormal.value = t.normal;
    Object.assign(sh.uniforms, this.U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + this.decl);
  },

  // Ground and rock: world-space noise from three sides (no stretching on cliffs), cracks, damp/dry gloss
  surface(sh, hasWP) {
    this.uniforms(sh);
    if (!hasWP) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
          vec4 rwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rwp = instanceMatrix * rwp;
          #endif
          vWP = (modelMatrix * rwp).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (uReal > 0.5) {
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        vec3 bw = pow(abs(wn), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
        float near = 1.0 - smoothstep(25.0, 140.0, length(vViewPosition));
        vec3 q = vWP * 0.45;
        vec2 tx = texture2D(rNormal, q.zy).xy - 0.5, ty = texture2D(rNormal, q.xz).xy - 0.5, tz = texture2D(rNormal, q.xy).xy - 0.5;
        vec3 bump = vec3(0.0, tx.y, tx.x) * bw.x + vec3(ty.x, 0.0, ty.y) * bw.y + vec3(tz.x, tz.y, 0.0) * bw.z;
        float steep = smoothstep(0.12, 0.45, 1.0 - wn.y);
        normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * mix(0.35, 1.8, steep) * (0.25 + 0.75 * near));
        vec3 q2 = vWP * vec3(0.11, 0.2, 0.11);
        float a = texture2D(rDetail, q2.zy).r * bw.x + texture2D(rDetail, q2.xz).r * bw.y + texture2D(rDetail, q2.xy).r * bw.z;
        float b = texture2D(rDetail, q.zy).r * bw.x + texture2D(rDetail, q.xz).r * bw.y + texture2D(rDetail, q.xy).r * bw.z;
        float crack = (1.0 - smoothstep(0.0, 0.018, abs(a - 0.72))) * steep * (0.3 + 0.7 * near);
        float layer = texture2D(rDetail, vec2(vWP.y * 0.09, (vWP.x + vWP.z) * 0.004)).r - 0.77;   // sediment bands on cliffs
        diffuseColor.rgb *= 1.12 * (1.0 + (a - 0.77) * 0.9 + (b - 0.77) * 0.6 + layer * 1.1 * steep) * (1.0 - 0.3 * crack);
        roughnessFactor = clamp(roughnessFactor - 0.22 * smoothstep(0.78, 0.92, a) + 0.1 * crack, 0.45, 1.0);
        float deep = uWaterY - vWP.y;
        if (deep > 0.0) {   // lake bed: the water swallows light with depth, ripples focus it into moving lines
          vec2 cu = vWP.xz * 0.09; float ct = uTime * 0.018;
          float c1 = texture2D(rDetail, cu + vec2(ct, ct * 0.6)).r, c2 = texture2D(rDetail, cu * 1.37 - vec2(ct * 0.8, ct)).r;
          float caus = pow(1.0 - smoothstep(0.0, 0.07, abs(c1 - c2)), 2.0);
          diffuseColor.rgb *= 0.65 + 1.5 * caus * exp(-deep * 0.45) * smoothstep(0.0, 0.25, deep);
          diffuseColor.rgb = mix(diffuseColor.rgb, uWaterCol * 0.35, 1.0 - exp(-deep * 0.4));
          roughnessFactor = 0.9;
        }
      }`);
  },

  // Bodywork: dust and scuffs break up the gloss, and a low sun traces the edges
  bodywork(m, dirt) {
    m.onBeforeCompile = sh => {
      REAL.uniforms(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (uReal > 0.5) {
            float g1 = texture2D(rDetail, vOP.zy * 0.9 + vOP.x * 0.4).r, g2 = texture2D(rDetail, vOP.xz * 3.1 + vOP.y * 2.3).r;
            float grime = smoothstep(0.82, 1.0, g1 * 0.35 + g2 * 0.65) * ${dirt.toFixed(2)};
            diffuseColor.rgb = mix(diffuseColor.rgb, uDirt, grime);
            roughnessFactor = mix(roughnessFactor + (g2 - 0.77) * 0.35, 0.95, grime);
            metalnessFactor *= 1.0 - grime;
            #if NUM_DIR_LIGHTS > 0
              vec3 rv = normalize(vViewPosition);
              float rim = pow(1.0 - clamp(dot(normal, rv), 0.0, 1.0), 4.0) * max(dot(-rv, directionalLights[0].direction) * 0.5 + 0.5, 0.0);
              totalEmissiveRadiance += directionalLights[0].color * rim * 0.12;
            #endif
          }`);
    };
    m.customProgramCacheKey = () => 'body' + dirt;
    return m;
  },

  foliage(m) {
    m.onBeforeCompile = sh => {
      REAL.uniforms(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', REAL.leaf('0.10'));
    };
    return m;
  },

  rock(m) { m.onBeforeCompile = sh => REAL.surface(sh, false); return m; },

  // Clear shallows, mirror-like at a glancing angle
  water(m) {
    m.onBeforeCompile = sh => {
      REAL.uniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflM; varying vec4 vRefl;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRefl = uReflM * modelMatrix * vec4(transformed, 1.0);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vRefl;')
        .replace('#include <opaque_fragment>', `
          if (uReal > 0.5) {
            float fr = 0.03 + 0.97 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
            float al = mix(0.3, 1.0, fr);
            if (uReflOn > 0.5) {
              vec2 wob = inverseTransformDirection(normal, viewMatrix).xz * 0.12;
              outgoingLight = mix(outgoingLight, texture2D(uRefl, vRefl.xy / vRefl.w + wob).rgb, clamp(fr / al, 0.0, 1.0));
            }
            diffuseColor.a = al;
          }
          #include <opaque_fragment>`);
    };
    return m;
  },
};

// ---------- screen effects: planar reflection, ambient occlusion, bloom, sun shafts, dust haze, ACES ----------
class RealRenderer {
  constructor(renderer) {
    this.r = renderer;
    this.size = new THREE.Vector2();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.reflCam = new THREE.PerspectiveCamera();
    this.frustum = new THREE.Frustum(); this.m4 = new THREE.Matrix4();
    const v2 = () => ({ value: new THREE.Vector2() }), v3 = () => ({ value: new THREE.Vector3() }), tx = () => ({ value: null });
    const mat = (uniforms, frag) => new THREE.ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false, toneMapped: true,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'varying vec2 vUv;\n' + frag,
    });
    const viewPos = `
      uniform sampler2D tDepth; uniform mat4 uInvP;
      vec3 viewPos(vec2 uv) { vec4 p = uInvP * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;
    const invP = { value: new THREE.Matrix4() };
    // rgb = light above white, a = open sky (what the sun shafts shine through)
    this.bright = mat({ tScene: tx(), tDepth: tx() }, `
      uniform sampler2D tScene, tDepth;
      void main(){
        vec3 c = min(texture2D(tScene, vUv).rgb, vec3(12.0));
        float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * max(l - 1.1, 0.0) / max(l, 0.001), step(0.99999, texture2D(tDepth, vUv).r));
      }`);
    this.blur = mat({ tMap: tx(), uDir: v2() }, `
      uniform sampler2D tMap; uniform vec2 uDir;
      void main(){
        vec4 s = texture2D(tMap, vUv) * 0.227;
        s += (texture2D(tMap, vUv + uDir * 1.385) + texture2D(tMap, vUv - uDir * 1.385)) * 0.316;
        s += (texture2D(tMap, vUv + uDir * 3.231) + texture2D(tMap, vUv - uDir * 3.231)) * 0.0705;
        gl_FragColor = s;
      }`);
    this.shafts = mat({ tMap: tx(), uSun: v2() }, `
      uniform sampler2D tMap; uniform vec2 uSun;
      void main(){
        vec2 st = (uSun - vUv) / 28.0;
        vec2 p = vUv + st * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
        float s = 0.0, w = 1.0, t = 0.0;
        for (int i = 0; i < 28; i++) { s += texture2D(tMap, p).a * w; t += w; w *= 0.96; p += st; }
        gl_FragColor = vec4(vec3(s / t), 1.0);
      }`);
    this.ao = mat({ tDepth: tx(), uInvP: invP, uProj: { value: 1 }, uAspect: { value: 1 } }, viewPos + `
      uniform float uProj, uAspect;
      void main(){
        vec3 p = viewPos(vUv);
        if (-p.z > 90.0) { gl_FragColor = vec4(1.0); return; }
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        float rad = min(0.9 * uProj * 0.5 / -p.z, 0.12), o = 0.0;
        float a0 = fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) * 6.283;
        for (int i = 0; i < 10; i++) {
          float k = (float(i) + 0.5) / 10.0, a = a0 + float(i) * 2.4;
          vec3 v = viewPos(vUv + vec2(cos(a) / uAspect, sin(a)) * rad * k) - p;
          float d2 = dot(v, v);
          o += max(dot(v, n) - 0.02 - 0.002 * -p.z, 0.0) / (d2 + 0.05) * (1.0 - smoothstep(0.8, 3.0, d2));
        }
        gl_FragColor = vec4(vec3(mix(clamp(1.0 - o * 0.13, 0.35, 1.0), 1.0, smoothstep(50.0, 90.0, -p.z))), 1.0);
      }`);
    this.final = mat({
      tScene: tx(), tDepth: tx(), tB1: tx(), tB2: tx(), tShaft: tx(), tAO: tx(), uInvP: invP, uAOpx: v2(),
      uAOon: { value: 1 }, uSunV: v3(), uUpV: v3(), uSunCol: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() },
      uShaft: { value: 0 }, uCamH: { value: 0 }, uDens: { value: 0 },
    }, viewPos + `
      uniform sampler2D tScene, tB1, tB2, tShaft, tAO; uniform vec2 uAOpx;
      uniform vec3 uSunV, uUpV, uSunCol, uHaze; uniform float uAOon, uShaft, uCamH, uDens;
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        vec3 p = viewPos(vUv), dir = normalize(p);
        float sky = step(0.99999, texture2D(tDepth, vUv).r), toSun = max(dot(dir, uSunV), 0.0);
        if (uAOon > 0.5) c *= 0.25 * (texture2D(tAO, vUv + uAOpx).r + texture2D(tAO, vUv - uAOpx).r
          + texture2D(tAO, vUv + vec2(uAOpx.x, -uAOpx.y)).r + texture2D(tAO, vUv + vec2(-uAOpx.x, uAOpx.y)).r);
        // dust lies in the low ground, thins out with height and glows towards the sun
        float hgt = max(uCamH + dot(p, uUpV) * 0.5, 0.0);
        float f = (1.0 - exp(-length(p) * uDens * exp(-hgt * 0.035))) * (1.0 - sky) * 0.6;
        c = mix(c, uHaze + uSunCol * pow(toSun, 6.0) * 0.35, f);
        c += uSunCol * texture2D(tShaft, vUv).r * uShaft * pow(toSun, 5.0) * 0.22;
        c += texture2D(tB1, vUv).rgb * 0.35 + texture2D(tB2, vUv).rgb * 0.3;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`);
  }

  target(w, h, opts = {}) {
    return new THREE.WebGLRenderTarget(Math.max(1, w >> 0), Math.max(1, h >> 0), { type: THREE.HalfFloatType, depthBuffer: false, ...opts });
  }

  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2());
    if (this.main && s.equals(this.size)) return;
    this.dispose(); this.size.copy(s);
    const { x: w, y: h } = s;
    this.main = this.target(w, h, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.refl = this.target(w / 2, h / 2, { depthBuffer: true });
    this.aoT = this.target(w / 2, h / 2);
    this.q = [this.target(w / 4, h / 4), this.target(w / 4, h / 4), this.target(w / 4, h / 4), this.target(w / 4, h / 4)];
    this.s = [this.target(w / 16, h / 16), this.target(w / 16, h / 16)];
  }

  dispose() {
    if (!this.main) return;
    this.main.depthTexture.dispose();
    for (const t of [this.main, this.refl, this.aoT, ...this.q, ...this.s]) t.dispose();
    this.main = null;
  }

  pass(m, target) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.quadScene, this.quadCam);
  }

  blurPass(from, to, dx, dy) {
    this.blur.uniforms.tMap.value = from.texture; this.blur.uniforms.uDir.value.set(dx / to.width, dy / to.height);
    this.pass(this.blur, to);
  }

  // Draw the scene from below the water line, mirrored, clipped at the surface
  reflect(scene, camera, terrain) {
    const w = terrain.water, y = terrain.waterLevel;
    REAL.U.uReflOn.value = 0;
    if (!w || terrain.map.water.lava || camera.matrixWorld.elements[13] < y + 0.05) return;
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!terrain.tileMeshes.some(m => m.geometry.boundingBox.min.y < y && this.frustum.intersectsBox(m.geometry.boundingBox))) return;
    const c = this.reflCam, e = camera.matrixWorld.elements;
    c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = 900; c.updateProjectionMatrix();
    c.position.set(e[12], 2 * y - e[13], e[14]);
    c.up.set(e[4], -e[5], e[6]);
    c.lookAt(e[12] - e[8], 2 * y - e[13] + e[9], e[14] - e[10]);
    c.updateMatrixWorld();
    REAL.U.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane (Lengyel), so nothing under the surface shows up in the mirror
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y + 0.05).applyMatrix4(c.matrixWorldInverse);
    const cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), pm = c.projectionMatrix.elements;
    const qv = new THREE.Vector4((Math.sign(cp.x) + pm[8]) / pm[0], (Math.sign(cp.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    cp.multiplyScalar(2 / cp.dot(qv));
    pm[2] = cp.x; pm[6] = cp.y; pm[10] = cp.z + 1; pm[14] = cp.w;
    const hidden = [w, terrain.grass && terrain.grass.mesh, terrain.flowers && terrain.flowers.mesh].filter(o => o && o.visible);
    for (const o of hidden) o.visible = false;
    this.r.setRenderTarget(this.refl); this.r.render(scene, c);
    for (const o of hidden) o.visible = true;
    REAL.U.uRefl.value = this.refl.texture; REAL.U.uReflOn.value = 1;
    return true;
  }

  render(scene, camera, env) {
    const r = this.r, full = env.full;
    this.resize();
    camera.updateMatrixWorld();
    const mirrored = full && this.reflect(scene, camera, env.terrain);
    if (!full) REAL.U.uReflOn.value = 0;
    r.shadowMap.autoUpdate = !mirrored;   // the mirror pass already drew this frame's shadows
    r.setRenderTarget(this.main); r.render(scene, camera);
    r.shadowMap.autoUpdate = true;

    const F = this.final.uniforms, d = this.main.depthTexture, S = this.main.texture, [q0, q1, q2, q3] = this.q, [s0, s1] = this.s;
    F.uInvP.value.copy(camera.projectionMatrixInverse);
    this.bright.uniforms.tScene.value = S; this.bright.uniforms.tDepth.value = d;
    this.pass(this.bright, q0);
    this.blurPass(q0, q1, 1, 0); this.blurPass(q1, q2, 0, 1);
    this.blurPass(q2, s0, 1, 0); this.blurPass(s0, s1, 0, 1); this.blurPass(s1, s0, 1.8, 0); this.blurPass(s0, s1, 0, 1.8);
    F.tB1.value = q2.texture; F.tB2.value = s1.texture;

    F.uSunV.value.copy(env.sunDir).transformDirection(camera.matrixWorldInverse);
    F.uUpV.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    const sv = F.uSunV.value, facing = smoothstep(0.1, 0.5, -sv.z);
    if (facing > 0) {
      const p = camera.projectionMatrix.elements;
      this.shafts.uniforms.uSun.value.set(sv.x / -sv.z * p[0] * 0.5 + 0.5, sv.y / -sv.z * p[5] * 0.5 + 0.5);
      this.shafts.uniforms.tMap.value = q0.texture;
      this.pass(this.shafts, q3);
    }
    F.tShaft.value = q3.texture; F.uShaft.value = facing;
    F.uAOon.value = full ? 1 : 0;
    if (full) {
      const A = this.ao.uniforms;
      A.tDepth.value = d; A.uProj.value = camera.projectionMatrix.elements[5]; A.uAspect.value = camera.aspect;
      this.pass(this.ao, this.aoT);
      F.tAO.value = this.aoT.texture; F.uAOpx.value.set(1 / this.aoT.width, 1 / this.aoT.height);
    }
    F.tScene.value = S; F.tDepth.value = d;
    F.uSunCol.value.copy(env.sunColor).multiplyScalar(env.night ? 0.12 : 1);
    F.uHaze.value.copy(env.haze); F.uDens.value = env.density * (0.15 + 0.7 * (1 - env.sunDir.y));   // low sun = dusty air
    F.uCamH.value = camera.position.y - env.groundY;
    this.pass(this.final, null);
  }
}
