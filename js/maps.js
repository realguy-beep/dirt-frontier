'use strict';
// ---------- Map / biome definitions ----------
// height(x,z,noise) -> metres.  color(out, h, slope, x, z, noise, palette, waterLevel) writes a THREE.Color.

function duneHeight(x, z, n) {
  let h = n.fbm(x * 0.0013, z * 0.0013, 3) * 30;
  const w = n.fbm(x * 0.003 + 7, z * 0.003, 2) * 60;
  const r = n.ridged((x + w) * 0.0045, (z * 0.6 + w * 0.3) * 0.0045, 2);
  h += smoothstep(0.15, 1.0, r) * 15;            // rounded dune tops
  h += n.fbm(x * 0.018, z * 0.018, 2) * 0.6;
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

// 0..1 where Granite Crags' bare rock slabs break through (in map units, before the world scale)
function cragSlab(x, z, n) { return smoothstep(0.25, 0.42, n.fbm(x * 0.009 + 31, z * 0.009 - 12, 2)); }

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
      skyTop: 0x4a8acc, skyHorizon: 0xf4e4c8, skyBottom: 0x8a9a6a, sunDir: [0.6, 0.36, 0.32], sunColor: 0xffdcaa,
      sunIntensity: 3.1, hemiSky: 0xdcebff, hemiGround: 0x4a5a30, hemiIntensity: 1.05, fogDensity: 0.0021,
      exposure: 0.9, night: false, stars: 0, envIntensity: 0.9,
    },
    water: { level: -9, color: 0x2a6e7a },
    friction: 1.0, rolling: 1.0,
    dust: 0x7a6548, track: 0x2b2218, trackAlpha: 0.45, dustAmount: 0.8,
    palette: { grassA: 0x4a8230, grassB: 0x8cae46, dirt: 0x7a5c3a, rock: 0x86827a, sand: 0xcab888, road: 0x9a7a52 },
    grass: { density: 1, height: 0.75, flowers: { density: 0.75, colors: [0xfff6ee, 0xffd23a, 0xb08aff, 0xff86a8] } },
    height(x, z, n) {
      // big, soft rolling hills with gentler ones on top
      let h = n.fbm(x * 0.0013, z * 0.0013, 4) * 50;
      h += n.fbm(x * 0.0042 + 31, z * 0.0042 - 17, 3) * 11;
      h += n.fbm(x * 0.022, z * 0.022, 2) * 0.8;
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
      { kind: 'rock', count: 320, maxSlope: 0.9, avoidRoad: 8, scale: [0.5, 2.8], color: 0x8a8780, moss: 0x5a8a2e, collide: true },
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
    grass: { density: 0.24, height: 0.55, tint: 0xa89a58, flowers: { density: 0.25, colors: [0xffd040, 0xff8a5a, 0xfff2e0, 0xd86ab0] } },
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
      let h = n.fbm(x * 0.0013, z * 0.0013, 4) * 52 + n.fbm(x * 0.0045 + 9, z * 0.0045 - 4, 3) * 11;
      const d = Math.sqrt(x * x + z * z);
      h *= 0.45 + 0.55 * smoothstep(100, 380, d);
      h += smoothstep(260, 470, d) * 30 * (n.fbm(x * 0.004 + 50, z * 0.004, 2) * 0.5 + 0.7);
      h += n.fbm(x * 0.025, z * 0.025, 2) * 0.6;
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
    id: 'canyon', bridgeGap: 9, name: 'Redstone Canyon', tag: 'Sunset · Mesas · Rock',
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
    grass: { density: 0.5, height: 0.6, tint: 0x8e9448, flowers: { density: 0.35, colors: [0xffd040, 0xff7a50, 0xf6ecff, 0xe86ab0] } },
    palette: { redA: 0xb4532e, redB: 0xd8875a, cream: 0xe0b48a, floor: 0xc07a50, dark: 0x6e3020, road: 0x9a6040 },
    height(x, z, n) {
      const v = n.fbm(x * 0.0022, z * 0.0022, 4) * 0.5 + 0.5;
      let m = smoothstep(0.38, 0.66, v) * 30 + smoothstep(0.62, 0.84, v) * 18;
      const step = 8, k = m / step, fl = Math.floor(k), f = k - fl;
      m = (fl + smoothstep(0.25, 1.0, f)) * step;
      return m + n.fbm(x * 0.0015 + 20, z * 0.0015, 3) * 16 + n.fbm(x * 0.012, z * 0.012, 3) * 2.5;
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
    grass: { density: 0.18, height: 0.5, tint: 0x8a8462 },
    palette: { sandA: 0xd8b888, sandB: 0xc49a68, sandC: 0xa8784a, rock: 0x7a6250, road: 0xa08060 },
    height: duneHeight,
    color: duneColor,
    props: DESERT_PROPS,
  },
];

// ---------- extra hand-made biomes ----------
MAPS.push(
  {
    id: 'autumn', name: 'Autumn Highlands', tag: 'Fall colours · Hills · River',
    desc: 'Golden birch forest on steep rolling highlands, split by a cold winding river.',
    seed: 5150,
    thumb: 'linear-gradient(170deg,#9fb8d0 0%,#f0dcc0 42%,#c8742a 43%,#6a3a1a 100%)',
    env: {
      skyTop: 0x4a78b0, skyHorizon: 0xf0dcc4, skyBottom: 0x8a7a5a, sunDir: [-0.55, 0.38, 0.4], sunColor: 0xffe0b8,
      sunIntensity: 2.8, hemiSky: 0xe8dcc8, hemiGround: 0x5a3a20, hemiIntensity: 0.95, fogDensity: 0.0028,
      exposure: 0.92, night: false, stars: 0, envIntensity: 0.85,
    },
    water: { level: -7, color: 0x2e6672 },
    grass: { density: 0.9, height: 0.8, flowers: { density: 0.6, colors: [0xffb02a, 0xfff0d6, 0xe0602a, 0xffd860] } },
    friction: 0.9, rolling: 1.15,
    dust: 0x7a5a3a, track: 0x3a2414, trackAlpha: 0.45, dustAmount: 0.8,
    palette: { grassA: 0x8a7a32, grassB: 0xb0862e, leaf: 0xb4541e, dirt: 0x6a4a2c, rock: 0x7a7068, sand: 0xb8a07a, road: 0x7a5a3a },
    height(x, z, n) {
      let h = n.fbm(x * 0.0015, z * 0.0015, 4) * 46 + n.fbm(x * 0.0048 - 11, z * 0.0048 + 5, 3) * 13;
      // a winding river valley across the map
      const rv = z - 120 * Math.sin(x * 0.006) - n.noise2(x * 0.003, 7) * 60;
      h -= 24 * Math.exp(-(rv * rv) / (40 * 40));
      h += n.fbm(x * 0.03, z * 0.03, 2) * 0.8;
      return h;
    },
    color(o, h, s, x, z, n, P, wl) {
      const v = n.noise2(x * 0.012, z * 0.012) * 0.5 + 0.5;
      o.copy(P.grassA).lerp(P.grassB, v);
      const l = n.noise2(x * 0.05, z * 0.05);
      if (l > 0.3) o.lerp(P.leaf, Math.min(0.6, (l - 0.3) * 1.5));
      o.lerp(P.dirt, smoothstep(0.14, 0.3, s));
      o.lerp(P.rock, smoothstep(0.36, 0.58, s));
      if (wl !== null) o.lerp(P.sand, 1 - smoothstep(wl + 0.4, wl + 2.4, h));
    },
    props: [
      { kind: 'broadleaf', count: 1300, maxSlope: 0.36, avoidRoad: 9, scale: [0.8, 1.5], cluster: -0.2, color: 0xc8641e, collide: true },
      { kind: 'broadleaf', count: 700, maxSlope: 0.36, avoidRoad: 9, scale: [0.8, 1.4], cluster: -0.1, color: 0xe0a82a, collide: true },
      { kind: 'pine', count: 450, maxSlope: 0.36, avoidRoad: 9, scale: [0.8, 1.5], cluster: 0.1, color: 0x34522a, collide: true },
      { kind: 'rock', count: 300, maxSlope: 0.9, avoidRoad: 8, scale: [0.5, 2.6], color: 0x857e74, moss: 0x8a7a30, collide: true },
      { kind: 'shrub', count: 700, maxSlope: 0.45, avoidRoad: 4, scale: [0.6, 1.3], color: 0x9a5a22 },
    ],
  },
  {
    id: 'ash', name: 'Ashfall Badlands', tag: 'Volcano · Lava · Black sand',
    desc: 'Black volcanic sand, jagged rock and glowing lava pools under a smoky sky. Stay out of the orange stuff.',
    seed: 6660,
    thumb: 'linear-gradient(170deg,#3a2a2a 0%,#a8604a 44%,#2a2422 45%,#ff6a1a 100%)',
    env: {
      skyTop: 0x2a2228, skyHorizon: 0xb07a5a, skyBottom: 0x3a2a24, sunDir: [0.3, 0.3, 0.6], sunColor: 0xffb890,
      sunIntensity: 2.2, hemiSky: 0xc89a80, hemiGround: 0x301a14, hemiIntensity: 0.7, fogDensity: 0.0034,
      exposure: 1.0, night: false, stars: 0, envIntensity: 0.6,
    },
    water: { level: -6, color: 0xff5a10, emissive: 0xff4a00, lava: true },
    grass: { density: 0.22, height: 0.5, tint: 0x5e6034 },
    friction: 0.85, rolling: 1.3,
    dust: 0x3a3434, track: 0x141210, trackAlpha: 0.55, dustAmount: 1.1,
    palette: { ashA: 0x2e2b2a, ashB: 0x4a4542, rock: 0x1e1a1a, rust: 0x7a3a22, sulfur: 0xb8a040, road: 0x5a504a },
    height(x, z, n) {
      let h = n.fbm(x * 0.0015, z * 0.0015, 4) * 40 - 2;
      h += n.fbm(x * 0.005 + 3, z * 0.005, 3) * 9;
      // a volcano with a crater
      const vx = x + 260, vz = z - 240, d2 = vx * vx + vz * vz;
      h += 70 * Math.exp(-d2 / (140 * 140)) - 40 * Math.exp(-d2 / (40 * 40));
      h += n.fbm(x * 0.03, z * 0.03, 2) * 0.6;
      return h;
    },
    color(o, h, s, x, z, n, P, wl) {
      const v = n.noise2(x * 0.02, z * 0.02) * 0.5 + 0.5;
      o.copy(P.ashA).lerp(P.ashB, v);
      const r = n.noise2(x * 0.008 + 9, z * 0.008);
      if (r > 0.35) o.lerp(P.rust, Math.min(0.6, (r - 0.35) * 1.6));
      o.lerp(P.rock, smoothstep(0.3, 0.55, s));
      if (wl !== null) o.lerp(P.sulfur, (1 - smoothstep(wl + 0.3, wl + 2.0, h)) * 0.7);
    },
    props: [
      { kind: 'rock', count: 520, maxSlope: 0.9, avoidRoad: 8, scale: [0.6, 3.4], color: 0x2a2424, collide: true },
      { kind: 'deadtree', count: 160, maxSlope: 0.3, avoidRoad: 9, scale: [0.8, 1.4], collide: true },
      { kind: 'shrub', count: 240, maxSlope: 0.3, avoidRoad: 4, scale: [0.4, 0.9], color: 0x4a4a2a },
    ],
  },
  {
    id: 'crags', name: 'Granite Crags', tag: 'Boulders · Shards · Crawling',
    desc: 'A shattered granite upland: thread the stone forest, squeeze through the gorge, pick a line through boulders, shards, slabs and spires.',
    seed: 6161, trailRocks: 2.6,
    thumb: 'linear-gradient(170deg,#b8cad6 0%,#eef0ee 44%,#9a958a 45%,#5a564e 100%)',
    // one granite hue in many values; green and blue held back for grass and the tarn
    env: {
      skyTop: 0x6a92bc, skyHorizon: 0xf2eee8, skyBottom: 0x9a9488, sunDir: [0.45, 0.42, -0.5], sunColor: 0xffe8cc,
      sunIntensity: 3.0, hemiSky: 0xe4ecf2, hemiGround: 0x5e5a50, hemiIntensity: 1.0, fogDensity: 0.0027,   // pale haze makes it read huge
      exposure: 0.92, night: false, stars: 0, envIntensity: 0.85,
    },
    water: { level: -12, color: 0x3a7a86 },
    friction: 1.05, rolling: 1.15,
    dust: 0x9a958a, track: 0x3a362e, trackAlpha: 0.4, dustAmount: 0.9,
    palette: { grassA: 0x6a7a3a, grassB: 0x8e9450, gravel: 0x9a958a, slab: 0xb4afa4, granite: 0x86827a, dark: 0x55514a, sand: 0xc4bcaa, road: 0x8e877a },
    grass: { density: 0.45, height: 0.55, tint: 0x8a9050, flowers: { density: 0.3, colors: [0xfff6ee, 0xc8a0ff, 0xffd23a, 0xff9a6a] } },   // grass shader wants 4
    height(x, z, n) {
      // knobbly granite hills with ridges, tors and a tarn
      let h = n.fbm(x * 0.0016, z * 0.0016, 4) * 42;
      h += n.ridged(x * 0.004 + 11, z * 0.004 - 7, 3) * 16;
      h += n.fbm(x * 0.011, z * 0.011, 3) * 3.5;
      h += cragSlab(x, z, n) * 3;   // bare granite slabs swell out of the turf
      const dx = x + 140, dz = z - 170;
      h -= 30 * Math.exp(-(dx * dx + dz * dz) / (95 * 95));
      return h;
    },
    color(o, h, s, x, z, n, P, wl) {
      const v = n.noise2(x * 0.014, z * 0.014) * 0.5 + 0.5;
      o.copy(P.grassA).lerp(P.grassB, v);
      const g = n.noise2(x * 0.03 + 5, z * 0.03);
      if (g > 0.1) o.lerp(P.gravel, Math.min(0.8, (g - 0.1) * 1.5));
      o.lerp(P.slab, cragSlab(x / WS, z / WS, n) * 0.9);   // two-tone ground: pale slab islands in green turf
      o.lerp(P.granite, smoothstep(0.16, 0.34, s));
      o.lerp(P.dark, smoothstep(0.45, 0.7, s) * 0.5);
      if (wl !== null) o.lerp(P.sand, 1 - smoothstep(wl + 0.4, wl + 2.4, h));
    },
    props: [
      { kind: 'rock', shape: 'round', count: 1800, maxSlope: 0.9, avoidRoad: 7, scale: [0.5, 3.6], color: 0x8a867c, moss: 0x6a7a3a, collide: true },
      { kind: 'rock', shape: 'sharp', count: 1500, maxSlope: 0.9, avoidRoad: 7, scale: [0.4, 2.8], color: 0x7e7a72, collide: true },
      { kind: 'rock', shape: 'slab', count: 1100, maxSlope: 0.7, avoidRoad: 7, scale: [0.5, 3.0], color: 0x928c80, moss: 0x6a7a3a, collide: true },
      { kind: 'rock', shape: 'spire', count: 380, maxSlope: 0.5, avoidRoad: 10, scale: [0.7, 2.4], color: 0x76726a, collide: true },
      { kind: 'shrub', count: 520, maxSlope: 0.45, avoidRoad: 4, scale: [0.5, 1.1], color: 0x5a6a2e },
      { kind: 'pine', count: 260, maxSlope: 0.3, avoidRoad: 9, scale: [0.7, 1.3], cluster: 0.1, color: 0x34502e, collide: true },
    ],
  },
);

// what the bog patches are made of on each biome
const MUD_TYPES = {
  pine: { name: 'mud', color: 0x2e2216 }, dunes: { name: 'soft sand', color: 0xc89a5a }, frost: { name: 'deep snow', color: 0xc4ceda },
  canyon: { name: 'clay mud', color: 0x5a2a18 }, moon: { name: 'soft sand', color: 0x8a6a48 }, autumn: { name: 'mud', color: 0x2e1e10 },
  ash: { name: 'ash bog', color: 0x141010 }, crags: { name: 'loose scree', color: 0x5a564c },
};
for (const m of MAPS) m.mud = MUD_TYPES[m.id] || MUD_TYPES.pine;

// ---------- Random World: new terrain recipe, biome and sun every time ----------
const RANDOM_MAP_STYLES = ['pine', 'dunes', 'frost', 'canyon', 'autumn', 'ash', 'moon'];

function makeRandomMap(seed) {
  const r = mulberry32(seed);
  const style = RANDOM_MAP_STYLES[Math.floor(r() * RANDOM_MAP_STYLES.length)];
  const base = MAPS.find(m => m.id === style);
  const amp = 24 + r() * 32, freq = 0.0011 + r() * 0.0013, ridge = r() * 0.4, warp = r() * 90;
  const bumps = 0.3 + r() * 0.6, ox = r() * 1000, oz = r() * 1000;
  const terrace = 0; r();
  const lake = base.water ? true : r() < 0.3;
  const la = r() * Math.PI * 2, ld = r() * 320, lx = Math.cos(la) * ld, lz = Math.sin(la) * ld;
  const lr = 70 + r() * 90, lDepth = amp * 0.6 + 14;
  const hills = [];
  for (let i = 0, nh = Math.floor(r() * 4); i < nh; i++) hills.push([(r() * 2 - 1) * 420, (r() * 2 - 1) * 420, 25 + r() * 45, 60 + r() * 120]);
  const az = r() * Math.PI * 2, el = base.env.night ? 0.55 : 0.2 + r() * 0.55;
  const propMul = 0.6 + r() * 0.7;
  return {
    ...base,
    id: 'random', random: true, style, bestId: 'random_' + seed, seed,
    name: 'Random World', tag: base.name + ' style · seed ' + seed,
    desc: 'Brand-new terrain generated from a random seed. Click again for another world.',
    thumb: base.thumb,
    env: { ...base.env, sunDir: [Math.cos(az) * (1 - el), el, Math.sin(az) * (1 - el)] },
    water: lake ? { ...(base.water || { color: 0x2a5a6a }), level: -amp * 0.5 - 3 } : null,
    height(x, z, n) {
      const wx = x + n.noise2(x * 0.002 + ox, z * 0.002) * warp, wz = z + n.noise2(x * 0.002, z * 0.002 + oz) * warp;
      let h = n.fbm(wx * freq + ox, wz * freq + oz, 5) * amp;
      h += n.ridged(wx * freq * 2.2 - oz, wz * freq * 2.2 + ox, 3) * amp * 0.5 * ridge;
      for (const [hx, hz, hh, hr] of hills) { const dx = x - hx, dz = z - hz; h += hh * Math.exp(-(dx * dx + dz * dz) / (hr * hr)); }
      if (terrace) { const k = h / terrace, fl = Math.floor(k); h = (fl + smoothstep(0.55, 1, k - fl)) * terrace; }
      if (lake) { const dx = x - lx, dz = z - lz; h -= lDepth * Math.exp(-(dx * dx + dz * dz) / (lr * lr)); }
      return h + n.fbm(x * 0.025, z * 0.025, 2) * bumps;
    },
    props: base.props.map(p => ({ ...p, count: Math.round(p.count * propMul) })),
  };
}

// the menu card; game.js swaps in a generated map when it's selected
MAPS.push({
  id: 'random', random: true, name: 'Random World', tag: 'New terrain every time',
  desc: 'Generates a brand-new world from a random seed. Click it again for another one.',
  seed: 1, thumb: 'conic-gradient(from 30deg,#5c8a34,#e0b06a,#dfe8f2,#c0532c,#c8742a,#2a2422,#5c8a34)',
  env: MAPS[0].env, water: null, palette: MAPS[0].palette, props: [], height: () => 0, color: MAPS[0].color,
});
