'use strict';
// ---------- Vehicle definitions + procedural models ----------
// Local space: +z forward, +y up, +x = LEFT side, -x = RIGHT side. Origin = centre of mass.

const V3 = THREE.Vector3;

function makeVehicleMaterials(paintHex, night) {
  return {
    paint: REAL.bodywork(new THREE.MeshPhysicalMaterial({ color: paintHex, metalness: 0.4, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.1 }), 0.6),
    dark: new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.7, metalness: 0.25 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe6e9ee, metalness: 1, roughness: 0.16 }),
    metal: REAL.bodywork(new THREE.MeshStandardMaterial({ color: 0x8c9198, metalness: 0.85, roughness: 0.38 }), 0.7),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x6a8aa0, metalness: 0.2, roughness: 0.04, transparent: true, opacity: 0.22, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.94, side: THREE.DoubleSide }),
    light: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: night ? 8 : 1.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a0a, emissiveIntensity: night ? 4 : 0.9 }),
    accent: REAL.bodywork(new THREE.MeshStandardMaterial({ color: 0xf0f0f0, roughness: 0.45, metalness: 0.1 }), 0.6),
    stripe: new THREE.MeshStandardMaterial({ color: 0xff6a14, roughness: 0.4, metalness: 0.1 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.95 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x5a5e40, roughness: 1, side: THREE.DoubleSide }),
    rim: REAL.bodywork(new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 }), 0.7),
    // the driver
    skin: new THREE.MeshStandardMaterial({ color: pick(SKIN_TONES), roughness: 0.75 }),
    shirt: new THREE.MeshStandardMaterial({ color: pick(SHIRT_COLORS), roughness: 0.9 }),
    pants: new THREE.MeshStandardMaterial({ color: pick([0x2c3a52, 0x3a3328, 0x26282c, 0x4a4f3a]), roughness: 0.95 }),
    hat: new THREE.MeshStandardMaterial({ color: pick(HAT_COLORS), roughness: 0.4, metalness: 0.1 }),
    hair: new THREE.MeshStandardMaterial({ color: pick([0x1a1410, 0x3a2414, 0x101010, 0x6a4a2a]), roughness: 0.9 }),
  };
}

const SKIN_TONES = [0xf2cfb0, 0xe0b090, 0xc68c62, 0xa06a44, 0x7a4a2e, 0x5a3622];
const SHIRT_COLORS = [0xe8e4da, 0x2a6ac8, 0xd23a2a, 0x2a8a4a, 0xf0b020, 0x6a3a9a, 0x1a1a1e, 0xe86a20];
const HAT_COLORS = [0xf2f2f2, 0xe03a1e, 0x1e6ae0, 0xf2c21a, 0x22a85a, 0x111111, 0xff7a1a];
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

// ---------- the driver: a little seated person with a steering wheel ----------
// d = { x, y (hip height), z, s (scale), hat: 'helmet' | 'cap' | 'turban' | 'none', noWheel, noSeat }
function buildDriver(g, d, M) {
  const root = new THREE.Group();
  root.position.set(d.x, d.y, d.z); root.scale.setScalar(d.s || 1);
  g.add(root);
  // seat
  if (!d.noSeat) {
    vBox(root, 0.48, 0.1, 0.46, M.seat, 0, -0.08, 0.06);
    vBox(root, 0.48, 0.62, 0.1, M.seat, 0, 0.26, -0.2, -0.14);
  }
  // legs: thighs forward, shins down to the pedals
  for (const s of [-1, 1]) {
    vBox(root, 0.15, 0.15, 0.46, M.pants, s * 0.1, 0.04, 0.2);
    vBox(root, 0.13, 0.4, 0.14, M.pants, s * 0.1, -0.14, 0.44, 0.22);
  }
  // torso, leaning back a touch
  const torso = vCyl(root, 0.15, 0.19, 0.5, 10, M.shirt, 0, 0.32, -0.05);
  torso.rotation.x = -0.12;
  vBox(root, 0.42, 0.12, 0.2, M.shirt, 0, 0.52, -0.08);
  // head group (turns with the steering)
  const head = new THREE.Group(); head.position.set(0, 0.6, -0.07); root.add(head);
  vCyl(head, 0.055, 0.065, 0.12, 8, M.skin, 0, 0.02, 0);
  const skull = vMesh(new THREE.SphereGeometry(0.125, 14, 10), M.skin);
  skull.position.y = 0.16; skull.scale.set(0.95, 1.05, 1); head.add(skull);
  vBox(head, 0.03, 0.035, 0.02, M.dark, 0.045, 0.18, 0.118);
  vBox(head, 0.03, 0.035, 0.02, M.dark, -0.045, 0.18, 0.118);
  vBox(head, 0.032, 0.05, 0.05, M.skin, 0, 0.14, 0.125);
  const hat = d.hat || 'helmet';
  if (hat === 'helmet') {
    const h = vMesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), M.hat);
    h.position.y = 0.16; head.add(h);
    vBox(head, 0.2, 0.06, 0.02, M.dark, 0, 0.19, 0.142);          // visor
    vBox(head, 0.3, 0.025, 0.03, M.hat, 0, 0.27, 0, 0, Math.PI / 2); // stripe
  } else if (hat === 'cap') {
    const h = vMesh(new THREE.SphereGeometry(0.133, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), M.hat);
    h.position.y = 0.19; head.add(h);
    vBox(head, 0.2, 0.02, 0.13, M.hat, 0, 0.215, 0.14, -0.15);       // brim
  } else if (hat === 'turban') {
    for (let i = 0; i < 3; i++) {
      const t = vMesh(new THREE.TorusGeometry(0.11 - i * 0.02, 0.045, 8, 16), M.hat);
      t.rotation.x = Math.PI / 2 - 0.25; t.position.set(0, 0.24 + i * 0.045, -0.01 - i * 0.008); head.add(t);
    }
    const top = vMesh(new THREE.SphereGeometry(0.08, 10, 8), M.hat); top.position.set(0, 0.33, -0.03); head.add(top);
    vBox(head, 0.14, 0.03, 0.03, M.hair, 0, 0.105, 0.13);           // moustache
  } else {
    const h = vMesh(new THREE.SphereGeometry(0.13, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), M.hair);
    h.position.y = 0.17; head.add(h);
  }
  // arms reaching for the wheel
  const hands = [];
  for (const s of [-1, 1]) {
    const sh = new V3(s * 0.2, 0.5, -0.06), el = new V3(s * 0.24, 0.32, 0.18), hd = new V3(s * 0.15, 0.42, 0.4);
    vTube(root, sh, el, 0.055, M.shirt);
    vTube(root, el, hd, 0.045, M.skin);
    const hand = vMesh(new THREE.SphereGeometry(0.05, 8, 6), M.skin); hand.position.copy(hd); root.add(hand);
    hands.push(hand);
  }
  let wheel = null;
  if (!d.noWheel) {
    const tilt = new THREE.Group(); tilt.position.set(0, 0.42, 0.44); tilt.rotation.x = 0.4; root.add(tilt);
    wheel = new THREE.Group(); tilt.add(wheel);
    wheel.add(vMesh(new THREE.TorusGeometry(0.17, 0.022, 6, 20), M.dark));
    vBox(wheel, 0.3, 0.03, 0.02, M.dark, 0, 0, 0);
    vCyl(wheel, 0.035, 0.035, 0.05, 8, M.metal, 0, 0, 0, 'z');
    vCyl(tilt, 0.03, 0.03, 0.35, 6, M.dark, 0, 0, 0.18, 'z');
  }
  return { root, head, wheel };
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
// Open greenhouse: roof slab + pillars only, so the glass is see-through and the driver shows.
// a0/a1 = windshield bottom/top [z, y], c1/c0 = rear top/bottom, bz = extra B-pillar positions
function vCabin(g, w, a0, a1, c1, c0, mat, bz = []) {
  vSlab(g, a1, c1, w, 0.08, mat, 0.04);
  const x = w / 2 - 0.05;
  for (const s of [-1, 1]) {
    vTube(g, new V3(s * x, a0[1], a0[0]), new V3(s * x, a1[1], a1[0]), 0.055, mat);
    vTube(g, new V3(s * x, c0[1], c0[0]), new V3(s * x, c1[1], c1[0]), 0.07, mat);
    for (const z of bz) {
      const t = (z - a1[0]) / (c1[0] - a1[0]), top = a1[1] + (c1[1] - a1[1]) * t;
      vBox(g, 0.08, top - a0[1], 0.1, mat, s * x, (top + a0[1]) / 2, z);
    }
  }
}
// Exterior door: shut-line gaps, a chrome pull handle and a key lock (x = outer skin, zF/zB door edges)
function vDoor(g, x, zF, zB, yTop, yBot, M, handleY) {
  const sd = Math.sign(x), ox = x + sd * 0.004, h = yTop - yBot;
  for (const z of [zF, zB]) vBox(g, 0.006, h, 0.012, M.dark, ox, (yTop + yBot) / 2, z);
  vBox(g, 0.006, 0.012, zF - zB, M.dark, ox, yBot + 0.02, (zF + zB) / 2);
  const hy = handleY ?? yTop - 0.16, hz = zB + 0.2;
  vBox(g, 0.025, 0.035, 0.16, M.chrome, ox + sd * 0.012, hy, hz);
  vBox(g, 0.012, 0.05, 0.2, M.dark, ox + sd * 0.002, hy, hz);
  vCyl(g, 0.014, 0.014, 0.02, 8, M.chrome, ox + sd * 0.01, hy, hz + 0.14, 'x');
}
// Side wall of a hollow cabin, between z0 and z1, from yBot up to the beltline
function vSideWall(g, x, z0, z1, yBot, yTop, mat) {
  vBox(g, 0.06, yTop - yBot, z1 - z0, mat, x, (yTop + yBot) / 2, (z0 + z1) / 2);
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
    driver: { x: 0.42, y: 0.15, z: -0.3, s: 0.92, hat: 'cap' },
    cab: { w: 1.7, belt: 0.55, dashZ: 0.44, floor: -0.14, passenger: true, door: [-0.66, 0.44], mirror: [0.97, 0.27],
      bench: { w: 1.5, y: 0.36, z: -0.98 }, cargo: [-1.62, 0.36, 1.6], trim: 'paint' },
    under: { y: -0.37 },
    build(g, M) {
      const arches = [{ z: -1.3, r: 0.55 }, { z: 1.33, r: 0.55 }];
      // hollow tub: bonnet, firewall, cabin floor, rear seat/cargo deck, tailgate
      vProfile(g, archProfile(-0.3, -2.0, 1.98, arches,
        [[2.06, -0.12], [2.08, 0.34], [0.78, 0.44], [0.56, 0.5], [0.5, 0.5], [0.5, -0.2], [-0.72, -0.2], [-0.72, 0.3],
          [-1.92, 0.3], [-1.92, 0.56], [-1.96, 0.56], [-2.03, 0.3]]),
        1.84, 0.06, M.paint);
      for (const s of [-1, 1]) {
        vSideWall(g, s * 0.89, -0.66, 0.5, -0.3, 0.56, M.paint);
        vSideWall(g, s * 0.89, -1.96, -0.66, 0.28, 0.56, M.paint);
        vDoor(g, s * 0.92, 0.42, -0.6, 0.54, -0.28, M);
        vDoor(g, s * 0.92, -0.62, -1.42, 0.54, -0.1, M);
        vCyl(g, 0.07, 0.07, 0.02, 14, M.dark, s * 0.925, 0.3, -1.68, 'x');   // fuel cap
        vBox(g, 0.05, 0.05, 0.12, M.dark, s * 0.6, -0.42, 2.12);            // tow hooks
      }
      vCabin(g, 1.86, [0.56, 0.5], [0.3, 1.08], [-1.74, 1.1], [-1.97, 0.56], M.paint, [-0.6]);
      vSlab(g, [-1.74, 1.08], [-1.96, 0.58], 1.6, 0.03, M.glass, -0.02);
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
    driver: { x: 0.45, y: 1.15, z: -0.3, s: 0.95, hat: 'helmet' },
    cab: { w: 1.8, belt: 1.52, dashZ: 0.65, floor: 0.92, passenger: true, bucket: true, harness: true,
      door: [-0.69, 0.65], mirror: [1.96, 0.42], trim: 'carbon' },
    under: { y: 0.62 },
    build(g, M) {
      vProfile(g, [[-2.3, 0.75], [2.25, 0.75], [2.38, 1.0], [2.32, 1.32], [1.0, 1.4], [0.78, 1.47],
        [0.72, 1.47], [0.72, 0.85], [-0.76, 0.85], [-0.76, 1.47],
        [-0.82, 1.47], [-2.32, 1.45], [-2.38, 1.05]], 1.96, 0.07, M.paint);
      for (const s of [-1, 1]) {
        vSideWall(g, s * 0.95, -0.76, 0.72, 0.75, 1.54, M.paint);
        vDoor(g, s * 0.98, 0.66, -0.7, 1.52, 0.8, M);
      }
      vCabin(g, 2.06, [0.78, 1.47], [0.5, 2.06], [-0.72, 2.08], [-0.82, 1.47], M.paint);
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
    driver: { x: 0.24, y: 0.38, z: -0.38, s: 0.85, hat: 'helmet', noWheel: true, noSeat: true },
    cab: { open: true, w: 0.8, belt: 0.6, dashZ: 0.5, floor: 0.3, passenger: true, bucket: true, harness: true, plate: true, trim: 'alu' },
    under: { y: -0.28, independent: true, rearEngine: true, noTank: true, noExhaust: true },
    build(g, M) {
      vProfile(g, [[-1.55, -0.22], [1.55, -0.22], [2.0, -0.02], [1.95, 0.14], [1.0, 0.22], [0.35, 0.28], [-0.3, 0.42], [-1.55, 0.42]],
        1.1, 0.05, M.paint);
      const C = M.dark;
      for (const s of [-1, 1]) {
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
      sw.position.set(0.24, 0.74, 0.02); sw.rotation.x = 0.45; g.add(sw);
      vBox(sw, 0.3, 0.03, 0.02, M.dark, 0, 0, 0);
      vTube(g, new V3(0.24, 0.74, 0.02), new V3(0.24, 0.56, 0.36), 0.022, M.dark);   // steering column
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
    driver: { x: 0.4, y: 0.05, z: -0.4, s: 0.92, hat: 'helmet' },
    cab: { w: 1.6, belt: 0.47, dashZ: 0.68, floor: -0.05, passenger: true, bucket: true, harness: true,
      door: [-0.71, 0.68], mirror: [0.8, 0.3], cage: [0.85, 0.2, -1.3, 0.35], trim: 'carbon' },
    under: { y: -0.3, independent: true },
    build(g, M) {
      const arches = [{ z: -1.25, r: 0.45 }, { z: 1.3, r: 0.45 }];
      vProfile(g, archProfile(-0.24, -2.0, 1.98, arches,
        [[2.08, -0.08], [2.08, 0.22], [0.95, 0.36], [0.93, 0.42], [0.75, 0.42], [0.75, -0.12], [-0.78, -0.12],
          [-0.78, 0.26], [-1.8, 0.26], [-1.8, 0.45], [-1.86, 0.45], [-2.02, 0.2]]),
        1.74, 0.07, M.paint);
      for (const s of [-1, 1]) {
        vSideWall(g, s * 0.84, -0.78, 0.75, -0.24, 0.49, M.paint);
        vSideWall(g, s * 0.84, -1.86, -0.78, 0.22, 0.49, M.paint);
        vDoor(g, s * 0.87, 0.7, -0.5, 0.47, -0.2, M);
        vDoor(g, s * 0.87, -0.54, -1.2, 0.47, -0.05, M);
        vBox(g, 0.05, 0.12, 0.05, M.accent, s * 0.5, -0.3, 2.1);    // tow strap loops
      }
      vCabin(g, 1.86, [0.93, 0.42], [0.2, 0.87], [-1.36, 0.9], [-1.87, 0.5], M.paint, [-0.52]);
      vBox(g, 1.7, 0.2, 0.06, M.paint, 0, 0.55, -1.85);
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
    driver: { x: 0.5, y: 1.2, z: 1.75, hat: 'cap' },
    cab: { w: 2.04, belt: 1.5, dashZ: 2.63, gaugeLift: 0.1, floor: 0.96, passenger: true, door: [1.12, 2.63], mirror: [2.2, 2.2], trim: 'alu' },
    under: { y: 0.55, noTank: true, railX: 0.5, noPan: true },
    build(g, M) {
      vProfile(g, [[1.0, 0.75], [3.05, 0.75], [3.15, 1.25], [2.75, 1.45], [2.69, 1.45], [2.69, 0.9], [1.06, 0.9], [1.06, 1.47],
        [1.0, 1.47]], 2.2, 0.06, M.paint);
      for (const s of [-1, 1]) {
        vSideWall(g, s * 1.07, 1.06, 2.69, 0.75, 1.51, M.paint);
        vDoor(g, s * 1.1, 2.6, 1.15, 1.5, 0.8, M);
      }
      vCabin(g, 2.26, [2.75, 1.45], [2.45, 2.32], [1.0, 2.36], [1.0, 1.45], M.paint);
      vBox(g, 2.2, 0.9, 0.08, M.paint, 0, 1.9, 1.04);
      for (const s of [-1, 1]) vBox(g, 0.06, 0.9, 0.55, M.paint, s * 1.1, 1.9, 1.3);
      vSlab(g, [2.73, 1.45], [2.47, 2.22], 2.0, 0.03, M.glass, 0.075);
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
  {
    id: 'hauler', name: 'Highway Hauler', cls: 'Painted Lorry',
    desc: 'A hand-painted highway lorry with a wooden cargo bed, chrome horns and tassels. Heavy, rear-drive and full of character.',
    colors: [0xf0a21a, 0xd8341e, 0x1f8a4a, 0x2a56c8, 0xe85aa0, 0xf2e8d0],
    mass: 4200, dims: { w: 2.3, h: 2.9, l: 6.6 }, inertiaMul: 1.4,
    hull: { x: 1.1, y0: 0.4, y1: 2.85, z0: -3.3, z1: 3.3 },
    engine: { power: 340000, force: 44000, top: 31, reverseTop: 9, nitro: 1.45 },
    brake: 4200 * 8, grip: 1.1, rearGrip: 0.95, steer: 0.5, steerFalloff: 16, tireRoll: 0.4, air: 2.4,
    susp: { rest: 0.45, freq: 1.3, zeta: 0.42, antiRoll: 0.7 },
    wheels: [
      { x: 1.0, y: 0.1, z: 2.3, r: 0.56, w: 0.34, steer: 1, drive: false },
      { x: -1.0, y: 0.1, z: 2.3, r: 0.56, w: 0.34, steer: 1, drive: false },
      { x: 0.95, y: 0.1, z: -1.75, r: 0.56, w: 0.62, steer: 0, drive: true },
      { x: -0.95, y: 0.1, z: -1.75, r: 0.56, w: 0.62, steer: 0, drive: true },
    ],
    wheelStyle: 'offroad', sound: 0.62,
    cam: { dist: 13.5, height: 4.8, look: 1.8, hood: [0, 2.1, 3.0] },
    stats: { speed: 0.44, accel: 0.48, grip: 0.7, weight: 0.92 },
    driver: { x: -0.5, y: 1.25, z: 1.88, hat: 'turban' },
    cab: { w: 2.04, belt: 1.55, dashZ: 2.65, gaugeLift: 0.1, floor: 0.92, passenger: true, door: [1.48, 2.65], mirror: [2.38, 2.45],
      garland: [2.48, 2.52, 1.7], trim: 'wood' },
    under: { y: 0.5, noTank: true, railX: 0.5, noPan: true },
    build(g, M) {
      M.wood = new THREE.MeshStandardMaterial({ color: 0x8a5a30, roughness: 0.9 });
      M.tarp = new THREE.MeshStandardMaterial({ color: 0x2a5aa8, roughness: 0.95 });
      M.red = new THREE.MeshStandardMaterial({ color: 0xd8261e, roughness: 0.5 });
      M.green = new THREE.MeshStandardMaterial({ color: 0x1e9a48, roughness: 0.5 });
      M.yellow = new THREE.MeshStandardMaterial({ color: 0xf6c81e, roughness: 0.5 });
      M.art = new THREE.MeshStandardMaterial({ map: lorryArt(), roughness: 0.6 });
      // cab with a short nose
      vProfile(g, [[1.35, 0.62], [3.25, 0.62], [3.32, 1.4], [2.78, 1.5], [2.72, 1.5], [2.72, 0.85], [1.41, 0.85], [1.41, 1.52],
        [1.35, 1.52]], 2.2, 0.07, M.paint);
      for (const s of [-1, 1]) {
        vSideWall(g, s * 1.07, 1.41, 2.72, 0.62, 1.57, M.paint);
        vDoor(g, s * 1.1, 2.62, 1.5, 1.55, 0.7, M, 1.42);
      }
      vCabin(g, 2.26, [2.78, 1.5], [2.6, 2.56], [1.35, 2.6], [1.35, 1.5], M.paint);
      vBox(g, 2.2, 1.06, 0.08, M.paint, 0, 2.05, 1.38);
      for (const s of [-1, 1]) vBox(g, 0.06, 1.06, 0.2, M.paint, s * 1.1, 2.05, 1.45);
      vSlab(g, [2.76, 1.52], [2.6, 2.48], 1.95, 0.03, M.glass, 0.08);
      for (const s of [-1, 1]) {
        vPanel(g, [[2.55, 1.55], [2.45, 2.42], [1.55, 2.44], [1.55, 1.55]], s * 1.105, M.glass);
        vFlare(g, s * 1.0, 0.62, 2.3, 0.62, M.dark, 0.08);
        // painted bands down the cab side
        vBox(g, 0.02, 0.1, 1.8, M.red, s * 1.115, 1.3, 2.3);
        vBox(g, 0.02, 0.06, 1.8, M.green, s * 1.115, 1.18, 2.3);
        vBox(g, 0.06, 0.28, 0.2, M.dark, s * 1.16, 2.0, 2.65);  // mirror
        vCyl(g, 0.15, 0.15, 0.06, 16, M.light, s * 0.75, 1.0, 3.32, 'z');
        vCyl(g, 0.19, 0.19, 0.05, 16, M.chrome, s * 0.75, 1.0, 3.3, 'z');
        vBox(g, 0.18, 0.2, 0.05, M.tail, s * 0.9, 0.9, -3.28);
        // chrome horns on the roof
        vCyl(g, 0.05, 0.11, 0.55, 10, M.chrome, s * 0.5, 2.7, 2.75, 'z');
        // mud flaps
        vBox(g, 0.5, 0.55, 0.03, M.dark, s * 0.95, 0.2, -2.45);
        vBox(g, 0.5, 0.08, 0.035, M.yellow, s * 0.95, 0.05, -2.45);
      }
      // grille, bumper and tassels
      for (let i = -4; i <= 4; i++) vBox(g, 0.05, 0.5, 0.03, M.chrome, i * 0.13, 1.05, 3.33);
      vBox(g, 2.3, 0.24, 0.22, M.chrome, 0, 0.62, 3.38);
      const tassel = new THREE.CylinderGeometry(0.05, 0.0, 0.2, 6);
      for (let i = -5; i <= 5; i++) {
        const t = vMesh(tassel, i % 2 ? M.red : M.dark); t.position.set(i * 0.2, 0.42, 3.45); g.add(t);
      }
      // roof visor with a painted crown
      vBox(g, 2.3, 0.1, 0.75, M.paint, 0, 2.66, 2.75);
      vBox(g, 2.0, 0.22, 0.05, M.yellow, 0, 2.5, 2.62);
      vBox(g, 2.0, 0.07, 0.06, M.red, 0, 2.42, 2.63);
      for (let i = -2; i <= 2; i++) vCyl(g, 0.05, 0.05, 0.05, 8, M.light, i * 0.4, 2.74, 3.13, 'z');
      // wooden cargo bed with high painted sides
      vBox(g, 2.3, 0.14, 4.55, M.wood, 0, 0.78, -1.0);
      for (const s of [-1, 1]) {
        vBox(g, 0.08, 1.4, 4.55, M.wood, s * 1.12, 1.55, -1.0);
        vBox(g, 0.02, 0.16, 4.5, M.paint, s * 1.165, 2.12, -1.0);
        vBox(g, 0.02, 0.08, 4.5, M.red, s * 1.165, 1.95, -1.0);
        vBox(g, 0.02, 0.08, 4.5, M.green, s * 1.165, 1.0, -1.0);
        for (const z of [-3.1, -1.9, -0.7, 0.5]) vBox(g, 0.1, 1.42, 0.1, M.dark, s * 1.13, 1.55, z);
      }
      vBox(g, 2.3, 1.4, 0.08, M.wood, 0, 1.55, 1.25);
      vBox(g, 2.3, 1.4, 0.08, M.wood, 0, 1.55, -3.26);
      const art = vMesh(new THREE.PlaneGeometry(2.1, 1.2), M.art);
      art.position.set(0, 1.55, -3.31); art.rotation.y = Math.PI; g.add(art);
      // load under a tarp, tied down
      vBox(g, 2.15, 0.55, 4.3, M.tarp, 0, 2.4, -1.0);
      for (const z of [-2.8, -1.8, -0.8, 0.2]) vBox(g, 2.2, 0.03, 0.04, M.yellow, 0, 2.68, z);
      vCyl(g, 0.28, 0.28, 0.9, 12, M.metal, 0.75, 0.55, 0.4, 'z');
    },
  },
  {
    id: 'bubble', name: 'Pebble', cls: 'Bubble Rover',
    desc: 'A round little rover with a glass bubble roof and fat balloon tyres. Floats over bogs and bounces off everything.',
    colors: [0x3ac8b8, 0xff8a3a, 0xf2d23a, 0xe04a6a, 0x8a6ad8, 0xf4f0e8],
    mass: 1000, dims: { w: 1.9, h: 1.6, l: 3.2 }, inertiaMul: 1.5,
    hull: { x: 0.85, y0: -0.2, y1: 1.4, z0: -1.55, z1: 1.6 },
    engine: { power: 150000, force: 11000, top: 40, reverseTop: 10, nitro: 1.65 },
    brake: 1000 * 10, grip: 1.08, mudFloat: 1.7, steer: 0.66, steerFalloff: 22, tireRoll: 0.38, air: 5,
    susp: { rest: 0.44, freq: 1.35, zeta: 0.38, antiRoll: 0.45 },
    wheels: [
      { x: 0.98, y: -0.02, z: 1.08, r: 0.5, w: 0.5, steer: 1, drive: true },
      { x: -0.98, y: -0.02, z: 1.08, r: 0.5, w: 0.5, steer: 1, drive: true },
      { x: 0.98, y: -0.02, z: -1.05, r: 0.5, w: 0.5, steer: 0, drive: true },
      { x: -0.98, y: -0.02, z: -1.05, r: 0.5, w: 0.5, steer: 0, drive: true },
    ],
    wheelStyle: 'monster', sound: 1.1,
    cam: { dist: 6.8, height: 2.5, look: 0.9, hood: [0, 0.95, 0.75] },
    stats: { speed: 0.55, accel: 0.62, grip: 0.74, weight: 0.3 },
    driver: { x: 0.0, y: 0.47, z: -0.2, s: 0.92, hat: 'none' },
    cab: { open: true, podCenter: true, w: 0.9, belt: 0.62, dashZ: 0.55, floor: 0.05, trim: 'paint' },
    under: { y: -0.3, independent: true, noTank: true },
    build(g, M) {
      // rounded tub, open on top so the little cockpit shows under the bubble
      const OPEN = Math.PI * 0.32;
      const tubGeo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, OPEN, Math.PI - OPEN);
      const tub = vMesh(tubGeo, M.paint);
      tub.scale.set(0.92, 0.5, 1.6); tub.position.y = 0.22; g.add(tub);
      M.shell = new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.8, side: THREE.BackSide });
      const inner = vMesh(tubGeo, M.shell); inner.scale.set(0.9, 0.48, 1.58); inner.position.y = 0.22; g.add(inner);
      const rimY = 0.22 + Math.cos(OPEN) * 0.5;
      // deck ring between the tub lip and the bubble
      const ring = new THREE.Shape(); ring.absellipse(0, 0, 0.92 * Math.sin(OPEN) + 0.02, 1.6 * Math.sin(OPEN) + 0.02, 0, Math.PI * 2);
      const hole = new THREE.Path(); hole.absellipse(0, 0.15, 0.76, 0.92, 0, Math.PI * 2, true); ring.holes.push(hole);
      const deck = vMesh(new THREE.ShapeGeometry(ring, 32).rotateX(-Math.PI / 2), M.paint);
      deck.position.y = rimY; g.add(deck);
      const floorG = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
      const floor = vMesh(floorG, M.dark); floor.scale.set(0.8, 1, 1.4); floor.position.y = 0.05; g.add(floor);
      const band = vMesh(new THREE.TorusGeometry(1, 0.05, 6, 40), M.accent);
      band.rotation.x = Math.PI / 2; band.scale.set(0.94, 1.62, 1); band.position.y = 0.3; g.add(band);
      vBox(g, 1.2, 0.2, 2.4, M.dark, 0, -0.18, 0);
      // glass bubble
      const dome = vMesh(new THREE.SphereGeometry(0.82, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
      dome.scale.set(0.95, 1.06, 1.15); dome.position.set(0, rimY, -0.15); dome.castShadow = false; g.add(dome);
      const rim = vMesh(new THREE.TorusGeometry(0.82, 0.04, 6, 32), M.dark);
      rim.rotation.x = Math.PI / 2; rim.scale.set(0.95, 1.15, 1); rim.position.set(0, rimY, -0.15); g.add(rim);
      for (const s of [-1, 1]) {
        for (const z of [1.08, -1.05]) vFlare(g, s * 0.92, -0.02, z, 0.6, M.paint, 0.1);
        // big round "eye" headlights
        const eye = vMesh(new THREE.SphereGeometry(0.17, 14, 10), M.chrome); eye.position.set(s * 0.42, 0.45, 1.38); g.add(eye);
        vCyl(g, 0.12, 0.12, 0.04, 14, M.light, s * 0.42, 0.45, 1.53, 'z');
        vBox(g, 0.16, 0.1, 0.04, M.tail, s * 0.5, 0.36, -1.58);
      }
      const smile = vMesh(new THREE.TorusGeometry(0.32, 0.035, 6, 16, Math.PI), M.dark);
      smile.rotation.z = Math.PI; smile.position.set(0, 0.2, 1.5); smile.rotation.x = -0.35; g.add(smile);
      // antenna with a ball, spare tyre on the back
      vCyl(g, 0.012, 0.012, 1.0, 5, M.dark, -0.55, 1.0, -0.9);
      const ball = vMesh(new THREE.SphereGeometry(0.07, 10, 8), M.stripe); ball.position.set(-0.55, 1.5, -0.9); g.add(ball);
      vCyl(g, 0.36, 0.36, 0.22, 20, M.rubber, 0, 0.45, -1.6, 'z');
      vCyl(g, 0.18, 0.18, 0.24, 12, M.accent, 0, 0.45, -1.6, 'z');
    },
  },
];

// Back-of-lorry artwork, drawn once on a canvas
let _lorryArt = null;
function lorryArt() {
  if (_lorryArt) return _lorryArt;
  const c = document.createElement('canvas'); c.width = 512; c.height = 288;
  const x = c.getContext('2d');
  x.fillStyle = '#f6c81e'; x.fillRect(0, 0, 512, 288);
  const cols = ['#d8261e', '#1e9a48', '#2a56c8', '#e85aa0'];
  for (let i = 0; i < 16; i++) { x.fillStyle = cols[i % 4]; x.fillRect(i * 32, 0, 32, 22); x.fillRect(i * 32, 266, 32, 22); }
  x.strokeStyle = '#d8261e'; x.lineWidth = 8; x.strokeRect(20, 34, 472, 220);
  // flowers
  for (const [fx, fy] of [[60, 80], [452, 80], [60, 210], [452, 210]]) {
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3; x.fillStyle = cols[k % 4];
      x.beginPath(); x.arc(fx + Math.cos(a) * 16, fy + Math.sin(a) * 16, 11, 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = '#fff'; x.beginPath(); x.arc(fx, fy, 9, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = '#1a1a1a'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 54px Arial, sans-serif'; x.fillText('HORN', 256, 100);
  x.font = 'bold 40px Arial, sans-serif'; x.fillStyle = '#d8261e'; x.fillText('OK', 256, 148);
  x.font = 'bold 54px Arial, sans-serif'; x.fillStyle = '#1a1a1a'; x.fillText('PLEASE', 256, 198);
  x.font = 'bold 22px Arial, sans-serif'; x.fillStyle = '#2a56c8'; x.fillText('USE DIPPER AT NIGHT', 256, 238);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (_lorryArt = t);
}
