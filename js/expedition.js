'use strict';
// ---------- Expedition mode ----------
// Open-world deliveries between outposts (fragile cargo, time bonus) and hidden viewpoints to discover.

const OUTPOST_NAMES = ['Base Camp', "Miller's Post", 'Ridge Station', 'Old Quarry', 'Lakeside Depot', 'Hilltop Relay', 'Dusty Fork', 'Ranger Hut', 'Cedar Mill'];
const VIEW_NAMES = ['Eagle Rock', 'High Lookout', 'Windy Crest', 'Lone Summit', 'Sky Ledge', "Watcher's Peak", 'Cloud Point', 'Raven Knoll', 'Sunrise Bluff', 'Iron Top'];
const CARGO_TYPES = [
  { name: 'Tools', fragile: 0.6, mult: 1.0 },
  { name: 'Food crates', fragile: 0.8, mult: 1.0 },
  { name: 'Fuel barrels', fragile: 1.0, mult: 1.15 },
  { name: 'Medical supplies', fragile: 1.5, mult: 1.3 },
  { name: 'Radio parts', fragile: 1.8, mult: 1.4 },
  { name: 'Glass panes', fragile: 2.4, mult: 1.65 },
];

class Expedition {
  // api: { popup(text, sub, bad), chime(), addCredits(n), discovered: Set<int>, saveDiscovered() }
  constructor(scene, terrain, map, api) {
    this.scene = scene; this.terrain = terrain; this.map = map; this.api = api;
    this.root = new THREE.Group(); this.root.visible = false;
    scene.add(this.root);
    this.outposts = []; this.views = [];
    this.job = null; this.stopTimer = 0; this.cooldown = 0;
    this.rand = mulberry32((map.seed | 0) * 31 + 5);
    this.buildOutposts();
    this.buildViewpoints();
  }

  beam(color) {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 170, 12, 1, true), m);
    b.position.y = 85;
    return b;
  }

  buildOutposts() {
    const T = this.terrain, cps = T.checkpoints;
    const names = OUTPOST_NAMES.slice(1).sort(() => this.rand() - 0.5);
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5434, roughness: 0.9 });
    const roofM = new THREE.MeshStandardMaterial({ color: 0x8a2e22, roughness: 0.8 });
    const flagM = new THREE.MeshStandardMaterial({ color: 0x2ad0c0, emissive: 0x0a6a60, side: THREE.DoubleSide });
    [0, 2, 4, 6, 8].forEach((ci, k) => {
      const cp = cps[ci];
      const px = cp.dir.z, pz = -cp.dir.x; // perpendicular to the trail
      const g = new THREE.Group();
      // cabin beside the trail
      const cx = cp.x + px * 13, cz = cp.z + pz * 13, cy = T.getHeight(cx, cz);
      const cabin = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), wood); body.position.y = 1.5;
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.7, 1.8, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.82), roofM); roof.position.y = 3.9;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 7, 6), wood); pole.position.set(3.2, 3.5, 0);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1), flagM); flag.position.set(4.1, 6.3, 0);
      for (const m of [body, roof, pole]) { m.castShadow = true; m.receiveShadow = true; }
      cabin.add(body, roof, pole, flag);
      cabin.position.set(cx, cy - 0.2, cz);
      cabin.rotation.y = Math.atan2(cp.dir.x, cp.dir.z);
      g.add(cabin);
      if (!T._expObstacles) T.addObstacle({ x: cx, z: cz, r: 3.2, top: cy + 4, base: cy });
      // glowing pick-up / drop-off ring on the trail
      const ringM = new THREE.MeshBasicMaterial({ color: 0x2ad0c0, transparent: true, opacity: 0.75, fog: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(8, 0.22, 6, 48).rotateX(Math.PI / 2), ringM);
      ring.position.set(cp.x, cp.y + 0.35, cp.z);
      g.add(ring);
      const beam = this.beam(0x2ad0c0); beam.position.x = cp.x; beam.position.z = cp.z; beam.position.y += cp.y;
      g.add(beam);
      this.root.add(g);
      this.outposts.push({ name: k === 0 ? OUTPOST_NAMES[0] : names[k - 1], x: cp.x, z: cp.z, y: cp.y, ring, ringM, beam });
    });
    T._expObstacles = true;
  }

  buildViewpoints() {
    const T = this.terrain, wl = T.waterLevel, lim = T.half - 70, cands = [];
    for (let x = -lim; x <= lim; x += 24) for (let z = -lim; z <= lim; z += 24) {
      const h = T.getHeight(x, z);
      if (wl !== null && h < wl + 3) continue;
      let peak = true;
      for (let a = -2; a <= 2 && peak; a++) for (let b = -2; b <= 2; b++) {
        if ((a || b) && T.getHeight(x + a * 24, z + b * 24) > h) { peak = false; break; }
      }
      if (peak) cands.push({ x, z, h });
    }
    cands.sort((a, b) => b.h - a.h);
    const picked = [];
    for (const c of cands) {
      if (picked.length >= 8) break;
      if (picked.some(p => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 170 * 170)) continue;
      if (this.outposts.some(p => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 80 * 80)) continue;
      picked.push(c);
    }
    const names = VIEW_NAMES.slice().sort(() => this.rand() - 0.5);
    const poleM = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.6 });
    picked.forEach((c, i) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6, 6), poleM); pole.position.y = 3; pole.castShadow = true;
      const flagM = new THREE.MeshStandardMaterial({ color: 0xb04aff, emissive: 0x5a1a90, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), flagM); flag.position.set(0.8, 5.4, 0);
      const cairn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: 0x77706a, flatShading: true }));
      cairn.scale.set(1.2, 0.6, 1.2); cairn.castShadow = true;
      const beam = this.beam(0xb04aff);
      g.add(pole, flag, cairn, beam);
      g.position.set(c.x, c.h, c.z);
      this.root.add(g);
      this.views.push({ name: names[i % names.length], x: c.x, z: c.z, y: c.h, flag, flagM, beam, found: this.api.discovered.has(i) });
    });
    this.refreshViews();
  }

  refreshViews() {
    for (const v of this.views) {
      v.beam.visible = !v.found;
      v.flagM.color.set(v.found ? 0x50e070 : 0xb04aff);
      v.flagM.emissive.set(v.found ? 0x1a6a2a : 0x5a1a90);
    }
  }

  setActive(on) { this.root.visible = on; if (!on) this.job = null; }

  get foundCount() { return this.views.filter(v => v.found).length; }

  // Where the guide arrow should point.
  target(pos) {
    if (this.job) return this.outposts[this.job.to];
    let best = null, bd = 1e18;
    for (const o of this.outposts) { const d = (o.x - pos.x) ** 2 + (o.z - pos.z) ** 2; if (d < bd) { bd = d; best = o; } }
    return bd < 30 * 30 ? null : best;
  }

  nearestOutpost(pos) {
    let best = 0, bd = 1e18;
    this.outposts.forEach((o, i) => { const d = (o.x - pos.x) ** 2 + (o.z - pos.z) ** 2; if (d < bd) { bd = d; best = i; } });
    return { i: best, d: Math.sqrt(bd) };
  }

  offerJob(from) {
    const others = this.outposts.map((o, i) => i).filter(i => i !== from);
    const to = others[Math.floor(Math.random() * others.length)];
    const a = this.outposts[from], b = this.outposts[to];
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    const cargo = CARGO_TYPES[Math.floor(Math.random() * CARGO_TYPES.length)];
    const reward = Math.round((60 + dist * 0.45) * cargo.mult / 10) * 10;
    this.job = { from, to, cargo, reward, limit: dist / 8 + 40, time: 0, condition: 100 };
    this.api.popup('NEW JOB: ' + cargo.name.toUpperCase(), 'deliver to ' + b.name + ' · ' + reward + ' cr' + (cargo.fragile > 1.4 ? ' · FRAGILE' : ''));
    this.api.chime();
  }

  damage(amount) {
    const j = this.job;
    if (!j || amount <= 0) return;
    const before = j.condition;
    j.condition = Math.max(0, j.condition - amount * j.cargo.fragile);
    if (j.condition <= 0) {
      this.api.popup('CARGO DESTROYED', j.cargo.name + ' lost — job failed', true);
      this.job = null; this.cooldown = 3;
    } else if (before - j.condition >= 4) {
      this.api.popup('CARGO DAMAGED', Math.round(j.condition) + '% left', true);
    }
  }

  abandon() {
    if (!this.job) return;
    this.api.popup('JOB ABANDONED', '', true);
    this.job = null; this.cooldown = 3;
  }

  update(dt, v) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    const t = performance.now() / 1000;
    // outposts: highlight the destination, dim the rest while carrying cargo
    this.outposts.forEach((o, i) => {
      const isTarget = this.job && i === this.job.to;
      o.beam.visible = !this.job || isTarget;
      o.beam.material.opacity = isTarget ? 0.28 : 0.1;
      o.ringM.opacity = (isTarget || !this.job ? 0.55 : 0.2) + Math.sin(t * 4) * 0.15;
    });
    for (const w of this.views) if (!w.found) w.flag.rotation.y = Math.sin(t * 2 + w.x) * 0.3;

    // discover viewpoints
    this.views.forEach((w, i) => {
      if (w.found) return;
      const dx = v.pos.x - w.x, dz = v.pos.z - w.z;
      if (dx * dx + dz * dz < 14 * 14 && Math.abs(v.pos.y - w.y) < 8) {
        w.found = true;
        this.api.discovered.add(i); this.api.saveDiscovered();
        this.refreshViews();
        this.api.addCredits(150);
        this.api.popup('DISCOVERED: ' + w.name.toUpperCase(), '+150 cr · viewpoints ' + this.foundCount + ' / ' + this.views.length);
        this.api.chime();
      }
    });

    const near = this.nearestOutpost(v.pos);
    const inRing = near.d < 9;
    if (this.job) {
      const j = this.job;
      j.time += dt;
      if (inRing && near.i === j.to && v.speed < 6) {
        const onTime = j.time <= j.limit;
        const pay = Math.round(j.reward * j.condition / 100) + (onTime ? Math.round(j.reward * 0.25) : 0);
        this.api.addCredits(pay);
        this.api.popup('DELIVERED!', '+' + pay + ' cr · cargo ' + Math.round(j.condition) + '%' + (onTime ? ' · on-time bonus' : ''));
        this.api.chime();
        this.job = null; this.cooldown = 2.5; this.stopTimer = 0;
      }
    } else if (inRing && v.speed < 3 && this.cooldown <= 0) {
      this.stopTimer += dt;
      if (this.stopTimer > 0.8) { this.stopTimer = 0; this.offerJob(near.i); }
    } else this.stopTimer = 0;
  }

  hint(pos) {
    if (this.job) return '';
    const near = this.nearestOutpost(pos);
    return near.d < 22 && this.cooldown <= 0 ? 'Stop inside the ring at ' + this.outposts[near.i].name + ' to pick up a job' : '';
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
}
