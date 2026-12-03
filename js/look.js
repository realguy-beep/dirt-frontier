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
      parts.push(g.toNonIndexed());
    }
    const geo = mergeGeoms(parts);
    geo.deleteAttribute('color');
    geo.computeVertexNormals();   // non-indexed -> faceted, low-poly shading
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, fog: false, emissive: 0x8a929e, emissiveIntensity: 0.55 });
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
