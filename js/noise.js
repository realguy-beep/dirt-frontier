'use strict';
// ---------- Math helpers + seeded simplex noise ----------

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const SN_GRAD = new Float32Array([1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1]);
const SN_F2 = 0.5 * (Math.sqrt(3) - 1);
const SN_G2 = (3 - Math.sqrt(3)) / 6;

class SimplexNoise {
  constructor(seed) {
    const rnd = mulberry32((seed >>> 0) || 1);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  noise2(xin, yin) {
    const perm = this.perm;
    const s = (xin + yin) * SN_F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * SN_G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    let i1, j1;
    if (x0 > y0) { i1 = 1; j1 = 0; } else { i1 = 0; j1 = 1; }
    const x1 = x0 - i1 + SN_G2, y1 = y0 - j1 + SN_G2;
    const x2 = x0 - 1 + 2 * SN_G2, y2 = y0 - 1 + 2 * SN_G2;
    const ii = i & 255, jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { const g = (perm[ii + perm[jj]] & 7) * 2; t0 *= t0; n += t0 * t0 * (SN_GRAD[g] * x0 + SN_GRAD[g + 1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { const g = (perm[ii + i1 + perm[jj + j1]] & 7) * 2; t1 *= t1; n += t1 * t1 * (SN_GRAD[g] * x1 + SN_GRAD[g + 1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { const g = (perm[ii + 1 + perm[jj + 1]] & 7) * 2; t2 *= t2; n += t2 * t2 * (SN_GRAD[g] * x2 + SN_GRAD[g + 1] * y2); }
    return 70 * n;
  }

  // fractal brownian motion, roughly [-1, 1]
  fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * this.noise2(x * f + o * 17.3, y * f - o * 9.1);
      n += a; a *= gain; f *= lac;
    }
    return s / n;
  }

  // ridged noise, [0, 1], sharp crests
  ridged(x, y, oct = 4, lac = 2, gain = 0.5) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let o = 0; o < oct; o++) {
      let v = 1 - Math.abs(this.noise2(x * f + o * 31.7, y * f + o * 7.7));
      v *= v;
      s += a * v; n += a; a *= gain; f *= lac;
    }
    return s / n;
  }
}
