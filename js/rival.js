// AI rival for Checkpoint Rush: drives the same physics car as the player, following the trail.
// It aims at a point ahead on the route and brakes for bends it can't take flat out.
const RIVAL_GRIP = 3;     // m/s² of cornering it dares: brisk, but beatable
const RIVAL_PACE = 0.55;  // share of the car's top speed it uses on straights

class Rival {
  constructor(vehicle, terrain) {
    this.v = vehicle; this.T = terrain;
    this.idx = 0; this.next = 1; this.done = false; this.stuck = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, roll: 0, deflate: false, inflate: false, pitch: 0, yaw: 0, locked: true };
  }

  // nearest route point, searched a little way around the last one
  track() {
    const R = this.T.route, N = R.length, p = this.v.pos;
    let best = this.idx, bd = 1e18;
    for (let k = -10; k <= 40; k++) {
      const i = (this.idx + k + N) % N, d = (R[i].x - p.x) ** 2 + (R[i].z - p.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    this.idx = best;
    return bd;
  }

  drive(dt, locked) {
    const v = this.v, R = this.T.route, N = R.length, inp = this.input;
    inp.locked = locked;
    if (this.track() > 30 * 30) this.reset();   // fell off the trail somewhere: back onto it
    const spd = v.speedFwd;
    // steer at a point further ahead the faster we go
    const look = (this.idx + Math.round((7 + Math.abs(spd) * 0.45) / 3)) % N, t = R[look];
    let err = Math.atan2(t.x - v.pos.x, t.z - v.pos.z) - v.heading();
    err = Math.atan2(Math.sin(err), Math.cos(err));
    inp.steer = clamp(-err * 2.6, -1, 1);
    // the speed every bend ahead allows, minus the braking room to get down to it
    let vT = v.def.engine.top * RIVAL_PACE;
    const grip = RIVAL_GRIP * (0.4 + 0.8 * v.def.stats.speed);   // slow cars corner slower too
    for (let k = 2; k < 40; k += 2) {
      const a = R[(this.idx + k) % N], b = R[(this.idx + k + 4) % N], c = R[(this.idx + k + 8) % N];
      let turn = Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z);
      turn = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      const vBend = Math.sqrt(grip * 12 / Math.max(turn, 0.01));   // 12 m arc: radius = arc / angle
      vT = Math.min(vT, Math.sqrt(vBend * vBend + 2 * 6 * k * 3));
    }
    vT = Math.max(vT, 7);
    inp.throttle = spd < vT ? 1 : 0;
    inp.brake = spd > vT + 1.5 ? 1 : 0;
    inp.nitro = false;   // nitro is the player's edge
    // stuck against something, or on its roof: put it back on the trail
    if (!locked && Math.abs(spd) < 1.2) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 3) this.reset();
    return inp;
  }

  reset() {
    const R = this.T.route, N = R.length, a = R[this.idx], b = R[(this.idx + 2) % N];
    this.v.resetAt(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z));
    this.stuck = 0;
  }
}
