'use strict';
// ---------- Vehicle definitions + procedural models ----------
// Local space: +z forward, +y up, +x = LEFT side, -x = RIGHT side. Origin = centre of mass.

const V3 = THREE.Vector3;

function makeVehicleMaterials(paintHex, night) {
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: paintHex, metalness: 0.4, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.7, metalness: 0.25 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e9ee, metalness: 1, roughness: 0.16 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8c9198, metalness: 0.85, roughness: 0.38 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x18222c, metalness: 0.3, roughness: 0.04, transparent: true, opacity: 0.78, clearcoat: 1, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.94, side: THREE.DoubleSide }),
    light: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: night ? 8 : 1.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a0a, emissiveIntensity: night ? 4 : 0.9 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.45, metalness: 0.1 }),
    stripe: new THREE.MeshStandardMaterial({ color: 0xff6a14, roughness: 0.4, metalness: 0.1 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.95 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x5a5e40, roughness: 1, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 }),
  };
}

// ---------- modelling helpers ----------
function vMesh(geom, mat) {
  const m = new THREE.Mesh(geom, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function vBox(g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = vMesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
}
function vCyl(g, r1, r2, len, seg, mat, x, y, z, axis = 'y') {
  const geo = new THREE.CylinderGeometry(r1, r2, len, seg);
  if (axis === 'x') geo.rotateZ(Math.PI / 2); else if (axis === 'z') geo.rotateX(Math.PI / 2);
  const m = vMesh(geo, mat); m.position.set(x, y, z); g.add(m); return m;
}
function vTube(g, a, b, r, mat) {
  const dir = new V3().subVectors(b, a), len = dir.length();
  const m = vMesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir.normalize());
  g.add(m); return m;
}
// Extrude a side profile (array of [z, y]) across the vehicle width.
function vProfile(g, pts, width, bevel, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 3, steps: 1, curveSegments: 6,
  });
  geo.rotateY(-Math.PI / 2);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
  geo.computeVertexNormals();
  const m = vMesh(geo, mat); g.add(m); return m;
}
// Flat polygon in the side plane (z,y) at x
function vPanel(g, pts, x, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateY(-Math.PI / 2);
  const m = vMesh(geo, mat); m.position.x = x; g.add(m); return m;
}
// Slanted slab between two side-profile points a=[z,y] -> b=[z,y], pushed out by `off`
function vSlab(g, a, b, width, thick, mat, off = 0) {
  const dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy);
  const m = vMesh(new THREE.BoxGeometry(width, thick, len), mat);
  m.rotation.x = Math.atan2(-dy, dz);
  const nz = dy / len, ny = -dz / len;
  m.position.set(0, (a[1] + b[1]) / 2 + ny * off, (a[0] + b[0]) / 2 + nz * off);
  g.add(m); return m;
}
// Profile with semicircular wheel arches cut into the bottom edge
function archProfile(bottomY, zRear, zFront, arches, upper) {
  const pts = [[zRear, bottomY]];
  for (const a of arches) {
    const seg = 12;
    for (let k = 0; k <= seg; k++) {
      const ang = Math.PI - (k / seg) * Math.PI;
      pts.push([a.z + Math.cos(ang) * a.r, bottomY + Math.sin(ang) * a.r]);
    }
  }
  pts.push([zFront, bottomY]);
  return pts.concat(upper);
}
function vFlare(g, x, y, z, r, mat, thick = 0.07) {
  const geo = new THREE.TorusGeometry(r, thick, 6, 18, Math.PI);
  geo.scale(1, 1, 2.2);
  geo.rotateY(Math.PI / 2);
  const m = vMesh(geo, mat); m.position.set(x, y, z); g.add(m); return m;
}

// ---------- wheel model (axle along x, outer face at +x) ----------
function buildWheel(w, style, M) {
  const r = w.r, wd = w.w, g = new THREE.Group();
  const rimR = r * (style === 'monster' ? 0.5 : style === 'rally' ? 0.68 : 0.6);
  const td = r * (style === 'monster' ? 0.09 : style === 'rally' ? 0.03 : 0.06);
  const rr = r - td;
  const prof = [
    new THREE.Vector2(rimR * 0.98, -wd / 2), new THREE.Vector2(rr * 0.93, -wd / 2),
    new THREE.Vector2(rr * 0.99, -wd * 0.42), new THREE.Vector2(rr, -wd * 0.3),
    new THREE.Vector2(rr, wd * 0.3), new THREE.Vector2(rr * 0.99, wd * 0.42),
    new THREE.Vector2(rr * 0.93, wd / 2), new THREE.Vector2(rimR * 0.98, wd / 2),
  ];
  const tire = new THREE.LatheGeometry(prof, 32);
  tire.rotateZ(Math.PI / 2);
  g.add(vMesh(tire, M.rubber));
  // tread blocks
  const circ = 2 * Math.PI * rr;
  const N = Math.max(14, Math.round(circ / (style === 'monster' ? 0.32 : style === 'rally' ? 0.09 : 0.16)));
  const blocks = [];
  const bl = (circ / N) * 0.55;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const rows = style === 'rally' ? [[0, 0.8]] : [[-0.22, 0.4], [0.22, 0.4]];
    rows.forEach(([ax, wf], k) => {
      const shift = style === 'rally' ? 0 : ((i % 2 === 0) === (k === 0) ? 0.06 : -0.06);
      const b = new THREE.BoxGeometry(wd * wf, td * 2, bl);
      const mtx = new THREE.Matrix4().makeRotationX(th);
      mtx.setPosition(wd * (ax + shift), Math.cos(th) * (rr + td * 0.4), Math.sin(th) * (rr + td * 0.4));
      b.applyMatrix4(mtx);
      blocks.push(b);
    });
    if (style !== 'rally') {
      // shoulder lugs
      const s = new THREE.BoxGeometry(wd * 0.12, td * 1.5, bl * 0.8);
      const mtx = new THREE.Matrix4().makeRotationX(th + Math.PI / N);
      const side = i % 2 ? 1 : -1;
      mtx.setPosition(side * wd * 0.47, Math.cos(th + Math.PI / N) * rr * 0.97, Math.sin(th + Math.PI / N) * rr * 0.97);
      s.applyMatrix4(mtx);
      blocks.push(s);
    }
  }
  const tread = mergeGeoms(blocks);
  tread.deleteAttribute('color');
  g.add(vMesh(tread, M.rubber));
  // rim
  const rimMat = style === 'monster' ? M.chrome : style === 'rally' ? M.accent : style === 'military' ? M.paint : M.rim;
  const barrel = new THREE.CylinderGeometry(rimR, rimR, wd * 0.82, 28, 1, true);
  barrel.rotateZ(Math.PI / 2);
  g.add(vMesh(barrel, M.metal));
  const face = new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, 0.03, 28);
  face.rotateZ(Math.PI / 2); face.translate(wd * 0.28, 0, 0);
  g.add(vMesh(face, M.dark));
  const inner = new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, 0.02, 20);
  inner.rotateZ(Math.PI / 2); inner.translate(-wd * 0.3, 0, 0);
  g.add(vMesh(inner, M.dark));
  // spokes
  const spokes = [];
  const ns = style === 'rally' ? 10 : style === 'military' ? 8 : style === 'monster' ? 5 : 6;
  for (let i = 0; i < ns; i++) {
    const th = (i / ns) * Math.PI * 2;
    const b = new THREE.BoxGeometry(0.05, rimR * 0.78, style === 'rally' ? rimR * 0.1 : rimR * 0.22);
    const mtx = new THREE.Matrix4().makeRotationX(th);
    mtx.setPosition(wd * 0.32, Math.cos(th) * rimR * 0.5, Math.sin(th) * rimR * 0.5);
    b.applyMatrix4(mtx);
    spokes.push(b);
  }
  const ring = new THREE.TorusGeometry(rimR * 0.95, rimR * 0.06, 6, 28).rotateY(Math.PI / 2).translate(wd * 0.33, 0, 0);
  spokes.push(ring);
  const hub = new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.28, 0.1, 12).rotateZ(Math.PI / 2).translate(wd * 0.35, 0, 0);
  spokes.push(hub);
  const sp = mergeGeoms(spokes); sp.deleteAttribute('color');
  g.add(vMesh(sp, rimMat));
  if (style === 'military' || style === 'monster') {
    const bead = new THREE.TorusGeometry(rimR * 1.0, 0.035, 6, 32).rotateY(Math.PI / 2).translate(wd * 0.4, 0, 0);
    g.add(vMesh(bead, M.metal));
  }
  return g;
}

// ---------- the fleet ----------
const VEHICLES = [
  {
    id: 'trailhawk', name: 'Trailhawk 4x4', cls: 'Off-road SUV',
    desc: 'Balanced, tough and forgiving. Long-travel suspension and all-wheel drive go anywhere.',
    colors: [0x2f6b45, 0xc8342a, 0xe6e6e0, 0x1f3e7a, 0xd88a1e, 0x222326],
    mass: 1700, dims: { w: 1.86, h: 1.4, l: 4.1 }, inertiaMul: 1.5,
    hull: { x: 0.9, y0: -0.25, y1: 1.12, z0: -2.05, z1: 2.1 },
    engine: { power: 190000, force: 15500, top: 41, reverseTop: 10, nitro: 1.6 },
    brake: 1700 * 9, grip: 1.05, steer: 0.6, steerFalloff: 22, tireRoll: 0.35, air: 4.5,
    susp: { rest: 0.38, freq: 1.45, zeta: 0.42, antiRoll: 0.6 },
    wheels: [
      { x: 0.9, y: -0.05, z: 1.33, r: 0.42, w: 0.34, steer: 1, drive: true },
      { x: -0.9, y: -0.05, z: 1.33, r: 0.42, w: 0.34, steer: 1, drive: true },
      { x: 0.9, y: -0.05, z: -1.3, r: 0.42, w: 0.34, steer: 0, drive: true },
      { x: -0.9, y: -0.05, z: -1.3, r: 0.42, w: 0.34, steer: 0, drive: true },
    ],
    wheelStyle: 'offroad', sound: 0.9,
    cam: { dist: 7.5, height: 2.7, look: 1.0, hood: [0, 0.95, 0.8] },
    stats: { speed: 0.62, accel: 0.62, grip: 0.7, weight: 0.5 },
    build(g, M) {
      const arches = [{ z: -1.3, r: 0.55 }, { z: 1.33, r: 0.55 }];
      vProfile(g, archProfile(-0.3, -2.0, 1.98, arches,
        [[2.06, -0.12], [2.08, 0.34], [0.78, 0.44], [0.56, 0.48], [0.3, 1.07], [-1.72, 1.1], [-1.97, 1.0], [-2.03, 0.3]]),
        1.84, 0.06, M.paint);
      vBox(g, 1.3, 0.22, 3.4, M.dark, 0, -0.3, 0);
      for (const s of [-1, 1]) {
        for (const a of arches) vFlare(g, s * 0.9, -0.3, a.z, a.r + 0.03, M.plastic);
        vPanel(g, [[0.4, 0.56], [0.25, 1.0], [-0.55, 1.02], [-0.55, 0.56]], s * 0.935, M.glass);
        vPanel(g, [[-0.65, 0.56], [-0.65, 1.02], [-1.85, 1.02], [-1.88, 0.56]], s * 0.935, M.glass);
        vBox(g, 0.12, 0.05, 1.6, M.dark, s * 0.98, -0.36, 0.0); // side step
        vBox(g, 0.06, 0.12, 0.18, M.dark, s * 1.0, 0.72, 0.48); // mirror
        vCyl(g, 0.12, 0.12, 0.06, 16, M.light, s * 0.66, 0.16, 2.13, 'z');
        vCyl(g, 0.145, 0.145, 0.05, 16, M.chrome, s * 0.66, 0.16, 2.11, 'z');
        vBox(g, 0.14, 0.24, 0.04, M.tail, s * 0.8, 0.34, -2.1);
        vBox(g, 0.05, 0.05, 1.9, M.dark, s * 0.72, 1.25, -0.75);
        vBox(g, 0.05, 0.1, 0.05, M.dark, s * 0.72, 1.18, 0.1);
        vBox(g, 0.05, 0.1, 0.05, M.dark, s * 0.72, 1.18, -1.6);
      }
      vSlab(g, [0.56, 0.5], [0.32, 1.04], 1.62, 0.03, M.glass, 0.07);
      vBox(g, 1.45, 0.4, 0.02, M.glass, 0, 0.76, -2.11);
      vBox(g, 1.2, 0.34, 0.04, M.dark, 0, 0.12, 2.13);
      for (let i = -3; i <= 3; i++) vBox(g, 0.045, 0.3, 0.03, M.chrome, i * 0.15, 0.12, 2.155);
      vBox(g, 2.0, 0.2, 0.28, M.plastic, 0, -0.22, 2.16);
      vBox(g, 1.98, 0.2, 0.24, M.plastic, 0, -0.22, -2.13);
      vCyl(g, 0.38, 0.38, 0.24, 22, M.rubber, 0, 0.5, -2.3, 'z');
      vCyl(g, 0.22, 0.22, 0.26, 12, M.metal, 0, 0.5, -2.3, 'z');
      for (const z of [-1.5, -0.75, 0.0]) vBox(g, 1.5, 0.04, 0.05, M.dark, 0, 1.27, z);
      vBox(g, 1.25, 0.1, 0.1, M.dark, 0, 1.33, 0.15);
      for (let i = -1.5; i <= 1.5; i++) vCyl(g, 0.06, 0.06, 0.05, 10, M.light, i * 0.3, 1.33, 0.21, 'z');
      vTube(g, new V3(-0.95, 0.35, 0.72), new V3(-0.95, 1.12, 0.36), 0.055, M.dark);
    },
  },
  {
    id: 'goliath', name: 'Goliath', cls: 'Monster Truck',
    desc: 'Giant tyres, four-wheel steering and enormous torque. Crushes everything, tips over easily.',
    colors: [0x1d4fd8, 0xd8261d, 0x111214, 0x8f22c8, 0x2ea84a, 0xf2c41a],
    mass: 3000, dims: { w: 2.6, h: 2.2, l: 4.7 }, inertiaMul: 1.4,
    hull: { x: 1.05, y0: 0.6, y1: 2.1, z0: -2.35, z1: 2.4 },
    engine: { power: 430000, force: 36000, top: 38, reverseTop: 12, nitro: 1.5 },
    brake: 3000 * 8, grip: 1.1, rearGrip: 1.0, steer: 0.55, steerFalloff: 18, tireRoll: 0.45, air: 3.5,
    susp: { rest: 0.7, freq: 1.15, zeta: 0.38, antiRoll: 0.35 },
    wheels: [
      { x: 1.42, y: 0.25, z: 1.6, r: 0.95, w: 0.72, steer: 1, drive: true },
      { x: -1.42, y: 0.25, z: 1.6, r: 0.95, w: 0.72, steer: 1, drive: true },
      { x: 1.42, y: 0.25, z: -1.6, r: 0.95, w: 0.72, steer: -0.45, drive: true },
      { x: -1.42, y: 0.25, z: -1.6, r: 0.95, w: 0.72, steer: -0.45, drive: true },
    ],
    wheelStyle: 'monster', sound: 0.7,
    cam: { dist: 10.5, height: 4.0, look: 1.6, hood: [0, 1.95, 1.05] },
    stats: { speed: 0.58, accel: 0.75, grip: 0.68, weight: 0.85 },
    build(g, M) {
      vProfile(g, [[-2.3, 0.75], [2.25, 0.75], [2.38, 1.0], [2.32, 1.32], [1.0, 1.4], [0.78, 1.45], [0.5, 2.05],
        [-0.72, 2.08], [-0.82, 1.45], [-2.32, 1.45], [-2.38, 1.05]], 1.96, 0.07, M.paint);
      vBox(g, 1.1, 0.32, 4.3, M.dark, 0, 0.55, 0);
      for (const s of [-1, 1]) {
        vPanel(g, [[0.62, 1.52], [0.45, 1.98], [-0.66, 2.0], [-0.72, 1.52]], s * 1.055, M.glass);
        for (const z of [1.6, -1.6]) {
          vTube(g, new V3(s * 0.55, 0.75, z + 0.25), new V3(s * 1.0, -0.15, z + 0.25), 0.07, M.chrome);
          vTube(g, new V3(s * 0.55, 0.75, z - 0.25), new V3(s * 1.0, -0.15, z - 0.25), 0.07, M.chrome);
        }
        vCyl(g, 0.08, 0.08, 1.3, 12, M.chrome, s * 0.62, 2.0, -0.98);
        vCyl(g, 0.15, 0.15, 0.06, 16, M.light, s * 0.7, 1.12, 2.4, 'z');
        vBox(g, 0.18, 0.2, 0.04, M.tail, s * 0.8, 1.2, -2.4);
        vTube(g, new V3(s * 0.85, 1.48, -0.95), new V3(s * 0.85, 2.15, -1.2), 0.05, M.dark);
      }
      vSlab(g, [0.8, 1.5], [0.52, 2.0], 1.8, 0.03, M.glass, 0.08);
      vBox(g, 1.6, 0.4, 0.02, M.glass, 0, 1.75, -0.86);
      vBox(g, 1.8, 0.08, 1.4, M.dark, 0, 1.53, -1.55);
      vTube(g, new V3(-0.85, 2.15, -1.2), new V3(0.85, 2.15, -1.2), 0.05, M.dark);
      vBox(g, 2.3, 0.22, 0.2, M.chrome, 0, 0.86, 2.46);
      vBox(g, 2.3, 0.22, 0.2, M.chrome, 0, 0.86, -2.46);
      vBox(g, 1.3, 0.32, 0.04, M.chrome, 0, 1.12, 2.41);
      vBox(g, 1.5, 0.12, 0.2, M.dark, 0, 2.2, -0.1);
      for (let i = -2; i <= 2; i++) vCyl(g, 0.06, 0.06, 0.05, 10, M.light, i * 0.28, 2.2, 0.0, 'z');
    },
  },
  {
    id: 'sandviper', name: 'Sandviper', cls: 'Dune Buggy',
    desc: 'Featherweight tube-frame buggy. Rear-drive, twitchy and insanely quick in the air.',
    colors: [0xf26b1d, 0x1ab0c8, 0xd9e021, 0xe0245e, 0xf0f0f0, 0x3a3a3a],
    mass: 850, dims: { w: 1.5, h: 1.4, l: 3.7 }, inertiaMul: 1.6,
    hull: { x: 0.6, y0: -0.2, y1: 1.22, z0: -1.65, z1: 2.05 },
    engine: { power: 150000, force: 9800, top: 47, reverseTop: 10, nitro: 1.7 },
    brake: 850 * 10, grip: 1.0, rearGrip: 0.86, mudFloat: 2.2, steer: 0.62, steerFalloff: 22, tireRoll: 0.4, air: 6,
    susp: { rest: 0.42, freq: 1.5, zeta: 0.4, antiRoll: 0.4 },
    wheels: [
      { x: 0.86, y: 0.0, z: 1.32, r: 0.36, w: 0.26, steer: 1, drive: false },
      { x: -0.86, y: 0.0, z: 1.32, r: 0.36, w: 0.26, steer: 1, drive: false },
      { x: 0.86, y: 0.06, z: -1.22, r: 0.42, w: 0.38, steer: 0, drive: true },
      { x: -0.86, y: 0.06, z: -1.22, r: 0.42, w: 0.38, steer: 0, drive: true },
    ],
    wheelStyle: 'offroad', sound: 1.25,
    cam: { dist: 6.5, height: 2.3, look: 0.8, hood: [0.24, 1.0, -0.1] },
    stats: { speed: 0.78, accel: 0.8, grip: 0.6, weight: 0.2 },
    build(g, M) {
      vProfile(g, [[-1.55, -0.22], [1.55, -0.22], [2.0, -0.02], [1.95, 0.14], [1.0, 0.22], [0.35, 0.28], [-0.3, 0.42], [-1.55, 0.42]],
        1.1, 0.05, M.paint);
      const C = M.dark;
      for (const s of [-1, 1]) {
        vBox(g, 0.42, 0.55, 0.1, M.seat, s * 0.24, 0.68, -0.62, -0.15);
        vBox(g, 0.42, 0.1, 0.45, M.seat, s * 0.24, 0.47, -0.35);
        vTube(g, new V3(s * 0.5, 0.25, 0.75), new V3(s * 0.42, 1.2, 0.0), 0.045, C);
        vTube(g, new V3(s * 0.42, 1.2, 0.0), new V3(s * 0.42, 1.18, -0.85), 0.045, C);
        vTube(g, new V3(s * 0.55, 0.42, -0.95), new V3(s * 0.42, 1.18, -0.85), 0.045, C);
        vTube(g, new V3(s * 0.42, 1.18, -0.85), new V3(s * 0.3, 0.55, -1.6), 0.04, C);
        vTube(g, new V3(s * 0.62, -0.1, 0.9), new V3(s * 0.62, -0.1, -0.9), 0.04, C);
        vTube(g, new V3(s * 0.5, -0.05, 1.32), new V3(s * 0.75, -0.3, 1.32), 0.035, M.metal);
        vTube(g, new V3(s * 0.5, 0.05, -1.22), new V3(s * 0.75, -0.24, -1.22), 0.04, M.metal);
        vCyl(g, 0.09, 0.09, 0.05, 12, M.light, s * 0.3, 0.1, 2.0, 'z');
        vBox(g, 0.1, 0.1, 0.03, M.tail, s * 0.45, 0.4, -1.62);
        vCyl(g, 0.05, 0.06, 0.6, 10, M.chrome, s * 0.15, 0.55, -1.8, 'z');
      }
      vTube(g, new V3(-0.42, 1.2, 0.0), new V3(0.42, 1.2, 0.0), 0.045, C);
      vTube(g, new V3(-0.42, 1.18, -0.85), new V3(0.42, 1.18, -0.85), 0.045, C);
      vTube(g, new V3(-0.45, -0.05, 2.0), new V3(0.45, -0.05, 2.0), 0.045, C);
      vBox(g, 0.7, 0.4, 0.6, M.metal, 0, 0.62, -1.25);
      vBox(g, 0.55, 0.12, 0.45, M.dark, 0, 0.88, -1.25);
      const sw = vMesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16), M.dark);
      sw.position.set(0.24, 0.75, 0.12); sw.rotation.x = -0.5; g.add(sw);
      vBox(g, 0.7, 0.1, 0.12, M.dark, 0, 1.28, 0.0);
      for (const s of [-1, 1]) vCyl(g, 0.07, 0.07, 0.06, 10, M.light, s * 0.18, 1.28, 0.07, 'z');
      vSlab(g, [1.0, 0.24], [0.6, 0.55], 0.8, 0.02, M.glass, 0.03);
    },
  },
  {
    id: 'raider', name: 'Rally Raider', cls: 'Rally Hatchback',
    desc: 'Turbocharged AWD rally car. Stiff, grippy and fastest when it stays on the ground.',
    colors: [0xf2f2f2, 0x0d5ec2, 0xe32b2b, 0xffd21f, 0x14b38a, 0x111111],
    mass: 1250, dims: { w: 1.8, h: 1.3, l: 4.0 }, inertiaMul: 1.45,
    hull: { x: 0.88, y0: -0.2, y1: 0.92, z0: -2.0, z1: 2.1 },
    engine: { power: 235000, force: 13500, top: 52, reverseTop: 12, nitro: 1.55 },
    brake: 1250 * 11, grip: 1.25, rearGrip: 0.9, steer: 0.55, steerFalloff: 26, tireRoll: 0.3, air: 4,
    susp: { rest: 0.32, freq: 1.8, zeta: 0.5, antiRoll: 0.9 },
    wheels: [
      { x: 0.8, y: 0.0, z: 1.3, r: 0.35, w: 0.25, steer: 1, drive: true },
      { x: -0.8, y: 0.0, z: 1.3, r: 0.35, w: 0.25, steer: 1, drive: true },
      { x: 0.8, y: 0.0, z: -1.25, r: 0.35, w: 0.25, steer: 0, drive: true },
      { x: -0.8, y: 0.0, z: -1.25, r: 0.35, w: 0.25, steer: 0, drive: true },
    ],
    wheelStyle: 'rally', sound: 1.15,
    cam: { dist: 6.8, height: 2.2, look: 0.7, hood: [0, 0.75, 1.0] },
    stats: { speed: 0.9, accel: 0.78, grip: 0.9, weight: 0.38 },
    build(g, M) {
      const arches = [{ z: -1.25, r: 0.45 }, { z: 1.3, r: 0.45 }];
      vProfile(g, archProfile(-0.24, -2.0, 1.98, arches,
        [[2.08, -0.08], [2.08, 0.22], [0.95, 0.36], [0.2, 0.86], [-1.35, 0.9], [-1.88, 0.68], [-2.02, 0.2]]),
        1.74, 0.07, M.paint);
      for (const s of [-1, 1]) {
        vPanel(g, [[0.62, 0.43], [0.18, 0.82], [-0.45, 0.84], [-0.45, 0.43]], s * 0.935, M.glass);
        vPanel(g, [[-0.58, 0.43], [-0.58, 0.84], [-1.3, 0.86], [-1.72, 0.6], [-1.72, 0.43]], s * 0.935, M.glass);
        vBox(g, 0.22, 0.12, 0.05, M.light, s * 0.6, 0.18, 2.12);
        vBox(g, 0.2, 0.14, 0.04, M.tail, s * 0.72, 0.4, -2.06);
        vBox(g, 0.3, 0.25, 0.02, M.dark, s * 0.78, -0.36, -1.75);
        vBox(g, 0.05, 0.4, 0.4, M.paint, s * 0.7, 1.07, -1.72);
        vBox(g, 0.06, 0.1, 0.16, M.dark, s * 0.97, 0.52, 0.55);
        vPanel(g, [[-0.05, 0.05], [0.25, 0.05], [0.25, 0.35], [-0.05, 0.35]], s * 0.94, M.stripe);
      }
      vSlab(g, [0.93, 0.4], [0.22, 0.85], 1.6, 0.03, M.glass, 0.08);
      vSlab(g, [-1.38, 0.88], [-1.86, 0.67], 1.5, 0.03, M.glass, 0.08);
      vSlab(g, [2.06, 0.25], [0.97, 0.38], 0.34, 0.012, M.stripe, 0.075);
      vBox(g, 0.34, 0.012, 1.5, M.stripe, 0, 0.965, -0.55);
      vBox(g, 1.62, 0.05, 0.38, M.paint, 0, 1.28, -1.78);
      vBox(g, 0.85, 0.16, 0.04, M.dark, 0, 0.05, 2.14);
      vBox(g, 1.9, 0.16, 0.2, M.dark, 0, -0.18, 2.1);
      for (let i = -1.5; i <= 1.5; i++) vCyl(g, 0.09, 0.09, 0.08, 14, M.light, i * 0.26, 0.33, 2.05, 'z');
      vBox(g, 0.45, 0.08, 0.32, M.dark, 0, 0.97, 0.1);
    },
  },
  {
    id: 'ironhide', name: 'Ironhide 6x6', cls: 'Military Truck',
    desc: 'Six-wheel-drive expedition truck. Slow, massive and almost impossible to stop on a climb.',
    colors: [0x4b5a33, 0x8a7a55, 0x2e3a44, 0xd9d4c4, 0x7a2e22, 0x1e1e1e],
    mass: 5200, dims: { w: 2.4, h: 2.4, l: 6.1 }, inertiaMul: 1.4,
    hull: { x: 1.15, y0: 0.5, y1: 2.4, z0: -3.0, z1: 3.25 },
    engine: { power: 430000, force: 56000, top: 31, reverseTop: 9, nitro: 1.4 },
    brake: 5200 * 8, grip: 1.15, rearGrip: 1.0, steer: 0.5, steerFalloff: 16, tireRoll: 0.4, air: 2.2,
    susp: { rest: 0.48, freq: 1.35, zeta: 0.45, antiRoll: 0.6 },
    wheels: [
      { x: 1.08, y: 0.1, z: 2.15, r: 0.62, w: 0.46, steer: 1, drive: true },
      { x: -1.08, y: 0.1, z: 2.15, r: 0.62, w: 0.46, steer: 1, drive: true },
      { x: 1.08, y: 0.1, z: -0.75, r: 0.62, w: 0.46, steer: 0, drive: true },
      { x: -1.08, y: 0.1, z: -0.75, r: 0.62, w: 0.46, steer: 0, drive: true },
      { x: 1.08, y: 0.1, z: -2.05, r: 0.62, w: 0.46, steer: 0, drive: true },
      { x: -1.08, y: 0.1, z: -2.05, r: 0.62, w: 0.46, steer: 0, drive: true },
    ],
    wheelStyle: 'military', sound: 0.6,
    cam: { dist: 13, height: 4.6, look: 1.6, hood: [0, 1.95, 2.85] },
    stats: { speed: 0.42, accel: 0.55, grip: 0.82, weight: 1.0 },
    build(g, M) {
      vProfile(g, [[1.0, 0.75], [3.05, 0.75], [3.15, 1.25], [2.75, 1.4], [2.45, 2.3], [1.0, 2.35]], 2.2, 0.06, M.paint);
      vSlab(g, [2.73, 1.45], [2.47, 2.22], 2.0, 0.03, M.glass, 0.075);
      vBox(g, 1.1, 0.3, 6.0, M.dark, 0, 0.55, 0.1);
      vBox(g, 2.3, 0.55, 3.8, M.paint, 0, 1.02, -1.05);
      const cover = new THREE.CylinderGeometry(1.12, 1.12, 3.7, 20, 1, false, Math.PI / 2, Math.PI);
      cover.rotateX(Math.PI / 2);
      const cm = vMesh(cover, M.cloth); cm.position.set(0, 1.3, -1.05); g.add(cm);
      for (const z of [-2.7, -1.6, -0.5, 0.6]) {
        const rib = vMesh(new THREE.TorusGeometry(1.13, 0.03, 4, 16, Math.PI), M.dark);
        rib.position.set(0, 1.3, z); g.add(rib);
      }
      for (const s of [-1, 1]) {
        vPanel(g, [[2.65, 1.5], [2.43, 2.2], [1.55, 2.22], [1.55, 1.5]], s * 1.165, M.glass);
        for (const z of [2.15, -0.75, -2.05]) vBox(g, 0.6, 0.06, 1.45, M.dark, s * 1.08, 0.82, z);
        vCyl(g, 0.28, 0.28, 1.0, 14, M.metal, s * 0.85, 0.55, 0.45, 'z');
        vCyl(g, 0.12, 0.12, 0.06, 14, M.light, s * 0.85, 1.05, 3.2, 'z');
        vBox(g, 0.16, 0.16, 0.04, M.tail, s * 1.0, 0.85, -2.98);
        vBox(g, 0.06, 0.25, 0.2, M.dark, s * 1.2, 1.9, 2.55);
      }
      for (let i = -3; i <= 3; i++) vBox(g, 0.06, 0.3, 0.03, M.dark, i * 0.14, 1.05, 3.19);
      vBox(g, 2.3, 0.3, 0.25, M.dark, 0, 0.82, 3.25);
      vCyl(g, 0.12, 0.12, 0.5, 12, M.metal, 0, 0.82, 3.4, 'x');
      vCyl(g, 0.07, 0.07, 1.5, 10, M.chrome, -1.0, 2.0, 0.9);
      vCyl(g, 0.48, 0.48, 0.3, 20, M.rubber, 0, 1.75, 0.62, 'z');
      vBox(g, 2.2, 0.08, 0.2, M.dark, 0, 2.4, 2.0);
    },
  },
];
