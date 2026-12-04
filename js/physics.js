'use strict';
// ---------- Rigid-body vehicle with raycast suspension, tyre friction, hull and obstacle collisions ----------

const GRAVITY = 9.81;
const PHYS_DT = 1 / 240;
const PRESSURE_MIN = 0.35;

const _up = new THREE.Vector3(), _fwd = new THREE.Vector3(), _right = new THREE.Vector3();
const _tmp = new THREE.Vector3(), _tmp2 = new THREE.Vector3(), _tmp3 = new THREE.Vector3();
const _vp = new THREE.Vector3(), _wf = new THREE.Vector3(), _lf = new THREE.Vector3(), _ls = new THREE.Vector3();
const _n = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3();
const _qi = new THREE.Quaternion(), _qw = new THREE.Quaternion();

class Vehicle {
  constructor(def, terrain, map, opts = {}) {
    this.def = def; this.terrain = terrain; this.map = map;
    const m = this.mass = def.mass;
    const d = def.dims, im = def.inertiaMul || 1.5;
    this.inertia = new THREE.Vector3(
      (m / 12) * (d.h * d.h + d.l * d.l) * im,
      (m / 12) * (d.w * d.w + d.l * d.l) * im,
      // wheels/axles sit far from the centre line, so roll inertia is higher than a solid box
      (m / 12) * (d.w * d.w + d.h * d.h) * im * 1.7);
    this.invI = new THREE.Vector3(1 / this.inertia.x, 1 / this.inertia.y, 1 / this.inertia.z);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion(); this.angVel = new THREE.Vector3();
    // previous-step and interpolated (render) transforms, for smooth motion between physics steps
    this.prevPos = new THREE.Vector3(); this.prevQuat = new THREE.Quaternion();
    this.rpos = new THREE.Vector3(); this.rquat = new THREE.Quaternion();
    this.force = new THREE.Vector3(); this.torque = new THREE.Vector3();

    const nW = def.wheels.length, wm = m / nW;
    const omega = 2 * Math.PI * def.susp.freq;
    this.springK = wm * omega * omega;
    this.damperC = 2 * def.susp.zeta * Math.sqrt(this.springK * wm);
    this.antiRollK = this.springK * (def.susp.antiRoll ?? 0.5);
    this.staticComp = GRAVITY / (omega * omega);
    this.wheels = def.wheels.map((w, i) => ({
      i, def: w, mount: new THREE.Vector3(w.x, w.y, w.z), worldMount: new THREE.Vector3(),
      r: w.r, width: w.w, rest: def.susp.rest, s: def.susp.rest, vs: def.susp.rest, comp: 0, contact: false,
      point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), side: new THREE.Vector3(),
      spin: 0, spinVel: 0, steerAngle: 0, load: 0, slip: 0, slipLat: 0, vLong: 0,
      drive: !!w.drive, steerF: w.steer || 0, rear: w.z < 0, mate: null, wet: false,
    }));
    for (const a of this.wheels) for (const b of this.wheels)
      if (a !== b && Math.abs(a.mount.z - b.mount.z) < 0.01 && a.mount.x * b.mount.x < 0) a.mate = b;
    this.nDrive = Math.max(1, this.wheels.filter(w => w.drive).length);

    const h = def.hull;
    this.hullPts = [];
    for (const x of [-h.x, h.x]) for (const y of [h.y0, h.y1]) for (const z of [h.z0, h.z1]) this.hullPts.push(new THREE.Vector3(x, y, z));
    this.hullPts.push(new THREE.Vector3(0, h.y1 + 0.05, 0), new THREE.Vector3(0, h.y0, h.z0), new THREE.Vector3(0, h.y0, h.z1),
      new THREE.Vector3(h.x, (h.y0 + h.y1) / 2, 0), new THREE.Vector3(-h.x, (h.y0 + h.y1) / 2, 0));

    this.dragC = def.engine.power / Math.pow(def.engine.top, 3);
    this.steer = 0; this.throttle = 0; this.brake = 0;
    this.nitro = 1; this.nitroActive = false;
    // tyre pressure: 1 = normal road pressure (32 psi), PRESSURE_MIN = aired down (~11 psi)
    this.pressure = 1; this.mud = 0;
    this.rpm = 0.2; this.gear = 1; this.gearLabel = 'N';
    this.contacts = 0; this.hullContacts = 0;
    this.airTime = 0; this.airRot = new THREE.Vector3(); this.maxAirHeight = 0;
    this.inWater = 0;
    this.events = [];
    this.speed = 0; this.speedFwd = 0;
    this.lastVelY = 0;

    this.buildVisual(opts);
  }

  buildVisual(opts) {
    const def = this.def;
    this.group = new THREE.Group();
    this.M = makeVehicleMaterials(opts.paint ?? def.colors[0], opts.night);
    this.body = new THREE.Group();
    def.build(this.body, this.M);
    this.interior = def.cab ? buildInterior(this.body, def, this.M, opts.night) : null;
    if (def.driver) this.driver = buildDriver(this.body, def.cab && !def.driver.noSeat ? { ...def.driver, noSeat: true } : def.driver, this.M);
    // merge every static body part into one mesh per material (the head and steering wheel still move)
    if (this.driver) { this.driver.head.userData.keep = true; if (this.driver.wheel) this.driver.wheel.parent.userData.keep = true; }
    bakeStatic(this.body);
    this.group.add(this.body);
    const cache = new Map();
    for (const w of this.wheels) {
      const key = w.r + '_' + w.width;
      let proto = cache.get(key);
      if (!proto) { proto = buildWheel(w.def, def.wheelStyle, this.M); bakeStatic(proto); cache.set(key, proto); }
      const model = proto.parent ? proto.clone() : proto;
      const steerG = new THREE.Group(), spinG = new THREE.Group(), flip = new THREE.Group();
      flip.add(model);
      if (w.mount.x < 0) flip.rotation.y = Math.PI;
      spinG.add(flip); steerG.add(spinG);
      steerG.position.copy(w.mount);
      this.group.add(steerG);
      w.steerG = steerG; w.spinG = spinG;
    }
    buildUnderside(this);
    if (opts.night) {
      this.headlights = [];
      const front = def.hull.z1;
      for (const s of [-1, 1]) {
        const L = new THREE.SpotLight(0xfff1d8, 900, 140, 0.55, 0.55, 1.4);
        L.position.set(s * def.hull.x * 0.7, def.hull.y0 + 0.4, front);
        const t = new THREE.Object3D(); t.position.set(s * def.hull.x * 0.5, def.hull.y0 - 1.5, front + 20);
        L.target = t;
        this.group.add(L, t);
        this.headlights.push(L);
      }
    }
  }

  setPaint(hex) { this.M.paint.color.set(hex); }

  resetAt(x, z, heading, extraY = 0.4) {
    const def = this.def, w0 = def.wheels[0];
    let g = -1e9;
    const cs = Math.cos(heading), sn = Math.sin(heading);
    for (const w of def.wheels) {
      const wx = x + w.x * cs + w.z * sn, wz = z - w.x * sn + w.z * cs;
      g = Math.max(g, this.terrain.getHeight(wx, wz));
    }
    const y = g + w0.r + (def.susp.rest - this.staticComp) - w0.y + extraY;
    this.pos.set(x, y, z);
    this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.steer = 0; this.airTime = 0; this.airRot.set(0, 0, 0);
    for (const w of this.wheels) { w.s = w.vs = w.rest - this.staticComp; w.contact = false; w.spinVel = 0; }
    this.events.length = 0;
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    this.syncVisual(0);
  }

  heading() {
    _fwd.set(0, 0, 1).applyQuaternion(this.quat);
    return Math.atan2(_fwd.x, _fwd.z);
  }

  flipUpright() {
    const hd = this.heading();
    this.resetAt(this.pos.x, this.pos.z, hd, 0.8);
  }

  pointVelocity(p, out) {
    return out.subVectors(p, this.pos).crossVectors(this.angVel, out).add(this.vel);
  }

  // out = I_world^-1 * v
  invInertiaWorld(v, out) {
    _qi.copy(this.quat).invert();
    out.copy(v).applyQuaternion(_qi);
    out.x *= this.invI.x; out.y *= this.invI.y; out.z *= this.invI.z;
    return out.applyQuaternion(this.quat);
  }

  addForce(f, p) {
    this.force.add(f);
    _tmp3.subVectors(p, this.pos).cross(f);
    this.torque.add(_tmp3);
  }

  applyImpulse(j, p) {
    this.vel.addScaledVector(j, 1 / this.mass);
    _tmp3.subVectors(p, this.pos).cross(j);
    this.invInertiaWorld(_tmp3, _tmp3);
    this.angVel.add(_tmp3);
  }

  step(dt, input) {
    this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat);
    const def = this.def, T = this.terrain, map = this.map, q = this.quat;
    const up = _up.set(0, 1, 0).applyQuaternion(q);
    const fwd = _fwd.set(0, 0, 1).applyQuaternion(q);
    const right = _right.set(-1, 0, 0).applyQuaternion(q);
    const F = this.force.set(0, -GRAVITY * this.mass, 0);
    this.torque.set(0, 0, 0);
    const speedF = this.vel.dot(fwd);
    this.speedFwd = speedF;
    this.speed = this.vel.length();

    // ---- driver input -> throttle / brake ----
    let throttle = 0, brake = 0;
    if (!input.locked) {
      if (input.throttle > 0) { if (speedF < -1.5) brake = Math.max(brake, input.throttle); else throttle += input.throttle; }
      if (input.brake > 0) { if (speedF > 1.5) brake = Math.max(brake, input.brake); else throttle -= input.brake; }
    } else brake = 1;
    this.throttle = throttle; this.brake = brake;

    // steering, rate limited and reduced with speed
    const steerMax = def.steer / (1 + Math.abs(speedF) / def.steerFalloff);
    const target = (input.locked ? 0 : input.steer) * steerMax;
    const returning = Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0;
    const rate = returning ? 4.5 : 2.6;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    // nitro
    let boost = 1;
    if (input.nitro && !input.locked && this.nitro > 0.01 && throttle > 0) {
      boost = def.engine.nitro; this.nitro = Math.max(0, this.nitro - dt * (def.nitroDrain ?? 0.22)); this.nitroActive = true;
    } else {
      this.nitroActive = false; this.nitro = Math.min(1, this.nitro + dt * 0.045);
    }

    // engine force at the wheels (power limited)
    const vAbs = Math.max(Math.abs(speedF), 2);
    let engineF = Math.min(def.engine.force * boost, (def.engine.power * boost) / vAbs) * throttle;
    if (throttle < 0) engineF *= 0.6;
    // engine floods once the water is over the bonnet (inWater is from the previous step)
    engineF *= 1 - smoothstep(0.7, 1.3, this.inWater);
    if (throttle < 0 && speedF < -def.engine.reverseTop) engineF = 0;
    const perDrive = engineF / this.nDrive;

    // tyre pressure: hold deflate / inflate (letting air out is quicker than pumping it back)
    if (input.deflate && !input.locked) this.pressure = Math.max(PRESSURE_MIN, this.pressure - dt * 0.28);
    else if (input.inflate && !input.locked) this.pressure = Math.min(1, this.pressure + dt * 0.16);
    const P = this.pressure, soft = (1 - P) / (1 - PRESSURE_MIN); // 0 = normal, 1 = fully aired down

    // ---- pass 1: suspension raycasts ----
    let contacts = 0, mudSum = 0;
    const upY = up.y;
    for (const w of this.wheels) {
      const M = w.worldMount.copy(w.mount).applyQuaternion(q).add(this.pos);
      w.contact = false;
      if (upY < 0.2) { w.s = w.rest; w.comp = 0; continue; }
      let t = (M.y - T.getHeight(M.x, M.z)) / upY;
      for (let k = 0; k < 4; k++) {
        const px = M.x - up.x * t, pz = M.z - up.z * t, py = M.y - up.y * t;
        const err = py - T.getHeight(px, pz);
        t += err / upY;
        if (Math.abs(err) < 0.002) break;
      }
      // bog: the wheel sinks in; soft tyres float on top better
      w.mud = T.mudAt(M.x - up.x * t, M.z - up.z * t);
      w.sink = w.mud * 0.32 * (0.35 + 0.65 * P);
      t += w.sink / upY;
      const rEff = w.r * (1 - 0.07 * soft); // a soft tyre sags a little
      if (t > w.rest + rEff) { w.s = w.rest; w.comp = 0; w.mud = 0; continue; }
      w.contact = true; contacts++; mudSum += w.mud;
      w.s = t - rEff;
      w.comp = w.rest - Math.max(w.s, 0);
      w.point.set(M.x - up.x * t, M.y - up.y * t, M.z - up.z * t);
      T.getNormal(w.point.x, w.point.z, w.normal);
    }
    this.contacts = contacts;
    this.mud = contacts ? mudSum / contacts : 0;

    // ---- pass 2: suspension + tyre forces ----
    const nW = this.wheels.length, wm = this.mass / nW;
    const latK = (wm / dt) * 0.32 * (1 - 0.35 * soft); // soft tyres: vaguer steering
    const brakeK = (wm / dt) * 0.3;
    const muMap = map.friction;
    const holding = throttle === 0 && Math.abs(speedF) < 1.0 && !input.handbrake;
    for (const w of this.wheels) {
      w.steerAngle = this.steer * w.steerF;
      if (!w.contact) {
        w.load = 0; w.slip = 0; w.slipLat = 0;
        if (w.drive && throttle !== 0) w.spinVel += throttle * 40 * dt;
        w.spinVel *= Math.exp(-0.6 * dt);
        if (input.handbrake && w.rear) w.spinVel = 0;
        w.spin += w.spinVel * dt;
        continue;
      }
      const M = w.worldMount;
      this.pointVelocity(M, _vp);
      const compRate = -_vp.dot(up);
      const n = w.normal;
      let Fs = this.springK * w.comp + this.damperC * compRate;
      // bump stop: firm but bounded (a near-horizontal ray on a tipped car can report huge "penetration")
      if (w.s < 0) Fs += this.springK * 5 * Math.min(-w.s, 0.2) + this.damperC * 2 * Math.max(0, compRate);
      if (w.mate && w.mate.contact) Fs += this.antiRollK * (w.comp - w.mate.comp);
      // fade out as the wheel stops facing the ground, and cap the peak load per wheel
      Fs *= smoothstep(0.25, 0.6, up.dot(n));
      if (Fs > wm * GRAVITY * 9) Fs = wm * GRAVITY * 9;
      if (Fs < 0) Fs = 0;
      w.load = Fs;

      // tyre frame on the ground plane
      const ca = Math.cos(w.steerAngle), sa = Math.sin(w.steerAngle);
      _wf.copy(fwd).multiplyScalar(ca).addScaledVector(right, sa);
      _lf.copy(_wf).addScaledVector(n, -_wf.dot(n)).normalize();
      _ls.crossVectors(_lf, n).normalize();
      w.side.copy(_ls);
      this.pointVelocity(w.point, _vp);
      const vLong = _vp.dot(_lf), vLat = _vp.dot(_ls);

      let mu = def.grip * muMap * (w.wet ? 0.75 : 1) * (w.rear ? def.rearGrip ?? 0.93 : 1);
      // bog grip: terrible at road pressure, decent when aired down; soft tyres also grip a bit more anywhere
      mu *= (1 + 0.08 * soft) * (1 - w.mud * (1 - (0.25 + 0.6 * soft)));
      const hb = input.handbrake && w.rear && !input.locked;
      if (hb) mu *= 0.6;
      const maxF = Fs * mu;

      let Flat = -vLat * latK;
      if (hb) Flat *= 0.45;
      let Flong = w.drive ? perDrive : 0;
      let bF = (brake * def.brake) / nW;
      if (hb) bF = Math.max(bF, (def.brake * 1.6) / nW);
      if (holding) bF = Math.max(bF, (def.brake * 0.5) / nW);
      if (bF > 0) {
        Flong = hb || brake > 0 || holding ? 0 : Flong;
        Flong += clamp(-vLong * brakeK, -bF, bF);
      }
      // rolling resistance (sand is draggy, soft tyres more so)
      Flong -= clamp(vLong * wm * 2, -1, 1) * Fs * 0.012 * map.rolling * (1 + 2 * soft);

      // friction circle
      const tot = Math.hypot(Flong, Flat);
      let slip = 0;
      if (tot > maxF && tot > 1e-6) {
        const sc = maxF / tot; slip = 1 - sc;
        Flong *= sc; Flat *= sc;
      }
      w.slip = slip; w.slipLat = Math.abs(vLat); w.vLong = vLong;

      // suspension along ground normal at the contact point
      _f.copy(n).multiplyScalar(Fs);
      this.addForce(_f, w.point);
      // tyre force applied part way up toward the centre of mass (limits unrealistic roll-overs)
      const hgt = _tmp.subVectors(this.pos, w.point).dot(up);
      _p.copy(w.point).addScaledVector(up, hgt * (1 - def.tireRoll));
      _f.copy(_lf).multiplyScalar(Flong).addScaledVector(_ls, Flat);
      // bog suction: resists rolling regardless of tyre grip (this is what gets you stuck)
      if (w.mud > 0) _f.addScaledVector(_lf, -clamp(vLong * 2, -1, 1) * Fs * 0.75 * w.mud * (0.3 + 0.7 * P) / (def.mudFloat || 1));
      this.addForce(_f, _p);

      // wheel spin for visuals / effects
      let sv = vLong / w.r;
      if (hb) sv = 0;
      else if (w.drive && slip > 0.05 && perDrive !== 0) sv += Math.sign(perDrive) * slip * 30;
      w.spinVel = sv;
      w.spin += sv * dt;
    }

    // ---- hull vs terrain (roof, bumpers, belly) ----
    let hullContacts = 0;
    for (const lp of this.hullPts) {
      const p = _p.copy(lp).applyQuaternion(q).add(this.pos);
      const gh = T.getHeight(p.x, p.z);
      const pen = gh - p.y;
      if (pen <= 0) continue;
      hullContacts++;
      T.getNormal(p.x, p.z, _n);
      const penN = Math.min(pen * _n.y, 0.25);
      this.pointVelocity(p, _vp);
      const vn = _vp.dot(_n);
      let Fn = this.mass * (300 * penN) - this.mass * 26 * vn;
      if (Fn < 0) Fn = 0;
      _tmp.copy(_vp).addScaledVector(_n, -vn);
      const vt = _tmp.length();
      _f.copy(_n).multiplyScalar(Fn);
      if (vt > 1e-4) _f.addScaledVector(_tmp, -Math.min(Fn * 0.6 * muMap, vt * this.mass * 6) / vt);
      this.addForce(_f, p);
      if (pen > 0.5) this.pos.addScaledVector(_n, (pen - 0.5) * 0.5);
    }
    this.hullContacts = hullContacts;

    // ---- water ----
    this.inWater = 0;
    if (T.waterLevel !== null) {
      const depth = T.waterLevel - (this.pos.y + def.hull.y0);
      if (depth > 0) {
        const dd = Math.min(depth, 1.6);
        this.inWater = dd;
        F.addScaledVector(this.vel, -this.mass * 0.55 * dd);
        F.y += this.mass * GRAVITY * 0.42 * Math.min(dd, 1.2);
        this.angVel.multiplyScalar(Math.exp(-1.5 * dd * dt));
      }
      for (const w of this.wheels) w.wet = w.contact && w.point.y < T.waterLevel + 0.05;
    }

    // ---- air control ----
    if (contacts === 0 && hullContacts === 0) {
      // ramp in after take-off so holding throttle over small bumps doesn't nose-dive the car
      const a = def.air * smoothstep(0.12, 0.45, this.airTime);
      _tmp.set(input.pitch * a * this.inertia.x, -input.yaw * a * 0.8 * this.inertia.y, input.roll * a * this.inertia.z).applyQuaternion(q);
      if (!input.locked) this.torque.add(_tmp);
    }

    // aerodynamic drag
    F.addScaledVector(this.vel, -this.vel.length() * this.dragC * (this.nitroActive ? 0.75 : 1));

    // ---- integrate ----
    this.vel.addScaledVector(F, dt / this.mass);
    this.invInertiaWorld(this.torque, _tmp);
    this.angVel.addScaledVector(_tmp, dt);
    this.angVel.multiplyScalar(Math.exp(-(contacts > 0 ? 0.35 : 0.12) * dt));
    const am = this.angVel.length();
    if (am > 14) this.angVel.multiplyScalar(14 / am);
    this.pos.addScaledVector(this.vel, dt);
    const w = this.angVel;
    _qw.set(w.x, w.y, w.z, 0).multiply(q);
    q.x += _qw.x * 0.5 * dt; q.y += _qw.y * 0.5 * dt; q.z += _qw.z * 0.5 * dt; q.w += _qw.w * 0.5 * dt;
    q.normalize();

    this.collideObstacles();
    this.keepInBounds();

    // ---- stunt tracking ----
    if (contacts === 0 && hullContacts === 0) {
      this.airTime += dt;
      _qi.copy(q).invert();
      _tmp.copy(this.angVel).applyQuaternion(_qi);
      this.airRot.x += _tmp.x * dt; this.airRot.y += _tmp.y * dt; this.airRot.z += _tmp.z * dt;
      this.lastVelY = this.vel.y;
    } else {
      if (this.airTime > 0.25) {
        this.events.push({
          type: 'land', air: this.airTime, pitch: this.airRot.x, yaw: this.airRot.y, roll: this.airRot.z,
          clean: up.y > 0.55 && contacts >= 2, impact: -this.lastVelY,
        });
      }
      this.airTime = 0; this.airRot.set(0, 0, 0);
    }

    // ---- engine rpm / gear (for HUD + audio) ----
    const gears = 5, top = def.engine.top, v = Math.abs(speedF);
    const g = clamp(Math.floor((v / top) * gears * 1.08) + 1, 1, gears);
    const lo = ((g - 1) / gears) * top / 1.08, hi = (g / gears) * top / 1.08;
    let r = 0.22 + 0.72 * clamp((v - lo) / Math.max(hi - lo, 0.1), 0, 1);
    let maxSlip = 0;
    for (const wh of this.wheels) if (wh.drive) maxSlip = Math.max(maxSlip, wh.contact ? wh.slip : 1);
    if (Math.abs(throttle) > 0.05) r = Math.max(r, 0.25 + Math.abs(throttle) * maxSlip * 0.7);
    if (contacts === 0 && Math.abs(throttle) > 0.05) r = 0.95;
    this.rpm += (r - this.rpm) * Math.min(1, dt * 8);
    this.gear = g;
    this.gearLabel = speedF < -0.8 ? 'R' : (v < 0.8 && throttle === 0 ? 'N' : String(g));
  }

  collideObstacles() {
    const def = this.def, T = this.terrain;
    const hw = def.dims.w * 0.5;
    _fwd.set(0, 0, 1).applyQuaternion(this.quat);
    const len = def.dims.l;
    const nC = Math.max(1, Math.round(len / def.dims.w));
    const bottom = this.pos.y + def.hull.y0 - 0.6;
    for (let i = 0; i < nC; i++) {
      const zl = nC === 1 ? 0 : -len / 2 + hw + (i * (len - 2 * hw)) / (nC - 1);
      const cx = this.pos.x + _fwd.x * zl, cz = this.pos.z + _fwd.z * zl;
      const cy = this.pos.y + _fwd.y * zl;
      T.forEachObstacle(cx, cz, o => {
        if (bottom > o.top || (o.base !== undefined && this.pos.y + def.hull.y1 < o.base)) return;
        const dx = cx - o.x, dz = cz - o.z, R = hw + o.r, d2 = dx * dx + dz * dz;
        if (d2 >= R * R || d2 < 1e-8) return;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = R - d;
        this.pos.x += nx * pen; this.pos.z += nz * pen;
        _n.set(nx, 0, nz);
        _p.set(o.x + nx * o.r, cy, o.z + nz * o.r);
        this.pointVelocity(_p, _vp);
        const vn = _vp.dot(_n);
        if (vn < 0) {
          _tmp.subVectors(_p, this.pos);
          _tmp2.crossVectors(_tmp, _n);
          this.invInertiaWorld(_tmp2, _tmp2);
          _tmp2.cross(_tmp);
          const k = 1 / this.mass + _n.dot(_tmp2);
          const j = (-(1 + 0.2) * vn) / k;
          _f.copy(_n).multiplyScalar(j);
          this.applyImpulse(_f, _p);
          // tangential friction
          this.pointVelocity(_p, _vp);
          _tmp.copy(_vp).addScaledVector(_n, -_vp.dot(_n)); _tmp.y = 0;
          const vt = _tmp.length();
          if (vt > 0.01) {
            const jt = Math.min(j * 0.3, vt * this.mass * 0.3);
            _f.copy(_tmp).multiplyScalar(-jt / vt);
            this.applyImpulse(_f, _p);
          }
          if (-vn > 2) this.events.push({ type: 'hit', strength: -vn });
        }
      });
    }
  }

  keepInBounds() {
    const lim = WORLD_SIZE / 2 - 8;
    if (Math.abs(this.pos.x) > lim) { this.pos.x = Math.sign(this.pos.x) * lim; this.vel.x *= -0.3; }
    if (Math.abs(this.pos.z) > lim) { this.pos.z = Math.sign(this.pos.z) * lim; this.vel.z *= -0.3; }
    const gh = this.terrain.getHeight(this.pos.x, this.pos.z);
    if (this.pos.y < gh - 2.5) { // fell through somehow: pop back out
      this.pos.y = gh + 2;
      if (this.vel.y < 0) this.vel.y = 0;
    }
    if (!isFinite(this.pos.x + this.pos.y + this.pos.z + this.quat.w)) this.resetAt(0, 0, 0);
  }

  // alpha: how far (0..1) real time has advanced past the last physics step
  syncVisual(dt, alpha = 1) {
    this.rpos.lerpVectors(this.prevPos, this.pos, alpha);
    this.rquat.slerpQuaternions(this.prevQuat, this.quat, alpha);
    this.group.position.copy(this.rpos);
    this.group.quaternion.copy(this.rquat);
    const k = dt > 0 ? 1 - Math.exp(-30 * dt) : 1;
    for (const w of this.wheels) {
      const target = clamp(w.s, -0.05, w.rest);
      w.vs += (target - w.vs) * (w.contact ? 1 : k);
      w.steerG.position.set(w.mount.x, w.mount.y - w.vs, w.mount.z);
      w.steerG.rotation.y = -w.steerAngle;
      w.spinG.rotation.x = w.spin % (Math.PI * 2);
    }
    if (this.driver) {
      // the driver looks into the turn and works the wheel
      this.driver.head.rotation.y += (-this.steer * 0.5 - this.driver.head.rotation.y) * k;
      if (this.driver.wheel) this.driver.wheel.rotation.z = this.steer * 2.2;
    }
    if (this.updateUnder) this.updateUnder();
    if (this.interior) {
      // speedo and tacho needles sweep 240 degrees, with a touch of lag
      for (const n of this.interior.needles) {
        const v = n.kind === 'speed' ? Math.abs(this.speedFwd) / (this.def.engine.top * 1.1) : this.rpm;
        const target = -2.094 + clamp(v, 0, 1) * 4.19;
        n.pivot.rotation.z += (target - n.pivot.rotation.z) * k;
      }
    }
  }

  dispose(scene) {
    scene.remove(this.group);
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const k in this.M) this.M[k].dispose();
    if (this.headlights) for (const L of this.headlights) L.dispose();
  }
}
