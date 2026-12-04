'use strict';
// ---------- Detailed cabins and undersides ----------
// Interior kit (dash, instruments, centre stack, console, seats, door cards, cage, cargo) placed from
// each vehicle's `cab` spec, plus a chassis underside whose axles, springs and driveshafts follow the
// suspension every frame. Static parts are merged per material afterwards to keep draw calls low.

function interiorMaterials(M, night) {
  if (M.leather) return;
  M.trim = new THREE.MeshStandardMaterial({ color: 0x3e3934, roughness: 0.85 });
  M.trimLight = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.9 });
  M.leather = new THREE.MeshStandardMaterial({ color: 0x8a5634, roughness: 0.62 });
  M.fabric = new THREE.MeshStandardMaterial({ color: 0xcdb892, roughness: 1 });
  M.carpet = new THREE.MeshStandardMaterial({ color: 0x3a322b, roughness: 1 });
  M.woodTrim = new THREE.MeshStandardMaterial({ color: 0x9a6236, roughness: 0.45 });
  M.belt = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.9 });
  M.cage = new THREE.MeshStandardMaterial({ color: 0x3c3f44, roughness: 0.8 });
  M.chassis = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.6, metalness: 0.35 });
  M.alu = new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.45, metalness: 0.7 });
  M.spring = new THREE.MeshStandardMaterial({ color: 0xd8461e, roughness: 0.45, metalness: 0.3 });
  M.knob = new THREE.MeshStandardMaterial({ color: 0xc8341e, roughness: 0.4 });
  const gt = gaugeTexture();
  M.gauge = new THREE.MeshStandardMaterial({ map: gt, emissiveMap: gt, emissive: 0xffffff, emissiveIntensity: night ? 1.4 : 0.55, roughness: 0.3 });
  const rt = radioTexture();
  M.screen = new THREE.MeshStandardMaterial({ map: rt, emissiveMap: rt, emissive: 0xffffff, emissiveIntensity: night ? 1.6 : 0.8, roughness: 0.25 });
  M.lamp = new THREE.MeshStandardMaterial({ color: 0x40ff80, emissive: 0x40ff80, emissiveIntensity: 1.2 });
  M.lampAmber = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xffa010, emissiveIntensity: 1.2 });
  M.cooler = new THREE.MeshStandardMaterial({ color: 0x2a7ac8, roughness: 0.5 });
  M.bedroll = new THREE.MeshStandardMaterial({ color: 0xb8402a, roughness: 0.95 });
  M.jerry = new THREE.MeshStandardMaterial({ color: 0x3a6a3a, roughness: 0.55, metalness: 0.2 });
}

let _gaugeTex = null, _radioTex = null;
function gaugeTexture() {
  if (_gaugeTex) return _gaugeTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#16171a'; x.beginPath(); x.arc(64, 64, 64, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#c9c2b4'; x.lineWidth = 3; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i <= 12; i++) {
    const a = (-210 + i * 20) * Math.PI / 180, big = i % 2 === 0;
    x.strokeStyle = i >= 10 ? '#ff6a3a' : '#f4ead8'; x.lineWidth = big ? 4 : 2;
    x.beginPath(); x.moveTo(64 + Math.cos(a) * (big ? 40 : 46), 64 + Math.sin(a) * (big ? 40 : 46));
    x.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); x.stroke();
  }
  x.fillStyle = '#ffb04a'; x.beginPath(); x.arc(64, 64, 8, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (_gaugeTex = t);
}
function radioTexture() {
  if (_radioTex) return _radioTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 48;
  const x = c.getContext('2d');
  x.fillStyle = '#1a1006'; x.fillRect(0, 0, 128, 48);
  x.fillStyle = '#ffb04a'; x.font = 'bold 22px monospace'; x.textBaseline = 'middle';
  x.fillText('FM 98.6', 10, 18);
  for (let i = 0; i < 12; i++) x.fillRect(10 + i * 9, 40 - (i * 7 % 11), 5, 3 + (i * 7 % 11));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (_radioTex = t);
}

// a two-tone seat in driver-local space (hip at origin, +z forward); kind 'bucket' for racing shells
function vSeat(g, x, y, z, s, M, floor, kind = 'comfort') {
  const S = new THREE.Group(); S.position.set(x, y, z); S.scale.setScalar(s); g.add(S);
  const shell = kind === 'bucket' ? M.trim : M.leather, insert = kind === 'bucket' ? M.knob : M.fabric;
  const ped = (y - 0.13 * s - floor) / s;
  if (ped > 0.02) vBox(S, 0.36, ped, 0.36, M.chassis, 0, -0.13 - ped / 2, 0.04);
  vBox(S, 0.5, 0.1, 0.48, shell, 0, -0.08, 0.06);
  vBox(S, 0.3, 0.025, 0.4, insert, 0, -0.025, 0.06);
  for (const sd of [-1, 1]) vBox(S, 0.09, 0.09, 0.44, shell, sd * 0.21, -0.03, 0.06);
  const back = new THREE.Group(); back.position.set(0, -0.06, -0.18); back.rotation.x = -0.16; S.add(back);
  const bh = kind === 'bucket' ? 0.86 : 0.64;
  vBox(back, 0.5, bh, 0.1, shell, 0, bh / 2, -0.02);
  vBox(back, 0.3, bh * 0.75, 0.025, insert, 0, bh * 0.45, 0.04);
  for (const sd of [-1, 1]) vBox(back, 0.08, bh * 0.82, 0.14, shell, sd * 0.23, bh * 0.43, 0.02);
  if (kind === 'bucket') {
    for (const sd of [-1, 1]) vBox(back, 0.06, 0.2, 0.2, shell, sd * 0.2, bh - 0.12, 0.06);   // head wings
    vBox(back, 0.12, 0.06, 0.03, M.trim, 0, bh - 0.25, 0.05);                                   // harness slot
  } else {
    vBox(back, 0.3, 0.17, 0.1, shell, 0, bh + 0.15, -0.03);
    for (const sd of [-1, 1]) vCyl(back, 0.012, 0.012, 0.1, 6, M.chrome, sd * 0.08, bh + 0.04, -0.03);
  }
  return S;
}

// Build the cabin. Returns live parts (gauge needles) for the vehicle to animate.
function buildInterior(parent, def, M, night) {
  const c = def.cab, d = def.driver;
  if (!c || !d) return null;
  interiorMaterials(M, night);
  const g = new THREE.Group(); parent.add(g);
  const s = d.s || 1, dx = d.x, dy = d.y, dz = d.z, side = Math.sign(dx) || 1;
  const live = { needles: [] };
  const trim = c.trim === 'wood' ? M.woodTrim : c.trim === 'paint' ? M.paint : c.trim === 'carbon' ? M.trim : M.alu;
  const w = c.w, top = c.belt, zr = Math.min(dz + 0.58 * s, c.dashZ - 0.22);
  const bot = c.dashBottom ?? dy + 0.1 * s;
  const cTop = dy + 0.06 * s;   // console top

  // ---- seats (driver, passenger, rear bench) ----
  vSeat(g, dx, dy, dz, s, M, c.floor, c.bucket ? 'bucket' : 'comfort');
  if (c.passenger && !c.soloSeat) vSeat(g, -dx, dy, dz, s, M, c.floor, c.bucket ? 'bucket' : 'comfort');
  if (c.bench) {
    const b = c.bench, bw = b.w;
    vBox(g, bw, 0.12, 0.5, M.leather, 0, b.y + 0.06, b.z);
    vBox(g, bw - 0.2, 0.02, 0.42, M.fabric, 0, b.y + 0.125, b.z);
    vBox(g, bw, 0.55, 0.1, M.leather, 0, b.y + 0.36, b.z - 0.27, -0.12);
    vBox(g, bw - 0.2, 0.42, 0.02, M.fabric, 0, b.y + 0.36, b.z - 0.21, -0.12);
    for (const sd of [-1, 1]) vBox(g, 0.28, 0.14, 0.09, M.leather, sd * bw * 0.28, b.y + 0.72, b.z - 0.32);
  }

  // ---- dashboard: shaped shell, trim strip, padded top ----
  if (!c.open) {
    vProfile(g, [[zr, bot], [zr, top - 0.07], [zr + 0.07, top + 0.02], [c.dashZ, top + 0.02], [c.dashZ, bot]], w, 0.02, M.trim);
    vBox(g, w - 0.12, 0.06, 0.02, trim, 0, top - 0.1, zr - 0.012);
    // side vents at the dash ends
    for (const sd of [-1, 1]) {
      const v = vMesh(new THREE.TorusGeometry(0.045, 0.012, 6, 14), M.chrome); v.position.set(sd * (w / 2 - 0.12), top - 0.1, zr - 0.03); g.add(v);
      vCyl(g, 0.04, 0.04, 0.02, 12, M.dark, sd * (w / 2 - 0.12), top - 0.1, zr - 0.025, 'z');
    }
    // passenger grab handle + glovebox
    if (c.passenger) {
      const gh = vMesh(new THREE.TorusGeometry(0.11, 0.016, 6, 12, Math.PI), M.trim);
      gh.position.set(-dx, top - 0.02, zr - 0.05); g.add(gh);
      vBox(g, 0.42, 0.14, 0.02, M.trim, -dx, bot + 0.1, zr - 0.012);
      vBox(g, 0.08, 0.02, 0.02, M.chrome, -dx, bot + 0.15, zr - 0.024);
    }
  } else {
    // open buggy / bubble: a slim instrument pod on a bar
    vBox(g, Math.min(w, 0.8), 0.14, 0.12, M.trim, dx * (c.podCenter ? 0 : 1), top, zr + 0.02);
  }

  // ---- instruments: binnacle hood, two backlit gauges with live needles, warning lamps ----
  const lift = c.gaugeLift || 0, gy = top - 0.035 + lift, gz = zr - (c.open ? 0.045 : 0.013);
  if (lift) vBox(g, 0.42 * s, lift + 0.08, 0.08, M.trim, dx, top + lift / 2 - 0.02, zr + 0.03);   // raised instrument pod
  if (!c.open) vBox(g, 0.42 * s, 0.05, 0.16, M.trim, dx, top + 0.045 + lift, zr + 0.04);
  for (const [k, ox] of [['speed', -0.085], ['rpm', 0.085]]) {
    const gx = dx + ox * s * side;
    const face = vMesh(new THREE.CircleGeometry(0.062 * s, 24), M.gauge);
    face.rotation.y = Math.PI; face.position.set(gx, gy, gz); g.add(face);
    const bezel = vMesh(new THREE.TorusGeometry(0.064 * s, 0.008, 6, 24), M.chrome); bezel.position.set(gx, gy, gz - 0.002); g.add(bezel);
    const pivot = new THREE.Group(); pivot.position.set(gx, gy, gz - 0.006); pivot.userData.keep = true; g.add(pivot);
    const n = vBox(pivot, 0.007, 0.05 * s, 0.004, M.knob, 0, 0.022 * s, 0); n.castShadow = false;
    live.needles.push({ kind: k, pivot });
  }
  for (let i = 0; i < 3; i++) vBox(g, 0.014, 0.014, 0.01, i === 1 ? M.lampAmber : M.lamp, dx + (i - 1) * 0.03, gy - 0.072 * s, gz);

  // ---- centre stack: vents, radio screen + buttons, climate knobs ----
  if (c.passenger && !c.open) {
    const sh = top - 0.13 - cTop;
    if (sh > 0.08) {
      vBox(g, 0.3, sh, 0.12, M.trim, 0, cTop + sh / 2, zr + 0.02);
      for (const sd of [-1, 1]) {
        vBox(g, 0.11, 0.05, 0.02, M.dark, sd * 0.07, top - 0.16, zr - 0.045);
        for (let k = 0; k < 3; k++) vBox(g, 0.1, 0.006, 0.01, M.chrome, sd * 0.07, top - 0.175 + k * 0.015, zr - 0.05);
      }
      const scr = vBox(g, 0.18, 0.065, 0.01, M.screen, 0, top - 0.23, zr - 0.042); scr.castShadow = false;
      for (let k = 0; k < 4; k++) vBox(g, 0.03, 0.014, 0.012, M.alu, -0.06 + k * 0.04, top - 0.275, zr - 0.042);
      for (const kx of [-0.08, 0, 0.08]) vCyl(g, 0.018, 0.02, 0.025, 10, kx ? M.alu : M.knob, kx, Math.max(cTop + 0.04, top - 0.33), zr - 0.04, 'z');
    }
  }

  // ---- centre console: gear stick, 4WD lever, handbrake, cup holders, armrest ----
  if (c.passenger) {
    const z0 = dz - 0.3 * s, z1 = zr + 0.04, ch = cTop - c.floor;
    vBox(g, 0.26, ch, z1 - z0, M.trim, 0, c.floor + ch / 2, (z0 + z1) / 2);
    vBox(g, 0.22, 0.012, z1 - z0 - 0.06, M.trimLight, 0, cTop + 0.006, (z0 + z1) / 2);
    const gz2 = dz + 0.34 * s;
    vCyl(g, 0.012, 0.05, 0.07, 10, M.trim, 0, cTop + 0.035, gz2);
    vCyl(g, 0.011, 0.011, 0.17, 6, M.chrome, 0, cTop + 0.12, gz2 - 0.01);
    const knob = vMesh(new THREE.SphereGeometry(0.034, 12, 10), c.trim === 'wood' ? M.woodTrim : M.leather); knob.position.set(0, cTop + 0.21, gz2 - 0.015); g.add(knob);
    // transfer case (4WD) lever: shorter, with a red knob
    vCyl(g, 0.008, 0.03, 0.04, 8, M.trim, -side * 0.065, cTop + 0.02, gz2 - 0.13);
    vCyl(g, 0.008, 0.008, 0.12, 6, M.chrome, -side * 0.065, cTop + 0.08, gz2 - 0.14);
    const k2 = vMesh(new THREE.SphereGeometry(0.022, 10, 8), M.knob); k2.position.set(-side * 0.065, cTop + 0.145, gz2 - 0.145); g.add(k2);
    // handbrake
    const hb = vBox(g, 0.035, 0.035, 0.24, M.trim, side * 0.06, cTop + 0.06, dz + 0.02, 0.35);
    vBox(hb.parent, 0.03, 0.03, 0.04, M.alu, side * 0.06, cTop + 0.1, dz + 0.13, 0.35);
    // cup holders and a padded armrest
    for (const cz of [dz - 0.06, dz - 0.15]) vCyl(g, 0.036, 0.036, 0.004, 12, M.dark, -side * 0.06, cTop + 0.014, cz);
    vBox(g, 0.24, 0.07, 0.3, M.leather, 0, cTop + 0.05, z0 + 0.1);
  }

  // ---- floor, pedals ----
  vBox(g, w - 0.06, 0.02, Math.max(0.2, zr - (dz - 0.4 * s)), c.plate ? M.alu : M.carpet, 0, c.floor + 0.01, (zr + dz - 0.4 * s) / 2);
  for (const [k, px] of [[0, -0.12], [1, 0], [2, 0.12]]) {
    const pw = k === 2 ? 0.08 : 0.06;
    vBox(g, pw, 0.1, 0.015, M.alu, dx + px * s * side, c.floor + 0.12, zr - 0.06, -0.5);
  }

  // ---- door cards: fabric insert, armrest, chrome pull, speaker ----
  if (c.door) {
    const [z0, z1] = c.door, h = top - c.floor - 0.04, zc = (z0 + z1) / 2, L = z1 - z0;
    for (const sd of [-1, 1]) {
      const x = sd * (w / 2 - 0.02);
      vBox(g, 0.04, h, L, M.trim, x, c.floor + h / 2 + 0.02, zc);
      vBox(g, 0.012, h * 0.4, L * 0.75, M.fabric, x - sd * 0.024, top - h * 0.35, zc);
      vBox(g, 0.07, 0.05, L * 0.45, M.leather, x - sd * 0.045, top - h * 0.6, zc - L * 0.1);
      vBox(g, 0.02, 0.02, 0.12, M.chrome, x - sd * 0.03, top - h * 0.25, zc + L * 0.3);
      vCyl(g, 0.06, 0.06, 0.012, 14, M.dark, x - sd * 0.024, c.floor + 0.16, zc + L * 0.25, 'x');
    }
  }

  // ---- rear-view mirror ----
  if (c.mirror) {
    const [my, mz] = c.mirror;
    vCyl(g, 0.01, 0.01, 0.07, 6, M.trim, 0, my + 0.04, mz);
    vBox(g, 0.24, 0.07, 0.03, M.trim, 0, my, mz - 0.01);
    vBox(g, 0.22, 0.055, 0.005, M.chrome, 0, my, mz - 0.026);
  }

  // ---- seat belts / harness (driver-local, follows the driver's scale) ----
  const B = new THREE.Group(); B.position.set(dx, dy, dz); B.scale.setScalar(s); g.add(B);
  if (c.harness) {
    for (const sd of [-1, 1]) {
      vTube(B, new V3(sd * 0.09, 0.66, -0.2), new V3(sd * 0.1, 0.54, -0.04), 0.022, M.stripe);
      vTube(B, new V3(sd * 0.1, 0.54, -0.04), new V3(sd * 0.06, 0.16, 0.08), 0.022, M.stripe);
    }
    vTube(B, new V3(-0.16, 0.06, 0.06), new V3(0.16, 0.06, 0.06), 0.02, M.stripe);
    vCyl(B, 0.035, 0.035, 0.012, 10, M.chrome, 0, 0.12, 0.1, 'z');
  } else {
    vTube(B, new V3(side * 0.18, 0.56, -0.08), new V3(-side * 0.1, 0.14, 0.1), 0.018, M.belt);
    vTube(B, new V3(side * 0.2, 0.08, 0.02), new V3(-side * 0.12, 0.08, 0.1), 0.018, M.belt);
  }

  // ---- roll cage (padded tubes) ----
  if (c.cage) {
    const [ry, rz0, rz1, stayY] = c.cage, x = w / 2 - 0.08, hz = dz - 0.34 * s;
    for (const sd of [-1, 1]) {
      vTube(g, new V3(sd * x, c.floor, hz), new V3(sd * x, ry, hz), 0.035, M.cage);
      vTube(g, new V3(sd * x, top, c.dashZ - 0.08), new V3(sd * x, ry, rz0), 0.03, M.cage);
      vTube(g, new V3(sd * x, ry, rz0), new V3(sd * x, ry, rz1), 0.03, M.cage);
      vTube(g, new V3(sd * x, c.floor + 0.08, c.dashZ - 0.1), new V3(sd * x, top - 0.05, hz + 0.05), 0.03, M.cage);  // door bar
      vTube(g, new V3(sd * x, ry, hz), new V3(sd * x * 0.6, stayY, rz1 + 0.1), 0.03, M.cage);              // rear stay
    }
    vTube(g, new V3(-x, ry, hz), new V3(x, ry, hz), 0.035, M.cage);
    vTube(g, new V3(-x, ry, hz), new V3(x, c.floor + 0.2, hz - 0.05), 0.03, M.cage);
    vTube(g, new V3(-x, ry, rz0), new V3(x, ry, rz0), 0.03, M.cage);
  }

  // ---- camping kit in the back: cooler, jerry can, bedroll, lantern ----
  if (c.cargo) {
    const [cz, cy, cw] = c.cargo, hw = (cw || w) / 2;
    vBox(g, 0.5, 0.32, 0.34, M.cooler, hw - 0.32, cy + 0.16, cz);
    vBox(g, 0.52, 0.05, 0.36, M.accent, hw - 0.32, cy + 0.335, cz);
    vBox(g, 0.18, 0.4, 0.32, M.jerry, -hw + 0.18, cy + 0.2, cz - 0.02);
    vBox(g, 0.05, 0.05, 0.16, M.jerry, -hw + 0.18, cy + 0.43, cz - 0.02);
    vCyl(g, 0.13, 0.13, 0.6, 12, M.bedroll, 0.02, cy + 0.13, cz + 0.05, 'x');
    for (const bx of [-0.18, 0.22]) { const r = vMesh(new THREE.TorusGeometry(0.135, 0.012, 5, 12), M.belt); r.rotation.y = Math.PI / 2; r.position.set(bx, cy + 0.13, cz + 0.05); g.add(r); }
    vCyl(g, 0.05, 0.06, 0.16, 8, M.dark, hw - 0.32, cy + 0.42, cz);
  }
  // ---- marigold garland strung across the top of the windscreen ----
  if (c.garland) {
    const [gy2, gz2, gw] = c.garland, bead = new THREE.SphereGeometry(0.035, 8, 6), n = 22;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = (t - 0.5) * gw, sag = Math.sin(t * Math.PI * 3) ** 2 * 0.07;
      const b = vMesh(bead, i % 3 === 2 ? M.knob : M.lampAmber); b.position.set(x, gy2 - sag, gz2); g.add(b);
    }
  }
  bakeStatic(g);
  return live;
}

// ---------- underside: chassis, drivetrain, axles and suspension ----------
// unit cylinder along +y (0..1) that `stretch` points from a to b
function unitTube(r, seg, mat) {
  const m = vMesh(new THREE.CylinderGeometry(r, r, 1, seg).translate(0, 0.5, 0), mat);
  m.userData.keep = true;
  return m;
}
const _ivDir = new V3(), _ivUp = new V3(0, 1, 0);
function stretch(m, a, b) {
  _ivDir.subVectors(b, a);
  const L = _ivDir.length() || 1e-4;
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(_ivUp, _ivDir.multiplyScalar(1 / L));
  m.scale.set(1, L, 1);
}
function coilGeom(r, wire, turns) {
  const pts = [];
  for (let i = 0; i <= turns * 12; i++) { const a = i / 12 * Math.PI * 2; pts.push(new V3(Math.cos(a) * r, i / (turns * 12), Math.sin(a) * r)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 12, wire, 5, false);
}

function buildUnderside(veh) {
  const def = veh.def, M = veh.M, G = veh.group, u = def.under || {};
  interiorMaterials(M, false);
  const st = new THREE.Group(); // static parts, merged afterwards
  const ws = def.wheels, zs = ws.map(w => w.z);
  const zF = u.front ?? Math.max(...zs) + 0.5, zB = u.rear ?? Math.min(...zs) - 0.5;
  const minX = Math.min(...ws.map(w => Math.abs(w.x) - w.w / 2));
  const rx = u.railX ?? clamp(minX - 0.3, 0.22, 0.55), y = u.y ?? def.hull.y0 - 0.08;
  const scale = clamp(ws[0].r / 0.42, 0.8, 2);
  // frame rails + cross members
  for (const sd of [-1, 1]) vBox(st, 0.1, 0.14, zF - zB, M.chassis, sd * rx, y, (zF + zB) / 2);
  for (const z of [zF - 0.1, (zF + zB) / 2, zB + 0.1]) vBox(st, rx * 2 + 0.1, 0.09, 0.1, M.chassis, 0, y, z);
  // dark floor pan between the wheel arches (hides the painted underside of the body)
  if (!u.noPan) {
    const zf = Math.max(...zs) - ws[0].r - 0.12, zr = Math.min(...zs) + ws[0].r + 0.12;
    if (zf > zr) vBox(st, Math.min(rx * 2 + 0.7, minX * 2), 0.02, zf - zr, M.chassis, 0, y + 0.03, (zf + zr) / 2);
  }
  // engine sump, gearbox, transfer case, skid plate
  const eZ = u.engineZ ?? (u.rearEngine ? Math.min(...zs) + 0.3 : Math.max(...zs) - 0.3), dir = u.rearEngine ? 1 : -1;
  vBox(st, rx * 2 - 0.12, 0.16, 0.55, M.alu, 0, y - 0.03, eZ);                                  // oil sump
  for (let i = 0; i < 4; i++) vBox(st, rx * 2 - 0.16, 0.012, 0.03, M.chassis, 0, y - 0.115, eZ - 0.2 + i * 0.13);
  vCyl(st, 0.1, 0.13, 0.5, 10, M.alu, 0, y - 0.02, eZ + dir * 0.52, 'z');                       // gearbox
  const tcz = eZ + dir * 0.9;
  vBox(st, 0.3, 0.18, 0.24, M.alu, 0, y - 0.04, tcz);                                            // transfer case
  const TC = new V3(0, y - 0.07, tcz);
  vBox(st, rx * 2 + 0.16, 0.025, 1.1, M.metal, 0, y - 0.13, eZ + dir * 0.25);                   // skid plate
  for (let i = 0; i < 3; i++) vCyl(st, 0.04, 0.04, 0.03, 10, M.chassis, (i - 1) * rx * 0.6, y - 0.14, eZ + dir * 0.25, 'y');
  // fuel tank with straps
  const tz = u.tankZ ?? Math.min(...zs) + 0.8;
  if (!u.noTank) {
    vBox(st, rx * 2 - 0.1, 0.2, 0.5, M.chassis, 0, y - 0.03, tz);
    for (const o of [-0.15, 0.15]) vBox(st, rx * 2 - 0.05, 0.215, 0.035, M.metal, 0, y - 0.035, tz + o);
  }
  // exhaust: pipe from the engine, muffler, tailpipe with a chrome tip (right-hand side)
  const ex = -(rx + 0.12), ey = y - 0.03, tail = zB - 0.05;
  const mz = u.rearEngine ? zB + 0.4 : (tz + zB) / 2;
  if (!u.noExhaust) {
    vTube(st, new V3(-rx * 0.5, y - 0.05, eZ), new V3(ex, ey, eZ - dir * 0.4), 0.035, M.metal);
    vTube(st, new V3(ex, ey, eZ - dir * 0.4), new V3(ex, ey, mz + 0.3), 0.035, M.metal);
    vCyl(st, 0.09, 0.09, 0.55, 12, M.metal, ex, ey, mz, 'z');
    vTube(st, new V3(ex, ey, mz - 0.28), new V3(ex, ey + 0.04, tail), 0.035, M.metal);
    vCyl(st, 0.045, 0.045, 0.12, 10, M.chrome, ex, ey + 0.04, tail - 0.04, 'z');
  }
  bakeStatic(st);
  G.add(st);

  // ---- per-axle moving parts ----
  const axles = [];
  const byZ = new Map();
  for (const w of veh.wheels) { const k = w.mount.z.toFixed(2); (byZ.get(k) || byZ.set(k, []).get(k)).push(w); }
  const coil = coilGeom(0.075 * scale, 0.014 * scale, 6);
  for (const pair of byZ.values()) {
    const L = pair.find(w => w.mount.x > 0), R = pair.find(w => w.mount.x < 0);
    if (!L || !R) continue;
    const A = { L, R, drive: L.def.drive || R.def.drive, steer: !!(L.def.steer || R.def.steer), parts: {} };
    const P = A.parts;
    if (u.independent) { P.halfL = unitTube(0.028 * scale, 8, M.metal); P.halfR = unitTube(0.028 * scale, 8, M.metal); }
    else P.housing = unitTube(0.055 * scale, 12, M.chassis);
    P.diff = vMesh(new THREE.SphereGeometry(0.15 * scale, 14, 10), M.chassis); P.diff.scale.set(1, 0.9, 1.15); P.diff.userData.keep = true;
    P.cover = vMesh(new THREE.TorusGeometry(0.1 * scale, 0.018 * scale, 6, 16), M.alu); P.cover.userData.keep = true;
    P.coils = [0, 1].map(() => { const m = vMesh(coil, M.spring); m.userData.keep = true; return m; });
    P.shocks = [0, 1].map(() => unitTube(0.028 * scale, 8, M.metal));
    P.bodies = [0, 1].map(() => unitTube(0.045 * scale, 10, M.dark));
    if (A.steer) P.tie = unitTube(0.018 * scale, 6, M.metal);
    if (A.drive) { P.shaft = unitTube(0.035 * scale, 8, M.metal); P.uj = vMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07).scale(scale, scale, scale), M.alu); P.uj.userData.keep = true; }
    for (const k in P) [].concat(P[k]).forEach(m => G.add(m));
    axles.push(A);
  }
  const a = new V3(), b = new V3(), mid = new V3(), t1 = new V3(), t2 = new V3();
  veh.updateUnder = () => {
    for (const A of axles) {
      const P = A.parts, lp = A.L.steerG.position, rp = A.R.steerG.position;
      a.set(lp.x - A.L.def.w / 2 - 0.02, lp.y, lp.z); b.set(rp.x + A.R.def.w / 2 + 0.02, rp.y, rp.z);
      mid.copy(a).add(b).multiplyScalar(0.5);
      const diffPos = u.independent ? t1.set(0, y - 0.04, mid.z) : t1.copy(mid);
      P.diff.position.copy(diffPos);
      const toTC = Math.sign(TC.z - diffPos.z) || 1;
      P.cover.position.set(diffPos.x, diffPos.y, diffPos.z - toTC * 0.15 * scale);
      if (P.housing) stretch(P.housing, a, b);
      else { stretch(P.halfL, diffPos, a); stretch(P.halfR, diffPos, b); }
      [[a, 1], [b, -1]].forEach(([h, sd], i) => {
        const x = h.x - sd * 0.18 * scale, base = u.independent ? h.y : h.y + 0.04;
        const topY = Math.max(y + 0.06, base + 0.2);
        P.coils[i].position.set(x, base, h.z + 0.05);
        P.coils[i].scale.set(1, topY - base, 1);
        t2.set(x, base, h.z - 0.12); mid.set(x, topY + 0.04, h.z - 0.12);
        stretch(P.shocks[i], t2, mid);
        t2.y = base + (topY - base) * 0.45; stretch(P.bodies[i], t2, mid);
      });
      if (P.tie) { t2.set(a.x, a.y - 0.02, a.z + (A.L.mount.z > 0 ? -0.16 : 0.16)); mid.set(b.x, b.y - 0.02, t2.z); stretch(P.tie, t2, mid); }
      if (P.shaft) {
        t2.set(diffPos.x, diffPos.y, diffPos.z + toTC * 0.16 * scale);
        stretch(P.shaft, TC, t2); P.uj.position.copy(t2);
      }
    }
  };
  veh.updateUnder();
}

// Merge every static mesh under `root` into one mesh per material (skips anything marked keep).
function bakeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4();
  const byMat = new Map(), dead = [];
  root.traverse(o => {
    if (!o.isMesh || o === root) return;
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.keep) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(rel);
    if (rel.determinant() < 0) {   // mirrored: restore the triangle winding
      for (const a of [geo.attributes.position, geo.attributes.normal, geo.attributes.uv]) {
        if (!a) continue;
        const p = a.array, n = a.itemSize;
        for (let i = 0; i < p.length; i += 3 * n) for (let k = 0; k < n; k++) { const t = p[i + n + k]; p[i + n + k] = p[i + 2 * n + k]; p[i + 2 * n + k] = t; }
      }
    }
    let list = byMat.get(o.material); if (!list) byMat.set(o.material, list = []);
    list.push(geo); dead.push(o);
  });
  for (const o of dead) { o.parent.remove(o); o.geometry.dispose(); }
  for (const [mat, list] of byMat) {
    const geo = mergeGeoms(list);
    if (!mat.vertexColors) geo.deleteAttribute('color');
    const m = vMesh(geo, mat);
    if (mat.transparent) m.castShadow = false;
    root.add(m);
  }
  // drop now-empty groups
  const empties = [];
  root.traverse(o => { if (o !== root && !o.isMesh && !o.userData.keep && !o.isLight && o.children.length === 0) empties.push(o); });
  for (const o of empties) o.parent.remove(o);
}
