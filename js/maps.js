'use strict';
// ---------- Map / biome definitions ----------
// height(x,z,noise) -> metres.  color(out, h, slope, x, z, noise, palette, waterLevel) writes a THREE.Color.

function duneHeight(x, z, n) {
  let h = n.fbm(x * 0.0016, z * 0.0016, 3) * 24;
  const w = n.fbm(x * 0.003 + 7, z * 0.003, 2) * 60;
  const r = n.ridged((x + w) * 0.0055, (z * 0.6 + w * 0.3) * 0.0055, 2);
  h += r * r * 18;
  h += n.fbm(x * 0.02, z * 0.02, 2) * 1.2;
  h += Math.sin((x + z * 0.3) * 0.6 + n.noise2(x * 0.01, z * 0.01) * 4) * 0.05;
  return h;
}

function duneColor(o, h, s, x, z, n, P) {
  const v = n.noise2(x * 0.01, z * 0.01) * 0.5 + 0.5;
  o.copy(P.sandA).lerp(P.sandB, v * 0.8);
  o.lerp(P.sandC, smoothstep(0.08, 0.3, s) * 0.6);
  const st = n.noise2(x * 0.004 + 40, z * 0.004);
  if (st > 0.45) o.lerp(P.rock, Math.min(1, (st - 0.45) * 1.3));
  o.lerp(P.rock, smoothstep(0.42, 0.65, s));
}

const DESERT_PROPS = [
  { kind: 'cactus', count: 380, maxSlope: 0.3, avoidRoad: 8, scale: [0.7, 1.4], cluster: -0.2, collide: true },
  { kind: 'rock', count: 260, maxSlope: 0.8, avoidRoad: 8, scale: [0.6, 2.6], color: 0x9a7452, collide: true },
  { kind: 'shrub', count: 650, maxSlope: 0.4, avoidRoad: 4, scale: [0.5, 1.1], color: 0x8a7a45 },
  { kind: 'deadtree', count: 70, maxSlope: 0.3, avoidRoad: 9, scale: [0.8, 1.3], collide: true },
];

const MAPS = [
  {
    id: 'pine', name: 'Pine Valley', tag: 'Forest · Lake · Grip',
    desc: 'Rolling meadows, dense pine forest and a cold mountain lake. Great all-round grip.',
    seed: 1337,
    thumb: 'linear-gradient(170deg,#7fb2df 0%,#cfe2ef 42%,#5c8a34 43%,#2c4a1a 100%)',
    env: {
      skyTop: 0x2f6fbf, skyHorizon: 0xcfe2ef, skyBottom: 0x7c8f6a, sunDir: [0.5, 0.62, 0.3], sunColor: 0xfff0d8,
      sunIntensity: 3.0, hemiSky: 0xcfe6ff, hemiGround: 0x3d4a2a, hemiIntensity: 1.0, fogDensity: 0.0024,
      exposure: 0.9, night: false, stars: 0, envIntensity: 0.9,
    },
    water: { level: -9, color: 0x24576a },
    friction: 1.0, rolling: 1.0,
    dust: 0x7a6548, track: 0x2b2218, trackAlpha: 0.45, dustAmount: 0.8,
    palette: { grassA: 0x45702a, grassB: 0x7a9840, dirt: 0x6e5638, rock: 0x77746e, sand: 0xbfae80, road: 0x8a6c48 },
    height(x, z, n) {
      let h = n.fbm(x * 0.0022, z * 0.0022, 5) * 34;
      h += n.ridged(x * 0.005 + 31, z * 0.005 - 17, 3) * 12;
      h += n.fbm(x * 0.025, z * 0.025, 2) * 1.4;
      const dx = x - 160, dz = z + 150;
      h -= 26 * Math.exp(-(dx * dx + dz * dz) / (120 * 120));
      return h;
    },
    color(o, h, s, x, z, n, P, wl) {
      const v = n.noise2(x * 0.015, z * 0.015) * 0.5 + 0.5;
      o.copy(P.grassA).lerp(P.grassB, v);
      const fine = n.noise2(x * 0.07, z * 0.07);
      if (fine > 0.5) o.lerp(P.dirt, Math.min(0.5, (fine - 0.5) * 2));
      o.lerp(P.dirt, smoothstep(0.14, 0.3, s));
      o.lerp(P.rock, smoothstep(0.36, 0.58, s));
      if (wl !== null) o.lerp(P.sand, 1 - smoothstep(wl + 0.4, wl + 2.6, h));
    },
    props: [
      { kind: 'pine', count: 2600, maxSlope: 0.36, avoidRoad: 9, scale: [0.8, 1.7], cluster: -0.15, color: 0x2f5a2c, collide: true },
      { kind: 'broadleaf', count: 420, maxSlope: 0.3, avoidRoad: 9, scale: [0.8, 1.3], cluster: -0.35, color: 0x4f7d2e, collide: true },
      { kind: 'rock', count: 320, maxSlope: 0.9, avoidRoad: 8, scale: [0.5, 2.8], color: 0x7d7b76, collide: true },
      { kind: 'shrub', count: 900, maxSlope: 0.45, avoidRoad: 4, scale: [0.6, 1.4], color: 0x4a6e2a },
    ],
  },
  {
    id: 'dunes', name: 'Amber Dunes', tag: 'Desert · Sand · Jumps',
    desc: 'Endless sand dunes with sharp crests — perfect for huge jumps. Loose sand saps grip.',
    seed: 2024,
    thumb: 'linear-gradient(170deg,#5aa0d8 0%,#f3dcae 45%,#e0b06a 46%,#a8703a 100%)',
    env: {
      skyTop: 0x2a78d0, skyHorizon: 0xf2e2c4, skyBottom: 0xd2a868, sunDir: [-0.35, 0.72, 0.45], sunColor: 0xfff2dc,
      sunIntensity: 3.4, hemiSky: 0xd8ecff, hemiGround: 0x8a6a40, hemiIntensity: 1.0, fogDensity: 0.002,
      exposure: 0.85, night: false, stars: 0, envIntensity: 0.9,
    },
    water: null,
    friction: 0.78, rolling: 1.8,
    dust: 0xd8b07a, track: 0x9a6a3a, trackAlpha: 0.5, dustAmount: 1.4,
    palette: { sandA: 0xe6bd80, sandB: 0xd49a58, sandC: 0xb8783e, rock: 0x9a6a46, road: 0xb08050 },
    height: duneHeight,
    color: duneColor,
    props: DESERT_PROPS,
  },
  {
    id: 'frost', name: 'Frostpeak Pass', tag: 'Snow · Ice · Mountains',
    desc: 'High alpine pass under falling snow. Slippery, steep and beautiful.',
    seed: 77,
    thumb: 'linear-gradient(170deg,#8ea8c4 0%,#dfe8f2 45%,#f4f7fb 46%,#9aa8b8 100%)',
    env: {
      skyTop: 0x5d7a9e, skyHorizon: 0xdbe4ee, skyBottom: 0xc8d2de, sunDir: [0.4, 0.45, -0.5], sunColor: 0xf4f1ff,
      sunIntensity: 2.3, hemiSky: 0xd6e4f6, hemiGround: 0x8a96a6, hemiIntensity: 1.1, fogDensity: 0.0042,
      exposure: 0.85, night: false, stars: 0, envIntensity: 1.0,
    },
    water: null,
    friction: 0.62, rolling: 1.4,
    dust: 0xf4f8ff, track: 0x8a97a8, trackAlpha: 0.55, dustAmount: 0.9,
    weather: 'snow',
    palette: { snowA: 0xf3f6fa, snowB: 0xdde6f0, rock: 0x5e6268, ice: 0xb6d2e6, road: 0xa8a8a8 },
    height(x, z, n) {
      let h = n.ridged(x * 0.002, z * 0.002, 5) * 60 - 10;
      h += n.fbm(x * 0.005, z * 0.005, 3) * 12;
      const d = Math.sqrt(x * x + z * z);
      h *= 0.35 + 0.65 * smoothstep(120, 380, d);
      h += n.fbm(x * 0.03, z * 0.03, 2) * 0.9;
      return h;
    },
    color(o, h, s, x, z, n, P) {
      const v = n.noise2(x * 0.02, z * 0.02) * 0.5 + 0.5;
      o.copy(P.snowA).lerp(P.snowB, v);
      if (s < 0.05 && n.noise2(x * 0.006, z * 0.006) > 0.4) o.lerp(P.ice, 0.6);
      o.lerp(P.rock, smoothstep(0.38, 0.62, s));
    },
    props: [
      { kind: 'pine', snow: true, count: 1800, maxSlope: 0.34, avoidRoad: 9, scale: [0.8, 1.6], cluster: -0.05, color: 0x284a34, collide: true },
      { kind: 'rock', snow: true, count: 340, maxSlope: 0.9, avoidRoad: 8, scale: [0.6, 3.0], color: 0x6a6e75, collide: true },
    ],
  },
  {
    id: 'canyon', name: 'Redstone Canyon', tag: 'Sunset · Mesas · Rock',
    desc: 'Terraced red-rock mesas glowing in the setting sun. Rocky, grippy and treacherous.',
    seed: 4321,
    thumb: 'linear-gradient(170deg,#4a3a7a 0%,#ff9a5a 44%,#c0532c 45%,#6a2a18 100%)',
    env: {
      skyTop: 0x3c3f86, skyHorizon: 0xffa868, skyBottom: 0x8a4a30, sunDir: [-0.7, 0.16, 0.35], sunColor: 0xffb070,
      sunIntensity: 3.2, hemiSky: 0xffc8a0, hemiGround: 0x5a2a1a, hemiIntensity: 0.8, fogDensity: 0.0026,
      exposure: 0.95, night: false, stars: 0, envIntensity: 0.8,
    },
    water: null,
    friction: 0.95, rolling: 1.1,
    dust: 0xc0704a, track: 0x5a2a18, trackAlpha: 0.4, dustAmount: 1.0,
    palette: { redA: 0xb4532e, redB: 0xd8875a, cream: 0xe0b48a, floor: 0xc07a50, dark: 0x6e3020, road: 0x9a6040 },
    height(x, z, n) {
      const v = n.fbm(x * 0.0028, z * 0.0028, 4) * 0.5 + 0.5;
      let m = smoothstep(0.42, 0.62, v) * 34 + smoothstep(0.62, 0.8, v) * 22;
      const step = 8, k = m / step, fl = Math.floor(k), f = k - fl;
      m = (fl + smoothstep(0.5, 1.0, f)) * step;
      return m + n.fbm(x * 0.012, z * 0.012, 3) * 3 + n.fbm(x * 0.05, z * 0.05, 2) * 0.5;
    },
    color(o, h, s, x, z, n, P) {
      const t = h * 0.45 + n.noise2(x * 0.01, z * 0.01) * 1.5;
      const band = Math.sin(t) * 0.5 + 0.5;
      o.copy(P.redA).lerp(P.redB, band);
      if (Math.sin(t * 0.37 + 1.0) > 0.75) o.lerp(P.cream, 0.55);
      o.lerp(P.floor, 1 - smoothstep(0.08, 0.22, s));
      o.lerp(P.dark, smoothstep(0.5, 0.8, s) * 0.5);
    },
    props: [
      { kind: 'rock', count: 420, maxSlope: 0.9, avoidRoad: 8, scale: [0.6, 3.2], color: 0x9a4c2e, collide: true },
      { kind: 'shrub', count: 650, maxSlope: 0.3, avoidRoad: 4, scale: [0.5, 1.2], color: 0x6c7a3a },
      { kind: 'deadtree', count: 90, maxSlope: 0.25, avoidRoad: 9, scale: [0.8, 1.4], collide: true },
      { kind: 'cactus', count: 70, maxSlope: 0.25, avoidRoad: 9, scale: [0.6, 1.0], collide: true },
    ],
  },
  {
    id: 'moon', name: 'Moonlit Dunes', tag: 'Night · Headlights · Stars',
    desc: 'The dunes after dark. Navigate by headlights and starlight.',
    seed: 9090,
    thumb: 'linear-gradient(170deg,#050a1a 0%,#1b2a4a 45%,#3a4660 46%,#151b2a 100%)',
    env: {
      skyTop: 0x02040c, skyHorizon: 0x1a2744, skyBottom: 0x0a0e18, sunDir: [0.3, 0.55, -0.6], sunColor: 0x9fb6ff,
      sunIntensity: 0.7, hemiSky: 0x3a4f80, hemiGround: 0x10121a, hemiIntensity: 0.45, fogDensity: 0.0036,
      exposure: 1.15, night: true, stars: 1, envIntensity: 0.35,
    },
    water: null,
    friction: 0.78, rolling: 1.8,
    dust: 0x8a8aa0, track: 0x4a3a2a, trackAlpha: 0.5, dustAmount: 1.2,
    palette: { sandA: 0xd8b888, sandB: 0xc49a68, sandC: 0xa8784a, rock: 0x7a6250, road: 0xa08060 },
    height: duneHeight,
    color: duneColor,
    props: DESERT_PROPS,
  },
];
