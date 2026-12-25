'use strict';
// ---------- Main game: renderer, world loading, input, camera, modes, HUD ----------
(function () {
  const $ = id => document.getElementById(id);
  const showError = msg => { $('loading').classList.add('hidden'); $('error').classList.remove('hidden'); $('errorText').textContent = msg; };
  if (!window.THREE) { showError('Could not load three.js — check your internet connection and reload.'); return; }

  // ---------- persistent settings ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('dirtfrontier_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('dirtfrontier_' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
  };

  // ---------- renderer / scene ----------
  const canvas = $('game');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { showError('WebGL is not available in this browser.'); return; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  Terrain.webgl2 = renderer.capabilities.isWebGL2;   // grass needs vertex texture reads

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2600);
  const sky = new Sky();
  scene.add(sky.mesh);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.mesh.geometry, sky.material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3();
  const real = new RealRenderer(renderer);
  renderer.info.autoReset = false;   // count every pass of the frame

  const particles = new ParticleSystem(scene, 3000), nitroCol = new THREE.Color(0xff8a2a);
  const clouds = new Clouds(scene);

  // Stylised = warm colour grade, softer brighter light, clouds, vignette, matte "toy" paint
  function applyLook() {
    const st = state.look === 'stylised';
    renderer.toneMapping = st ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
    $('vignette').classList.toggle('hidden', !st);
    clouds.setEnabled(st);
    if (terrain) applyEnvironment(MAPS[state.mapIdx]);
    if (vehicle) toyPaint(vehicle);
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  function toyPaint(v) {
    const st = state.look === 'stylised', p = v.M.paint;
    p.clearcoat = st ? 0.35 : 1; p.roughness = st ? 0.5 : 0.36; p.metalness = st ? 0.12 : 0.4;
  }
  const audio = new GameAudio();

  // ---------- game state ----------
  const state = {
    phase: 'loading', // menu | countdown | playing | paused | finished
    mapIdx: store.get('map', 0), vehIdx: store.get('veh', 0), mode: store.get('mode', 'free'),
    quality: store.get('quality', 'high'), paint: store.get('paint', {}), muted: store.get('muted', false),
    camMode: 0, time: 0,
  };
  state.mapIdx = clamp(state.mapIdx | 0, 0, MAPS.length - 1);
  state.vehIdx = clamp(state.vehIdx | 0, 0, VEHICLES.length - 1);
  if (!['free', 'race', 'exp'].includes(state.mode)) state.mode = 'free';
  state.rivalIdx = store.get('rival', 0);   // -1 = race alone
  if (!(state.rivalIdx >= -1 && state.rivalIdx < VEHICLES.length)) state.rivalIdx = -1;
  let rival = null;
  state.randSeed = store.get('randSeed', 0) || newSeed();
  // every hand-made map gets a randomly planned trail, kept until you ask for a new one
  state.trails = store.get('trails', {});
  function trailFor(map) {
    if (map.random) return '';
    if (!state.trails[map.id]) { state.trails[map.id] = newSeed(); store.set('trails', state.trails); }
    map.trailSeed = state.trails[map.id];
    map.bestId = map.id + '_t' + map.trailSeed;
    return map.trailSeed;
  }
  state.credits = store.get('credits', 0);
  state.upg = Object.assign({ engine: 0, tyres: 0, nitro: 0 }, store.get('upg', {}));
  function newSeed() { return 1 + Math.floor(Math.random() * 99999); }
  if (!['high', 'low', 'min'].includes(state.quality)) state.quality = 'high';
  state.look = store.get('look', 'stylised') === 'classic' ? 'classic' : 'stylised';
  audio.muted = state.muted;

  let terrain = null, vehicle = null, tracks = null, weather = null, critters = null, minimapImg = null, expedition = null, crate = null;
  const radio = new Radio(audio);
  let builtKey = '';
  const race = { next: 1, time: 0, lastCp: 0, countdown: 0, lastBeep: 0 };
  const stunt = { score: 0, best: 0 };
  let upsideTimer = 0, helpTimer = 0, drownTimer = 0;
  const checkpointObjs = [];

  // Dynamic resolution: the render scale drops when the GPU is too slow and recovers when it has headroom.
  const dynRes = { max: 1, scale: 1, timer: 0, gpuMs: 0, frameMs: 16, queries: [], ext: null };
  dynRes.ext = renderer.capabilities.isWebGL2 ? renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2') : null;

  function applyQuality() {
    const q = state.quality, hi = q === 'high', min = q === 'min';
    dynRes.max = Math.min(window.devicePixelRatio || 1, hi ? 1 : min ? 0.7 : 0.85);
    dynRes.min = min ? 0.45 : 0.5;
    dynRes.scale = dynRes.max;
    renderer.setPixelRatio(dynRes.scale);
    renderer.shadowMap.enabled = !min;
    sun.castShadow = !min;
    renderer.shadowMap.type = hi ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    onResize();
  }

  const fpsInfo = { frames: 0, t: 0 };
  function renderFrame(dt) {
    const gl = renderer.getContext(), ext = dynRes.ext;
    let q = null;
    if (ext && dynRes.queries.length < 4) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
    renderer.info.reset();
    if (state.look === 'classic' && state.quality !== 'min' && terrain && renderer.capabilities.isWebGL2) {
      const e = MAPS[state.mapIdx].env;
      real.render(scene, camera, { terrain, full: state.quality === 'high', sunDir, sunColor: sun.color, haze: scene.fog.color, density: e.fogDensity, night: !!e.night, groundY: vehicle ? vehicle.rpos.y - 1 : 0 });
    } else { REAL.U.uReflOn.value = 0; renderer.render(scene, camera); }
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); dynRes.queries.push(q); }
    // collect finished GPU timings
    if (ext) {
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      while (dynRes.queries.length && gl.getQueryParameter(dynRes.queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const qq = dynRes.queries.shift();
        if (!disjoint) dynRes.gpuMs += (gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6 - dynRes.gpuMs) * 0.1;
        gl.deleteQuery(qq);
      }
    }
    dynRes.frameMs += (dt * 1000 - dynRes.frameMs) * 0.05;
    // FPS overlay (F key)
    fpsInfo.frames++; fpsInfo.t += dt;
    if (fpsInfo.t >= 0.5) {
      const el = $('fps');
      if (!el.classList.contains('hidden')) {
        const info = renderer.info.render;
        el.textContent = `${Math.round(fpsInfo.frames / fpsInfo.t)} FPS  |  GPU ${dynRes.ext ? dynRes.gpuMs.toFixed(1) + ' ms' : 'n/a'}  |  res ${Math.round(dynRes.scale * 100)}%  |  ${info.calls} draws, ${Math.round(info.triangles / 1000)}k tris`;
      }
      fpsInfo.frames = 0; fpsInfo.t = 0;
    }
    dynRes.timer -= dt;
    if (dynRes.timer > 0 || state.phase === 'paused') return;
    dynRes.timer = 1;
    // GPU timer when available; otherwise fall back to the overall frame time
    const slow = ext ? dynRes.gpuMs > 11 : dynRes.frameMs > 24;
    const fast = ext ? dynRes.gpuMs < 6 : dynRes.frameMs < 15;
    let s = dynRes.scale;
    if (slow) s = Math.max(dynRes.min, s * 0.85);
    else if (fast) s = Math.min(dynRes.max, s * 1.08);
    if (Math.abs(s - dynRes.scale) > 0.01) { dynRes.scale = s; renderer.setPixelRatio(s); onResize(); }
  }

  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);

  function pointScale() {
    const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    return h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }

  // ---------- world construction ----------
  function applyEnvironment(map) {
    const e = map.env;
    sky.set(e);
    scene.fog = new THREE.FogExp2(e.skyHorizon, e.fogDensity);
    hemi.color.set(e.hemiSky); hemi.groundColor.set(e.hemiGround); hemi.intensity = e.hemiIntensity;
    sun.color.set(e.sunColor); sun.intensity = e.sunIntensity;
    sunDir.set(...e.sunDir).normalize();
    renderer.toneMappingExposure = e.exposure;
    if (state.look === 'stylised') {
      // softer, brighter fill light and a warmer sun
      hemi.intensity *= 1.3;
      sun.color.lerp(new THREE.Color(e.night ? 0xb0c4ff : 0xffd6a0), 0.22);
      sun.intensity *= 0.92;
    } else {
      hemi.intensity *= 1.35;   // light bounced around by sky and dust
      renderer.toneMappingExposure *= 1.1;
    }
    clouds.setTint(e.skyHorizon, !!e.night);
    REAL.U.uDirt.value.set(map.palette.road);
    REAL.U.uWaterY.value = map.water && !map.water.lava ? map.water.level : -1e9;
    if (map.water) REAL.U.uWaterCol.value.set(map.water.color);
    nitroCol.set(0xff8a2a).multiplyScalar(state.look === 'classic' ? 7 : 1);   // hot enough to bloom
    if (terrain) { terrain.setLook(state.look === 'stylised'); terrain.tintHorizon(e); }
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0, 0.1, 3000);
    scene.environment = envRT.texture;
    // r158 has no scene.environmentIntensity; scale per material instead
    state.envIntensity = e.envIntensity ?? 1;
    particles.material.uniforms.uLight.value = e.night ? 0.35 : 1;
  }

  function applyEnvIntensity(root) {
    root.traverse(o => {
      if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = state.envIntensity;
    });
  }

  function buildCheckpoints() {
    for (const o of checkpointObjs) { scene.remove(o.group); o.group.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); }
    checkpointObjs.length = 0;
    terrain.checkpoints.forEach((cp, i) => {
      const group = new THREE.Group();
      const ringMat = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a10, emissiveIntensity: 2, roughness: 0.4, transparent: true, opacity: 0.95 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.45, 12, 56), ringMat);
      ring.position.y = 5.5;
      group.add(ring);
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 16, 1, true), beamMat);
      beam.position.y = 80;
      group.add(beam);
      group.position.set(cp.x, cp.y, cp.z);
      group.lookAt(cp.x + cp.dir.x, cp.y, cp.z + cp.dir.z);
      scene.add(group);
      checkpointObjs.push({ group, ring, beam, ringMat, beamMat });
    });
  }

  const arrow = (() => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xff8a1f, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 });
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 16).rotateX(Math.PI / 2).translate(0, 0, 0.45), mat);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.8, 10).rotateX(Math.PI / 2).translate(0, 0, -0.35), mat);
    g.add(head, tail);
    g.visible = false;
    scene.add(g);
    return g;
  })();

  function updateCheckpointVisibility() {
    const racing = state.mode === 'race';
    const K = checkpointObjs.length;
    checkpointObjs.forEach((o, i) => {
      const isNext = i === race.next, isAfter = i === (race.next + 1) % K;
      o.group.visible = racing && (isNext || isAfter) && state.phase !== 'finished';
      const strong = isNext;
      o.ringMat.emissiveIntensity = strong ? 2.2 : 0.4;
      o.ringMat.opacity = strong ? 0.95 : 0.35;
      o.beamMat.opacity = strong ? 0.2 : 0.05;
      o.ringMat.emissive.set(i === 0 ? 0x30ff60 : 0xff7a10);
      o.ringMat.color.set(i === 0 ? 0x60ff90 : 0xffa040);
      o.beamMat.color.set(i === 0 ? 0x60ff90 : 0xffa040);
    });
  }

  function loading(on, text) {
    $('loading').classList.toggle('hidden', !on);
    if (text) $('loadingText').textContent = text;
  }

  // Build terrain (only if map/quality changed) and the vehicle.
  const worldKey = () => state.mapIdx + '|' + state.quality + '|' + (MAPS[state.mapIdx].random ? state.randSeed : trailFor(MAPS[state.mapIdx]));
  function ensureWorld(cb) {
    if (worldKey() === builtKey && terrain) { spawnVehicle(); cb && cb(); return; }
    loading(true, 'Generating ' + MAPS[state.mapIdx].name + '…');
    // let the loading screen paint before the heavy work
    requestAnimationFrame(() => setTimeout(() => {
      // read the selection now, not when queued: the player may have clicked another map meanwhile
      const key = worldKey();
      if (key === builtKey && terrain) { loading(false); cb && cb(); return; }
      try {
        if (MAPS[state.mapIdx].random) Object.assign(MAPS[state.mapIdx], makeRandomMap(state.randSeed));
        const map = MAPS[state.mapIdx];
        if (terrain) terrain.dispose();
        if (tracks) tracks.dispose();
        if (weather) { weather.dispose(); weather = null; }
        particles.clear();
        terrain = new Terrain(map, state.quality, scene);
        applyEnvironment(map);
        applyEnvIntensity(scene);
        tracks = new TrackMarks(scene, map.track, map.trackAlpha);
        if (map.weather) weather = new Weather(scene, map.weather);
        if (critters) critters.dispose();
        critters = new Critters(scene, terrain, map);
        audio.setAmbience(ambienceFor(map));
        buildCheckpoints();
        buildExpedition(map);
        minimapImg = terrain.buildMinimap();
        builtKey = key;
        spawnVehicle();
        // warm up: compile shaders before showing
        renderer.compile(scene, camera);
      } catch (e) {
        console.error(e);
        showError('Failed to build the world: ' + e.message);
        return;
      }
      loading(false);
      cb && cb();
    }, 30));
  }

  // what you hear outdoors on each kind of map
  function ambienceFor(map) {
    const st = map.random ? map.style : map.id;
    if (map.env.night) return { birds: 0, crickets: 1, wind: 0.5 };
    if (st === 'ash') return { birds: 0, crickets: 0, wind: 0.9 };
    if (st === 'dunes' || st === 'canyon') return { birds: 0.35, crickets: 0, wind: 1 };
    if (st === 'frost') return { birds: 0.2, crickets: 0, wind: 1 };
    return { birds: 1, crickets: 0, wind: 0.6 };
  }

  function buildExpedition(map) {
    if (expedition) expedition.dispose();
    const dkey = 'disc_' + (map.bestId || map.id);
    const discovered = new Set(store.get(dkey, []));
    expedition = new Expedition(scene, terrain, map, {
      popup, chime: () => audio.chime(), addCredits, discovered,
      saveDiscovered: () => store.set(dkey, [...discovered]),
    });
    applyEnvIntensity(expedition.root);
  }

  // ---------- credits & garage upgrades ----------
  const UPGRADES = [
    { id: 'engine', name: 'Engine', desc: '+8% power per level' },
    { id: 'tyres', name: 'Tyres', desc: '+5% grip per level' },
    { id: 'nitro', name: 'Nitro', desc: 'stronger, longer boost' },
  ];
  const UPG_COST = [500, 1200, 2400];
  function addCredits(n) {
    if (!n) return;
    state.credits += n; store.set('credits', state.credits);
  }
  function upgradedDef(def) {
    const u = state.upg;
    return {
      ...def,
      engine: { ...def.engine, power: def.engine.power * (1 + 0.08 * u.engine), force: def.engine.force * (1 + 0.08 * u.engine),
        top: def.engine.top * (1 + 0.03 * u.engine), nitro: def.engine.nitro + 0.08 * u.nitro },
      grip: def.grip * (1 + 0.05 * u.tyres),
      nitroDrain: 0.22 * (1 - 0.12 * u.nitro),
    };
  }
  function refreshGarage() {
    $('credits').textContent = state.credits.toLocaleString() + ' cr';
    $('upgrades').innerHTML = '';
    for (const U of UPGRADES) {
      const lvl = state.upg[U.id], cost = UPG_COST[lvl];
      const row = document.createElement('div');
      row.className = 'upg';
      row.innerHTML = `<div><b>${U.name}</b><small>${U.desc}</small></div><div class="pips">${[0, 1, 2].map(i => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>`;
      const b = document.createElement('button');
      if (cost === undefined) { b.textContent = 'MAX'; b.disabled = true; }
      else { b.textContent = cost + ' cr'; b.disabled = state.credits < cost; }
      b.onclick = () => {
        if (cost === undefined || state.credits < cost) return;
        state.credits -= cost; store.set('credits', state.credits);
        state.upg[U.id]++; store.set('upg', state.upg);
        audio.init(); audio.chime();
        refreshGarage();
        if (terrain) spawnVehicle();
      };
      row.appendChild(b);
      $('upgrades').appendChild(row);
    }
  }

  function makeCrate() {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0xa8763e, roughness: 0.85 });
    const band = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.7 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.9), m);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.72, 0.12), band);
    box.castShadow = true;
    g.add(box, b1);
    return g;
  }

  function spawnVehicle() {
    const map = MAPS[state.mapIdx], def = upgradedDef(VEHICLES[state.vehIdx]);
    if (vehicle) vehicle.dispose(scene);
    const paint = state.paint[def.id] ?? def.colors[0];
    vehicle = new Vehicle(def, terrain, map, { paint, night: map.env.night });
    crate = makeCrate();
    crate.position.set(0, def.hull.y1 + 0.38, def.hull.z0 * 0.45);
    crate.visible = false;
    vehicle.group.add(crate);
    applyEnvIntensity(vehicle.group);
    toyPaint(vehicle);
    scene.add(vehicle.group);
    placeAtCheckpoint(0);
    if (tracks) { tracks.last.clear(); }
    camState.init = false;
  }

  function placeAtCheckpoint(i) {
    const cp = terrain.checkpoints[i];
    const heading = Math.atan2(cp.dir.x, cp.dir.z);
    // start a little behind the gate so you drive through it
    const back = i === 0 ? 0 : 6;
    vehicle.resetAt(cp.x - cp.dir.x * back, cp.z - cp.dir.z * back, heading);
    if (tracks) for (const w of vehicle.wheels) tracks.break(w.i);
  }

  // ---------- menu ----------
  const STAT_NAMES = { speed: 'Top speed', accel: 'Accel', grip: 'Grip', weight: 'Weight' };
  function refreshMenu() {
    const def = VEHICLES[state.vehIdx];
    $('vehName').textContent = def.name;
    $('vehClass').textContent = def.cls;
    $('vehDesc').textContent = def.desc;
    $('vehStats').innerHTML = Object.keys(STAT_NAMES).map(k =>
      `<div class="stat"><span>${STAT_NAMES[k]}</span><div class="bar"><i style="width:${Math.round(def.stats[k] * 100)}%"></i></div></div>`).join('');
    const cur = state.paint[def.id] ?? def.colors[0];
    $('paints').innerHTML = '';
    def.colors.forEach(c => {
      const b = document.createElement('button');
      const hex = '#' + c.toString(16).padStart(6, '0');
      b.style.background = hex; b.title = hex;
      if (c === cur) b.classList.add('on');
      b.onclick = () => {
        state.paint[def.id] = c; store.set('paint', state.paint);
        if (vehicle) vehicle.setPaint(c);
        refreshMenu();
      };
      $('paints').appendChild(b);
    });
    $('mapList').innerHTML = '';
    MAPS.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'map-card' + (i === state.mapIdx ? ' on' : '');
      const dice = m.random ? '<span class="dice">&#127922; NEW</span>' : '';
      const sub = !m.random && i === state.mapIdx && state.trails[m.id] ? `Trail #${state.trails[m.id]} · click for a new trail` : m.tag;
      b.innerHTML = `<div class="thumb" style="background:${m.thumb}"></div><div><b>${m.name}${dice}</b><small>${sub}</small></div>`;
      b.title = m.desc;
      b.onclick = () => {
        if (state.mapIdx === i) {
          // click the selected map again: a new world (Random) or a freshly planned trail
          if (m.random) state.randSeed = newSeed();
          else { state.trails[m.id] = newSeed(); store.set('trails', state.trails); }
        }
        if (m.random) store.set('randSeed', state.randSeed);
        state.mapIdx = i; store.set('map', i);
        ensureWorld(() => refreshMenu());
        refreshMenu();
      };
      $('mapList').appendChild(b);
    });
    document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === state.mode));
    $('rivalSeg').style.display = state.mode === 'race' ? '' : 'none';
    $('rivalBtn').textContent = state.rivalIdx < 0 ? 'Rival: none · race the clock' : 'Rival: ' + VEHICLES[state.rivalIdx].name + ' · click to change';
    document.querySelectorAll('#qualSeg button').forEach(b => b.classList.toggle('on', b.dataset.q === state.quality));
    document.querySelectorAll('#lookSeg button').forEach(b => b.classList.toggle('on', b.dataset.look === state.look));
    refreshGarage();
  }

  function changeVehicle(d) {
    state.vehIdx = (state.vehIdx + d + VEHICLES.length) % VEHICLES.length;
    store.set('veh', state.vehIdx);
    refreshMenu();
    if (terrain) spawnVehicle();
  }
  $('vehPrev').onclick = () => changeVehicle(-1);
  $('vehNext').onclick = () => changeVehicle(1);
  document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => { state.mode = b.dataset.mode; store.set('mode', state.mode); refreshMenu(); });
  document.querySelectorAll('#qualSeg button').forEach(b => b.onclick = () => {
    if (state.quality === b.dataset.q) return;
    state.quality = b.dataset.q; store.set('quality', state.quality); applyQuality(); refreshMenu(); ensureWorld();
  });
  document.querySelectorAll('#lookSeg button').forEach(b => b.onclick = () => {
    if (state.look === b.dataset.look) return;
    state.look = b.dataset.look; store.set('look', state.look); applyLook(); refreshMenu();
  });
  $('rivalBtn').onclick = () => { state.rivalIdx = (state.rivalIdx + 2) % (VEHICLES.length + 1) - 1; store.set('rival', state.rivalIdx); refreshMenu(); };
  $('btnDrive').onclick = () => startRun();

  function removeRival() {
    if (rival) rival.v.dispose(scene);
    rival = null;
  }
  // the rival lines up beside the player at the start gate
  function spawnRival() {
    removeRival();
    if (state.mode !== 'race' || state.rivalIdx < 0) return;
    const def = VEHICLES[state.rivalIdx], map = MAPS[state.mapIdx];
    const paint = def.colors[def.id === vehicle.def.id ? 1 : 0] ?? def.colors[0];
    const v = new Vehicle(def, terrain, map, { paint, night: map.env.night });
    applyEnvIntensity(v.group); toyPaint(v); scene.add(v.group);
    rival = new Rival(v, terrain);
    const cp = terrain.checkpoints[0];
    v.resetAt(cp.x + cp.dir.z * 5, cp.z - cp.dir.x * 5, Math.atan2(cp.dir.x, cp.dir.z));
  }

  function showMenu() {
    state.phase = 'menu';
    $('menu').classList.remove('hidden');
    $('menuRadioSlot').appendChild($('radio'));
    $('hud').classList.add('hidden');
    if (expedition) expedition.setActive(false);
    $('pause').classList.add('hidden');
    $('finish').classList.add('hidden');
    arrow.visible = false;
    removeRival();
    refreshMenu();
    updateCheckpointVisibility();
    if (vehicle) placeAtCheckpoint(0);
    menuCam.angle = vehicle ? vehicle.heading() + 2.4 : 0;
  }

  // ---------- run lifecycle ----------
  function startRun() {
    audio.init();
    audio.setMuted(state.muted);
    $('menu').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('finish').classList.add('hidden');
    $('hud').classList.remove('hidden');
    placeAtCheckpoint(0);
    particles.clear();
    tracks.clear();
    stunt.score = 0;
    vehicle.pressure = 1; mudState.warned = false; mudState.stuck = 0;
    drownTimer = 0;
    race.next = 1; race.time = 0; race.lastCp = 0;
    spawnRival();
    camState.init = false;
    upsideTimer = 0;
    helpTimer = 12;
    $('help').classList.remove('fade', 'hidden');
    expedition.setActive(state.mode === 'exp');
    if (state.mode === 'race') {
      state.phase = 'countdown';
      race.countdown = 3.0; race.lastBeep = 4;
    } else if (state.mode === 'exp') {
      state.phase = 'playing';
      popup('EXPEDITION', 'Stop in a teal ring for delivery jobs · find purple viewpoints');
    } else {
      state.phase = 'playing';
      popup('FREE ROAM', 'Explore · jump · flip for points');
    }
    updateCheckpointVisibility();
    canvas.focus();
  }

  function finishRace() {
    state.phase = 'finished';
    const key = bestKey();
    const best = store.get(key, null);
    const isBest = best === null || race.time < best;
    if (isBest) store.set(key, race.time);
    const won = rival ? !rival.done : null;
    const earned = 250 + (isBest ? 100 : 0) + (won ? 150 : 0);
    addCredits(earned);
    $('finishTitle').textContent = won === null ? 'FINISH!' : won ? 'YOU WIN!' : '2ND PLACE';
    $('finishCredits').textContent = '+' + earned + ' credits for the garage' + (won ? ' (incl. +150 for the win)' : '');
    $('finishTime').textContent = fmtTime(race.time);
    $('finishBest').textContent = isBest ? (best === null ? 'First time set!' : 'NEW BEST! (was ' + fmtTime(best) + ')') : 'Best: ' + fmtTime(best);
    $('finish').classList.remove('hidden');
    audio.chime();
    updateCheckpointVisibility();
    arrow.visible = false;
  }

  function setPaused(p) {
    if (p && state.phase !== 'playing' && state.phase !== 'countdown') return;
    if (p) { state.prevPhase = state.phase; state.phase = 'paused'; $('pause').classList.remove('hidden'); $('pauseRadioSlot').appendChild($('radio')); }
    else if (state.phase === 'paused') { state.phase = state.prevPhase || 'playing'; $('pause').classList.add('hidden'); }
  }

  document.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const a = b.dataset.act;
    if (a === 'resume') setPaused(false);
    else if (a === 'restart') startRun();
    else if (a === 'menu') showMenu();
  });
  $('optSound').checked = !state.muted;
  $('optSound').onchange = e => { state.muted = !e.target.checked; store.set('muted', state.muted); audio.setMuted(state.muted); };

  const fmtTime = t => {
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
  };

  // ---------- HUD helpers ----------
  function popup(text, sub, bad) {
    const d = document.createElement('div');
    d.className = 'popup' + (bad ? ' bad' : '');
    d.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    $('popups').appendChild(d);
    while ($('popups').children.length > 3) $('popups').firstChild.remove();
    setTimeout(() => d.remove(), 2300);
  }
  function bigText(t, go) {
    const el = $('bigText');
    el.textContent = t;
    el.className = (go ? 'go ' : '') + 'anim';
    void el.offsetWidth;
  }
  let hintText = '';
  function hint(t) {
    if (t === hintText) return;
    hintText = t;
    $('hint').textContent = t;
    $('hint').classList.toggle('show', !!t);
  }

  const gctx = $('gauge').getContext('2d');
  let lastGauge = '';
  function drawGauge() {
    const v = vehicle, kmh = Math.round(Math.abs(v.speedFwd) * 3.6);
    const key = kmh + '|' + v.rpm.toFixed(2) + '|' + v.gearLabel;
    if (key === lastGauge) return;
    lastGauge = key;
    const c = gctx, W = 230, cx = 115, cy = 118, R = 92;
    c.clearRect(0, 0, W, W);
    c.beginPath(); c.arc(cx, cy, R + 16, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,247,232,0.88)'; c.fill();
    c.lineWidth = 2; c.strokeStyle = 'rgba(255,255,255,0.7)'; c.stroke();
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, span = a1 - a0;
    c.lineCap = 'round';
    c.lineWidth = 10; c.strokeStyle = 'rgba(120,80,40,0.14)';
    c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.strokeStyle = 'rgba(255,70,50,0.45)';
    c.beginPath(); c.arc(cx, cy, R, a0 + span * 0.85, a1); c.stroke();
    const rpm = clamp(v.rpm, 0, 1);
    const grad = c.createLinearGradient(cx - R, cy, cx + R, cy);
    grad.addColorStop(0, '#ff8a1f'); grad.addColorStop(1, rpm > 0.85 ? '#ff3b2a' : '#ffc24a');
    c.strokeStyle = grad;
    c.beginPath(); c.arc(cx, cy, R, a0, a0 + span * Math.max(0.01, rpm)); c.stroke();
    c.lineCap = 'butt';
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (span * i) / 8;
      c.strokeStyle = i >= 7 ? 'rgba(220,80,50,0.9)' : 'rgba(90,60,30,0.5)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (R - 16), cy + Math.sin(a) * (R - 16));
      c.lineTo(cx + Math.cos(a) * (R - 24), cy + Math.sin(a) * (R - 24));
      c.stroke();
    }
    c.textAlign = 'center'; c.fillStyle = '#3d2b1c';
    c.font = '600 52px Fredoka, "Russo One", sans-serif';
    c.fillText(String(kmh), cx, cy + 14);
    c.font = '800 13px Nunito, Rajdhani, sans-serif'; c.fillStyle = 'rgba(90,60,30,0.6)';
    c.fillText('KM/H', cx, cy + 36);
    c.fillStyle = '#ff8a1f';
    c.beginPath(); c.roundRect ? c.roundRect(cx - 17, cy + 46, 34, 28, 6) : c.rect(cx - 17, cy + 46, 34, 28); c.fill();
    c.fillStyle = '#fff'; c.font = '600 20px Fredoka, "Russo One", sans-serif';
    c.fillText(v.gearLabel, cx, cy + 68);
  }

  const mctx = $('minimap').getContext('2d');
  function drawMinimap() {
    if (!minimapImg) return;
    const c = mctx, S = 180, half = S / 2;
    const view = 170; // metres radius shown
    const scale = half / view; // px per metre
    const imgScale = minimapImg.width / WORLD_SIZE; // image px per metre
    const v = vehicle;
    const f = _mmFwd.set(0, 0, 1).applyQuaternion(v.quat);
    const rot = -Math.PI / 2 - Math.atan2(f.z, f.x);
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(half, half, half - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#111'; c.fillRect(0, 0, S, S);
    c.translate(half, half);
    c.rotate(rot);
    c.scale(scale / imgScale, scale / imgScale);
    c.translate(-(v.pos.x + WORLD_SIZE / 2) * imgScale, -(v.pos.z + WORLD_SIZE / 2) * imgScale);
    c.drawImage(minimapImg, 0, 0);
    c.restore();
    // checkpoints
    if (state.mode === 'race' && (state.phase === 'playing' || state.phase === 'countdown' || state.phase === 'paused')) {
      const K = terrain.checkpoints.length;
      for (const [idx, col] of [[(race.next + 1) % K, 'rgba(255,170,60,0.5)'], [race.next, race.next === 0 ? '#5f9' : '#ffb040']]) {
        const cp = terrain.checkpoints[idx];
        let dx = cp.x - v.pos.x, dz = cp.z - v.pos.z;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        let px = (dx * cs - dz * sn) * scale, py = (dx * sn + dz * cs) * scale;
        const d = Math.hypot(px, py), maxd = half - 10;
        if (d > maxd) { px *= maxd / d; py *= maxd / d; }
        c.beginPath(); c.arc(half + px, half + py, idx === race.next ? 6 : 4, 0, Math.PI * 2);
        c.fillStyle = col; c.fill();
        c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.stroke();
      }
      if (rival) {   // rival: red dot, pinned to the edge when out of view
        const dx = rival.v.pos.x - v.pos.x, dz = rival.v.pos.z - v.pos.z, cs = Math.cos(rot), sn = Math.sin(rot);
        let px = (dx * cs - dz * sn) * scale, py = (dx * sn + dz * cs) * scale;
        const d = Math.hypot(px, py), maxd = half - 8;
        if (d > maxd) { px *= maxd / d; py *= maxd / d; }
        c.beginPath(); c.arc(half + px, half + py, 5, 0, Math.PI * 2);
        c.fillStyle = '#ff3b30'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      }
    }
    // expedition markers
    if (state.mode === 'exp' && expedition && state.phase !== 'menu') {
      const cs = Math.cos(rot), sn = Math.sin(rot), maxd = half - 10;
      const mark = (x, z, draw, clampEdge) => {
        const dx = x - v.pos.x, dz = z - v.pos.z;
        let px = (dx * cs - dz * sn) * scale, py = (dx * sn + dz * cs) * scale;
        const d = Math.hypot(px, py);
        if (d > maxd) { if (!clampEdge) return; px *= maxd / d; py *= maxd / d; }
        draw(half + px, half + py);
      };
      expedition.views.forEach(w => mark(w.x, w.z, (x, y) => {
        c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x + 5, y + 4); c.lineTo(x - 5, y + 4); c.closePath();
        c.fillStyle = w.found ? 'rgba(90,220,110,0.8)' : '#c060ff'; c.fill();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.stroke();
      }, !w.found));
      const j = expedition.job;
      expedition.outposts.forEach((o, i) => mark(o.x, o.z, (x, y) => {
        const tgt = j && j.to === i;
        c.fillStyle = tgt ? '#ffd34a' : '#2ad0c0';
        c.fillRect(x - (tgt ? 6 : 4.5), y - (tgt ? 6 : 4.5), tgt ? 12 : 9, tgt ? 12 : 9);
        c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.strokeRect(x - (tgt ? 6 : 4.5), y - (tgt ? 6 : 4.5), tgt ? 12 : 9, tgt ? 12 : 9);
      }, !j || j.to === i));
    }
    // player arrow
    c.save(); c.translate(half, half);
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6.5, 7); c.lineTo(0, 3.5); c.lineTo(-6.5, 7); c.closePath();
    c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#ff8a1f'; c.stroke();
    c.restore();
    c.beginPath(); c.arc(half, half, half - 2, 0, Math.PI * 2);
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.25)'; c.stroke();
  }
  const _mmFwd = new THREE.Vector3();

  const bestKey = () => 'best_' + (MAPS[state.mapIdx].bestId || MAPS[state.mapIdx].id) + '_' + VEHICLES[state.vehIdx].id;

  // ---------- radio UI ----------
  radio.volume = store.get('radioVol', 0.6);
  let npTimer = null;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function refreshRadio() {
    const st = radio.station, tr = radio.track, mine = st.id === 'mine';
    $('rStation').textContent = st.name;
    $('rGenre').textContent = st.genre;
    $('rTitle').textContent = st.id === 'off' ? 'Press B or the arrows to tune in' : tr ? tr.title : (mine ? 'No songs added yet' : '—');
    $('rArtist').textContent = tr ? tr.artist : '';
    $('rAddBox').classList.toggle('hidden', !mine);
    $('rSaveNote').textContent = radio.dbBroken ? 'This browser won\'t let the game save songs, so add them again next time.'
      : 'Songs you add are saved in this browser for next time.';
    $('rShuffle').classList.toggle('on', !!radio.shuffle);
    $('rVol').value = radio.volume;
    const list = $('rTracks');
    list.innerHTML = '';
    st.tracks.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = i === radio.trackIdx ? 'on' : '';
      b.innerHTML = `<b>${esc(t.title)}</b><small>${esc(t.artist)}</small>`;
      b.onclick = () => { audio.init(); radio.playTrack(i); };
      if (mine) {
        const x = document.createElement('span');
        x.className = 'rm'; x.textContent = '✕'; x.title = 'Remove this song';
        x.onclick = ev => { ev.stopPropagation(); radio.removeTrack(i); };
        b.appendChild(x);
      }
      list.appendChild(b);
    });
    // in-game "now playing" toast
    if (state.phase !== 'menu' && st.id !== 'off' && tr) {
      $('nowPlaying').innerHTML = `&#9835; <b>${esc(tr.title)}</b> · ${esc(st.name)}`;
      $('nowPlaying').classList.add('show');
      clearTimeout(npTimer);
      npTimer = setTimeout(() => $('nowPlaying').classList.remove('show'), 4000);
    }
    store.set('radioSt', st.id);
  }
  radio.onChange = refreshRadio;
  radio.shuffle = store.get('radioShuffle', false);
  const tune = f => () => { audio.init(); f(); };
  $('rPrevSt').onclick = tune(() => radio.nextStation(-1));
  $('rNextSt').onclick = tune(() => radio.nextStation(1));
  $('rPrev').onclick = tune(() => radio.nextTrack(-1));
  $('rNext').onclick = tune(() => radio.nextTrack(1));
  $('rShuffle').onclick = () => { radio.shuffle = !radio.shuffle; store.set('radioShuffle', radio.shuffle); refreshRadio(); };
  $('rList').onclick = () => $('rTracks').classList.toggle('hidden');
  $('rVol').oninput = e => { radio.setVolume(parseFloat(e.target.value)); store.set('radioVol', radio.volume); };
  const addSongs = e => {
    audio.init();
    const before = radio.myTracks.length;
    const done = radio.addFiles(e.target.files);
    e.target.value = '';
    // the first new song is already in the list; start it right away, then refresh once all are saved
    if (radio.myTracks.length > before) radio.playTrack(before);
    $('rTracks').classList.remove('hidden');
    done.then(refreshRadio);
  };
  $('rFiles').onchange = addSongs;
  $('rFolder').onchange = addSongs;
  const savedLoaded = radio.loadSaved();
  // resume the last station on the first click / key press (browsers need a gesture before audio)
  const savedSt = store.get('radioSt', 'off');
  const firstGesture = () => {
    window.removeEventListener('pointerdown', firstGesture); window.removeEventListener('keydown', firstGesture);
    audio.init(); audio.setMuted(state.muted);
    if (typeof savedSt === 'string' && savedSt !== 'off') savedLoaded.then(() => { if (radio.stationIdx === 0) radio.setStationById(savedSt); });
  };
  window.addEventListener('pointerdown', firstGesture); window.addEventListener('keydown', firstGesture);
  refreshRadio();

  function updateModeBox() {
    if (state.mode === 'race') {
      $('modeTitle').textContent = 'Checkpoint Rush · ' + MAPS[state.mapIdx].name;
      $('modeMain').textContent = fmtTime(race.time);
      const K = terrain.checkpoints.length;
      const passed = race.next === 0 ? K - 1 : race.next - 1;
      const best = store.get(bestKey(), null);
      $('modeSub').textContent = 'Checkpoint ' + passed + ' / ' + K + (best !== null ? '\nBest ' + fmtTime(best) : '');
    } else if (state.mode === 'exp') {
      $('modeTitle').textContent = 'Expedition · ' + MAPS[state.mapIdx].name;
      $('modeMain').textContent = state.credits.toLocaleString() + ' cr';
      const j = expedition.job, views = 'Viewpoints ' + expedition.foundCount + ' / ' + expedition.views.length;
      if (j) {
        const o = expedition.outposts[j.to], d = Math.hypot(o.x - vehicle.pos.x, o.z - vehicle.pos.z);
        const left = j.limit - j.time;
        $('modeSub').textContent = j.cargo.name + ' → ' + o.name + '\n' + Math.round(d) + ' m · cargo ' + Math.round(j.condition) + '% · ' +
          (left > 0 ? 'bonus ' + fmtTime(left).replace(/\.\d+$/, '') : 'late') + '\n' + views;
      } else $('modeSub').textContent = 'Find an outpost (teal) for a job\n' + views;
    } else {
      $('modeTitle').textContent = 'Free Roam · ' + MAPS[state.mapIdx].name;
      $('modeMain').textContent = stunt.score.toLocaleString() + ' pts';
      $('modeSub').textContent = 'Best stunt ' + stunt.best.toLocaleString();
    }
  }

  // ---------- input ----------
  const keys = {};
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, pitch: 0, yaw: 0, roll: 0, locked: true };
  window.addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) { keys[e.code] = true; return; }
    keys[e.code] = true;
    onKeyPress(e.code);
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

  function onKeyPress(code) {
    // radio works everywhere
    if (code === 'KeyN') { audio.init(); if (radio.stationIdx === 0) radio.setStation(1); else radio.nextTrack(1); return; }
    if (code === 'KeyB') { audio.init(); radio.nextStation(1); return; }
    if (state.phase === 'menu') {
      if (code === 'Enter') startRun();
      else if (code === 'ArrowLeft') changeVehicle(-1);
      else if (code === 'ArrowRight') changeVehicle(1);
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (state.phase === 'paused') setPaused(false); else setPaused(true);
      return;
    }
    if (state.phase === 'finished' && code === 'Enter') { startRun(); return; }
    if (state.phase !== 'playing') return;
    if (code === 'KeyR') {
      vehicle.flipUpright(); for (const w of vehicle.wheels) tracks.break(w.i);
      if (state.mode === 'exp') expedition.damage(12);
    }
    else if (code === 'KeyX' && state.mode === 'exp') expedition.abandon();
    else if (code === 'KeyT') respawnCheckpoint();
    else if (code === 'KeyC') { state.camMode = (state.camMode + 1) % 6; camState.init = false; popup(['Chase cam', 'Far cam', 'Hood cam', 'Cinematic cam', 'Driver seat cam', 'Drone cam'][state.camMode], state.camMode === 5 ? 'WASD fly · E/Q up/down · Shift fast · drag to look · C to land' : undefined); }
    else if (code === 'KeyF') { $('fps').classList.toggle('hidden'); }
    else if (code === 'KeyH') { const h = $('help'); h.classList.toggle('hidden'); h.classList.remove('fade'); helpTimer = 0; }
    else if (code === 'KeyM') { state.muted = !state.muted; store.set('muted', state.muted); audio.setMuted(state.muted); $('optSound').checked = !state.muted; popup(state.muted ? 'Sound off' : 'Sound on'); }
  }

  function respawnCheckpoint() {
    if (state.mode === 'race') placeAtCheckpoint(race.lastCp);
    else {
      // nearest point on the trail
      let best = 0, bd = 1e18;
      terrain.checkpoints.forEach((cp, i) => { const d = (cp.x - vehicle.pos.x) ** 2 + (cp.z - vehicle.pos.z) ** 2; if (d < bd) { bd = d; best = i; } });
      placeAtCheckpoint(best);
    }
    camState.init = false;
  }

  function readInput() {
    let up = (keys.KeyW || keys.ArrowUp) ? 1 : 0, down = (keys.KeyS || keys.ArrowDown) ? 1 : 0;
    let steer = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
    let hb = !!keys.Space, nitro = !!(keys.ShiftLeft || keys.ShiftRight);
    let roll = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0);
    let padUp = false, padDown = false;
    input.padPitch = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) steer = ax;
      const rt = p.buttons[7] ? p.buttons[7].value : 0, lt = p.buttons[6] ? p.buttons[6].value : 0;
      up = Math.max(up, rt); down = Math.max(down, lt);
      if (p.buttons[0] && p.buttons[0].pressed) hb = true;
      if (p.buttons[2] && p.buttons[2].pressed) nitro = true;
      if (p.buttons[4] && p.buttons[4].pressed) roll = -1;
      if (p.buttons[5] && p.buttons[5].pressed) roll = 1;
      if (p.buttons[12] && p.buttons[12].pressed) padUp = true;
      if (p.buttons[13] && p.buttons[13].pressed) padDown = true;
      const ay = p.axes[1] || 0;
      input.padPitch = Math.abs(ay) > 0.2 ? ay : 0;
      break;
    }
    input.throttle = up; input.brake = down; input.steer = steer;
    input.handbrake = hb; input.nitro = nitro; input.roll = roll;
    input.deflate = !!keys.KeyZ || padDown; input.inflate = !!keys.KeyV || padUp;
    input.pitch = input.padPitch ? input.padPitch : up - down;
    input.yaw = steer;
    input.locked = state.phase !== 'playing';
    if (state.camMode === 5) {   // keys fly the drone; the car sits on its handbrake
      input.throttle = input.brake = input.steer = input.roll = input.pitch = input.yaw = 0;
      input.nitro = input.deflate = input.inflate = false; input.handbrake = true;
    }
    return input;
  }

  // mouse drag orbit
  const drag = { active: false, x: 0, y: 0, yaw: 0, pitch: 0, idle: 99 };
  canvas.addEventListener('pointerdown', e => { drag.active = true; drag.x = e.clientX; drag.y = e.clientY; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag.active) return;
    drag.yaw -= (e.clientX - drag.x) * 0.006; drag.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.004, -0.5, 0.9);
    drag.x = e.clientX; drag.y = e.clientY; drag.idle = 0;
  });
  const endDrag = () => { drag.active = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---------- camera ----------
  const camState = { init: false, yaw: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62 };
  const drone = { yaw: 0, vel: new THREE.Vector3() };
  const menuCam = { angle: 0 };
  const _cTmp = new THREE.Vector3(), _cFwd = new THREE.Vector3(), _cQ = new THREE.Quaternion(), _cLook = new THREE.Vector3();
  const _cEul = new THREE.Euler(), _cQ2 = new THREE.Quaternion();
  const _qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

  function clampCamAboveGround(p, minH) {
    const gh = terrain.getHeight(p.x, p.z);
    if (p.y < gh + minH) p.y = gh + minH;
  }

  function updateCamera(dt) {
    const v = vehicle, def = v.def, cam = def.cam;
    if (!drag.active && state.camMode !== 5) {   // the drone keeps where you pointed it
      drag.idle += dt;
      if (drag.idle > 1.5) { drag.yaw *= Math.exp(-3 * dt); drag.pitch *= Math.exp(-3 * dt); }
    }
    if (v.driver) v.driver.head.visible = state.phase === 'menu' || state.camMode !== 4;
    if (state.phase === 'menu') {
      if (menuCam.fixed != null) menuCam.angle = menuCam.fixed; else menuCam.angle += dt * 0.12;   // fixed: debug photo angle
      const a = menuCam.angle + drag.yaw, d = cam.dist * 0.95 * (menuCam.zoom || 1);
      _cTmp.set(v.rpos.x + Math.sin(a) * d, v.rpos.y + cam.height * 0.55 + drag.pitch * 4, v.rpos.z + Math.cos(a) * d);
      clampCamAboveGround(_cTmp, 1.0);
      camera.position.copy(_cTmp);
      // keep the car slightly left-of-centre so the right-hand panel doesn't cover it
      _cLook.set(v.rpos.x, v.rpos.y + 0.5, v.rpos.z);
      camera.lookAt(_cLook);
      camera.fov = 50; camera.updateProjectionMatrix();
      return;
    }
    _cFwd.set(0, 0, 1).applyQuaternion(v.rquat);
    const flatLen = Math.hypot(_cFwd.x, _cFwd.z);
    let targetYaw = flatLen > 0.2 ? Math.atan2(_cFwd.x, _cFwd.z) : camState.yaw;
    // when reversing quickly, look the way we're travelling
    if (v.speedFwd < -6) targetYaw += Math.PI;
    if (!camState.init) { camState.yaw = targetYaw; }
    const mode = state.camMode;
    if (mode === 4 && def.driver) { // driver's eyes: look around the cabin by dragging
      const d = def.driver, s = d.s || 1;
      _cTmp.set(d.x, d.y + 0.75 * s, d.z + 0.02 * s).applyQuaternion(v.rquat).add(v.rpos);
      camera.position.copy(_cTmp);
      _cEul.set(-0.2 - drag.pitch * 0.9, drag.yaw * 1.4, 0, 'YXZ');
      _cQ.copy(v.rquat).multiply(_qFlip).multiply(_cQ2.setFromEuler(_cEul));
      if (!camState.init) camera.quaternion.copy(_cQ); else camera.quaternion.slerp(_cQ, 1 - Math.exp(-16 * dt));
      camState.init = true;
      const fov = 74 + Math.min(10, Math.abs(v.speedFwd) * 0.15);
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      return;
    }
    if (mode === 2) { // hood
      _cTmp.set(...cam.hood).applyQuaternion(v.rquat).add(v.rpos);
      camera.position.copy(_cTmp);
      _cQ.copy(v.rquat).multiply(_qFlip);
      if (!camState.init) camera.quaternion.copy(_cQ); else camera.quaternion.slerp(_cQ, 1 - Math.exp(-14 * dt));
      camState.init = true;
      const fov = 72 + Math.min(18, Math.abs(v.speedFwd) * 0.25);
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      return;
    }
    if (mode === 3) { // cinematic slow orbit
      menuCam.angle += dt * 0.25;
      const a = menuCam.angle + drag.yaw, d = cam.dist * 1.2;
      _cTmp.set(v.rpos.x + Math.sin(a) * d, v.rpos.y + cam.height * 0.7, v.rpos.z + Math.cos(a) * d);
      clampCamAboveGround(_cTmp, 1.2);
      camera.position.lerp(_cTmp, camState.init ? 1 - Math.exp(-5 * dt) : 1);
      camState.init = true;
      camera.lookAt(v.rpos.x, v.rpos.y + cam.look * 0.6, v.rpos.z);
      camera.fov = 55; camera.updateProjectionMatrix();
      return;
    }
    camState.yaw = lerpAngle(camState.yaw, targetYaw, camState.init ? 1 - Math.exp(-2.6 * dt) : 1);
    if (mode === 5) { // drone: fly it with WASD, E/Q up and down, Shift fast, drag to look; the car waits
      if (!camState.init) {   // take off from above and behind the car, facing the same way
        drone.yaw = camState.yaw; drag.yaw = 0; drag.pitch = 0.3;
        drone.vel.set(0, 0, 0);
        camState.pos.set(v.rpos.x - Math.sin(drone.yaw) * 10, v.rpos.y + 8, v.rpos.z - Math.cos(drone.yaw) * 10);
      }
      const yaw = drone.yaw + drag.yaw * 1.5, pitch = -drag.pitch * 1.2;
      const fwd = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      const side = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
      const lift = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0), top = keys.ShiftLeft || keys.ShiftRight ? 40 : 14;
      _cTmp.set(Math.sin(yaw) * fwd + Math.cos(yaw) * side, lift, Math.cos(yaw) * fwd - Math.sin(yaw) * side).multiplyScalar(top);
      drone.vel.lerp(_cTmp, 1 - Math.exp(-3 * dt));   // eases in and out like a real drone
      camState.pos.addScaledVector(drone.vel, dt);
      camState.pos.x = clamp(camState.pos.x, -WORLD_SIZE / 2, WORLD_SIZE / 2);
      camState.pos.z = clamp(camState.pos.z, -WORLD_SIZE / 2, WORLD_SIZE / 2);
      camState.pos.y = Math.min(camState.pos.y, v.rpos.y + 150);
      clampCamAboveGround(camState.pos, 1.5);
      camera.position.copy(camState.pos);
      _cEul.set(pitch, yaw + Math.PI, 0, 'YXZ');
      camera.quaternion.setFromEuler(_cEul);
      camState.init = true;
      camera.fov = 65; camera.updateProjectionMatrix();
      return;
    }
    const far = mode === 1 ? 1.6 : 1;
    const dist = cam.dist * far, hgt = cam.height * far;
    const yaw = camState.yaw + drag.yaw;
    const pitchUp = drag.pitch;
    _cTmp.set(v.rpos.x - Math.sin(yaw) * dist * Math.cos(pitchUp), v.rpos.y + hgt + Math.sin(pitchUp) * dist, v.rpos.z - Math.cos(yaw) * dist * Math.cos(pitchUp));
    clampCamAboveGround(_cTmp, 1.3);
    if (!camState.init) camState.pos.copy(_cTmp);
    else {
      // stiff horizontally, softer vertically (smooths bumps)
      const kH = 1 - Math.exp(-7 * dt), kV = 1 - Math.exp(-3.5 * dt);
      camState.pos.x += (_cTmp.x - camState.pos.x) * kH;
      camState.pos.z += (_cTmp.z - camState.pos.z) * kH;
      camState.pos.y += (_cTmp.y - camState.pos.y) * kV;
    }
    clampCamAboveGround(camState.pos, 1.0);
    camera.position.copy(camState.pos);
    _cLook.set(v.rpos.x, v.rpos.y + cam.look, v.rpos.z);
    if (!camState.init) camState.look.copy(_cLook); else camState.look.lerp(_cLook, 1 - Math.exp(-9 * dt));
    camera.lookAt(camState.look);
    camState.init = true;
    const fov = 60 + Math.min(10, Math.abs(v.speedFwd) * 0.2) + (v.nitroActive ? 5 : 0);
    camera.fov += (fov - camera.fov) * (1 - Math.exp(-2.5 * dt));
    camera.updateProjectionMatrix();
  }

  // ---------- per-frame gameplay ----------
  const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
  const mudCol = new THREE.Color(), smokeCol = new THREE.Color(0xd8d2c8);
  const dustCol = new THREE.Color(), sprayCol = new THREE.Color(0xdaeef8), exhaustCol = new THREE.Color(0x8a8a8a);

  function emitEffects(dt) {
    const v = vehicle, map = MAPS[state.mapIdx];
    dustCol.set(map.dust);
    const amt = map.dustAmount;
    mudCol.set(map.mud.color).multiplyScalar(1.3);
    _e2.set(0, 0, 1).applyQuaternion(v.quat);
    for (const w of v.wheels) {
      if (!w.contact) { tracks.break(w.i); continue; }
      // mud / slush / sand flung backwards off spinning tyres
      if (w.mud > 0.15) {
        const spinning = Math.abs(w.spinVel * w.r - w.vLong) + Math.abs(w.vLong) * 0.3;
        let m = Math.min(4, spinning * 0.35) * w.mud * dt * 60;
        const dir = -Math.sign(w.spinVel || 1);
        while (m > 0) {
          if (m < 1 && Math.random() > m) break;
          m -= 1;
          particles.emit(w.point.x, w.point.y + 0.25, w.point.z,
            _e2.x * dir * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2, 2 + Math.random() * 3.5, _e2.z * dir * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2,
            mudCol, 0.25 + Math.random() * 0.35, 0.9 + Math.random() * 0.5, 0.95, 0.4, 9);
        }
      }
      const speed = Math.abs(w.vLong);
      const slide = Math.min(1, w.slipLat * 0.12 + w.slip * 1.2);
      // tyre tracks
      tracks.add(w.i, w.point, w.normal, w.side, w.width * 0.9, clamp(0.35 + slide + w.load / (v.mass * 4), 0.2, 1));
      // dust
      const intensity = (slide * 1.4 + Math.max(0, speed - 4) * 0.03) * amt;
      let n = intensity * dt * 60;
      while (n > 0) {
        if (n < 1 && Math.random() > n) break;
        n -= 1;
        const sz = (0.8 + Math.random() * 1.2) * (0.6 + w.r);
        if (w.wet) {
          particles.emit(w.point.x, w.point.y + 0.2, w.point.z, (Math.random() - 0.5) * 3 - v.vel.x * 0.1, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 3 - v.vel.z * 0.1, sprayCol, sz * 0.6, 0.9, 0.7, 1.2, 9);
        } else {
          particles.emit(w.point.x + (Math.random() - 0.5) * 0.4, w.point.y + 0.15, w.point.z + (Math.random() - 0.5) * 0.4,
            -v.vel.x * 0.15 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 1.4, -v.vel.z * 0.15 + (Math.random() - 0.5) * 1.5,
            dustCol, sz, 1.4 + Math.random() * 1.2, 0.42, 2.6, -0.2);
        }
      }
    }
    // water splash when driving through
    if (v.inWater > 0.05 && v.speed > 2) {
      const n = Math.min(8, v.speed * 0.3);
      for (let i = 0; i < n; i++) {
        particles.emit(v.pos.x + (Math.random() - 0.5) * 2, terrain.waterLevel + 0.1, v.pos.z + (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5, sprayCol, 0.9, 0.8, 0.8, 1.5, 9);
      }
    }
    // exhaust / nitro
    const rear = _e1.set(0, v.def.hull.y0 + 0.3, v.def.hull.z0 - 0.1).applyQuaternion(v.quat).add(v.pos);
    if (v.nitroActive) {
      for (let i = 0; i < 3; i++) {
        _e2.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.3, -3 - Math.random() * 2).applyQuaternion(v.quat);
        particles.emit(rear.x, rear.y, rear.z, _e2.x + v.vel.x * 0.6, _e2.y + v.vel.y * 0.6, _e2.z + v.vel.z * 0.6, nitroCol, 0.5, 0.25, 0.9, 1.5, 0);
      }
    } else if (Math.abs(v.throttle) > 0.5 && Math.random() < 0.3) {
      particles.emit(rear.x, rear.y, rear.z, v.vel.x * 0.5, 0.5, v.vel.z * 0.5, exhaustCol, 0.25, 0.8, 0.15, 1.2, -0.3);
    }
  }

  function handleVehicleEvents() {
    const v = vehicle;
    for (const e of v.events) {
      if (e.type === 'land') {
        if (e.impact > 4) audio.thud(e.impact);
        if (state.mode === 'exp' && e.impact > 5) expedition.damage((e.impact - 5) * 3);
        if (state.phase !== 'playing') continue;
        if (e.air < 0.7) continue;
        if (!e.clean) { if (e.air > 1) popup('WIPEOUT', 'land on your wheels!', true); continue; }
        const TWO = Math.PI * 2;
        const flips = Math.floor((Math.abs(e.pitch) + 0.9) / TWO);
        const rolls = Math.floor((Math.abs(e.roll) + 0.9) / TWO);
        const spins = Math.floor((Math.abs(e.yaw) + 0.6) / Math.PI); // 180s
        let pts = Math.round(e.air * 100);
        const parts = [];
        if (flips) { pts += flips * 750; parts.push((flips > 1 ? flips + 'x ' : '') + (e.pitch > 0 ? 'Front' : 'Back') + 'flip'); }
        if (rolls) { pts += rolls * 650; parts.push((rolls > 1 ? rolls + 'x ' : '') + 'Barrel roll'); }
        if (spins) { pts += spins * 220; parts.push(spins * 180 + '° spin'); }
        let title = parts.length ? parts.join(' + ') : (e.air > 2.2 ? 'HUGE AIR' : e.air > 1.3 ? 'BIG AIR' : 'AIR');
        stunt.score += pts;
        addCredits(Math.floor(pts / 20));
        stunt.best = Math.max(stunt.best, pts);
        popup(title, '+' + pts + '  ·  ' + e.air.toFixed(1) + 's air');
        if (parts.length) audio.chime();
      } else if (e.type === 'hit') {
        audio.thud(e.strength * 0.8);
        if (state.mode === 'exp' && e.strength > 3) expedition.damage((e.strength - 3) * 2.5);
      }
    }
    v.events.length = 0;
  }

  function updateRace(dt) {
    if (state.mode !== 'race') return;
    const K = terrain.checkpoints.length;
    if (state.phase === 'countdown') {
      race.countdown -= dt;
      const n = Math.ceil(race.countdown);
      if (n !== race.lastBeep && n > 0) { race.lastBeep = n; bigText(String(n)); audio.blip(520, 0.2, 'square', 0.18); }
      if (race.countdown <= 0) {
        state.phase = 'playing';
        bigText('GO!', true); audio.blip(1040, 0.45, 'square', 0.2);
        setTimeout(() => { if ($('bigText').textContent === 'GO!') $('bigText').textContent = ''; }, 900);
      }
      return;
    }
    if (state.phase !== 'playing') return;
    race.time += dt;
    if (rival && !rival.done) {
      const rc = terrain.checkpoints[rival.next], rp = rival.v.pos;
      if ((rp.x - rc.x) ** 2 + (rp.z - rc.z) ** 2 < 8.5 * 8.5) {
        if (rival.next === 0) { rival.done = true; popup('RIVAL FINISHED', 'the ' + rival.v.def.name + ' got there first', true); }
        else rival.next = (rival.next + 1) % K;
      }
    }
    const cp = terrain.checkpoints[race.next];
    const v = vehicle;
    const dx = v.pos.x - cp.x, dz = v.pos.z - cp.z, dy = v.pos.y - cp.y;
    if (dx * dx + dz * dz < 8.5 * 8.5 && dy < 14 && dy > -4) {
      race.lastCp = race.next;
      if (race.next === 0) { finishRace(); return; }
      audio.chime();
      popup('CHECKPOINT', race.next + ' / ' + K + '  ·  ' + fmtTime(race.time));
      race.next = (race.next + 1) % K;
      updateCheckpointVisibility();
    }
  }

  function updateArrow(dt) {
    const expT = state.mode === 'exp' && state.phase === 'playing' ? expedition.target(vehicle.pos) : null;
    const show = ((state.mode === 'race' && (state.phase === 'playing' || state.phase === 'countdown')) || expT) && state.camMode !== 2 && state.camMode !== 4;
    arrow.visible = !!show;
    if (!show) return;
    const v = vehicle, cp = expT || terrain.checkpoints[race.next];
    arrow.position.set(v.pos.x, v.pos.y + v.def.hull.y1 + 1.4, v.pos.z);
    arrow.lookAt(cp.x, arrow.position.y, cp.z);
    const s = 1 + Math.sin(state.time * 5) * 0.06;
    arrow.scale.set(s, s, s);
  }

  const mudState = { stuck: 0, warned: false };
  function updateHints(dt) {
    const v = vehicle;
    // stuck = in a bog, on the throttle, barely moving, tyres still hard
    if (state.phase === 'playing' && v.mud > 0.25 && Math.abs(v.throttle) > 0.5 && Math.abs(v.speedFwd) < 1.5 && v.pressure > 0.6) mudState.stuck += dt;
    else if (Math.abs(v.speedFwd) > 3 || v.mud < 0.1 || v.pressure <= 0.6) mudState.stuck = 0;
    else mudState.stuck = Math.max(0, mudState.stuck - dt);
    if (state.phase === 'playing' && v.mud > 0.3 && !mudState.warned) {
      mudState.warned = true;
      popup(MAPS[state.mapIdx].mud.name.toUpperCase() + '!', 'air down your tyres (hold Z) to get through');
    }
    _e1.set(0, 1, 0).applyQuaternion(v.quat);
    if (state.phase === 'playing' && _e1.y < 0.3 && v.speed < 3) upsideTimer += dt; else upsideTimer = 0;
    if (state.phase === 'playing' && v.inWater > 1.1) drownTimer += dt; else drownTimer = 0;
    if (drownTimer > 3) {
      drownTimer = 0;
      respawnCheckpoint();
      const lava = MAPS[state.mapIdx].water && MAPS[state.mapIdx].water.lava;
      popup(lava ? 'TOO HOT!' : 'ENGINE FLOODED', 'respawned at checkpoint', true);
      if (state.mode === 'exp') expedition.damage(40);
    }
    const lavaMap = MAPS[state.mapIdx].water && MAPS[state.mapIdx].water.lava;
    if (upsideTimer > 1.2) hint('Stuck? Press R to flip upright');
    else if (drownTimer > 0) hint(lavaMap ? 'LAVA! Get out!' : 'Too deep! Engine flooding…');
    else if (mudState.stuck > 1.2) hint('Stuck in ' + MAPS[state.mapIdx].mud.name + '! Hold Z to let air out of the tyres');
    else if (vehicle.pressure < 0.75 && vehicle.mud < 0.05 && Math.abs(vehicle.speedFwd) > 14) hint('Soft tyres on hard ground: hold V to pump them back up');
    else if (state.mode === 'exp' && state.phase === 'playing') hint(expedition.hint(vehicle.pos));
    else hint('');
    if (helpTimer > 0) {
      helpTimer -= dt;
      if (helpTimer <= 0) $('help').classList.add('fade');
    }
  }

  // ---------- main loop ----------
  let last = performance.now(), acc = 0, hudTimer = 0;
  const _sunPos = new THREE.Vector3();

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;
    if (!terrain || !vehicle || state.phase === 'loading') return;
    state.time += dt;

    const inp = readInput();
    if (state.phase !== 'paused') {
      acc += dt;
      let steps = 0;
      const rin = rival && rival.drive(dt, state.phase !== 'playing');
      while (acc >= PHYS_DT && steps < 40) { vehicle.step(PHYS_DT, inp); if (rival) rival.v.step(PHYS_DT, rin); acc -= PHYS_DT; steps++; }
      if (steps >= 40) acc = 0;
      vehicle.syncVisual(dt, acc / PHYS_DT);
      if (rival) { rival.v.syncVisual(dt, acc / PHYS_DT); rival.v.events.length = 0; }
      updateRace(dt);
      if (state.mode === 'exp' && state.phase === 'playing') expedition.update(dt, vehicle);
      crate.visible = state.mode === 'exp' && !!expedition.job;
      handleVehicleEvents();
      if (state.phase !== 'menu') emitEffects(dt);
      particles.update(dt);
      tracks.update();
      updateHints(dt);
    }

    updateCamera(dt);
    if (window.__game.camHook) window.__game.camHook(camera, vehicle);   // debug photo hook
    updateArrow(dt);
    terrain.update(state.time, camera.position, vehicle.rpos);
    critters.update(dt, state.time, camera.position);
    // chimney and campfire smoke curling up
    for (const sm of terrain.smokeSources) {
      if ((sm.x - camera.position.x) ** 2 + (sm.z - camera.position.z) ** 2 > 260 * 260 || Math.random() > dt * (sm.fire ? 6 : 3)) continue;
      particles.emit(sm.x + (Math.random() - 0.5) * 0.4, sm.y, sm.z + (Math.random() - 0.5) * 0.4, 0.25 + Math.random() * 0.2, 0.9 + Math.random() * 0.5, 0.1,
        smokeCol, sm.fire ? 0.6 : 0.9, sm.fire ? 3.5 : 6, sm.fire ? 0.22 : 0.3, 3.2, 0);
    }
    if (clouds.mesh.visible) clouds.update(dt);
    // spin the active checkpoint ring
    for (const o of checkpointObjs) if (o.group.visible) o.ring.rotation.z += dt * 0.6;

    // shadow camera follows the car
    _sunPos.copy(vehicle.rpos).addScaledVector(sunDir, 200);
    sun.position.copy(_sunPos);
    sun.target.position.copy(vehicle.rpos);
    sky.mesh.position.copy(camera.position);

    const ps = pointScale();
    particles.material.uniforms.uScale.value = ps;
    if (weather) weather.update(state.time, camera.position, ps);

    // audio
    const active = state.phase === 'playing' || state.phase === 'countdown' || state.phase === 'finished';
    let slip = 0;
    for (const w of vehicle.wheels) if (w.contact) slip = Math.max(slip, Math.min(1, w.slipLat * 0.08 + w.slip));
    audio.update(vehicle.rpm, vehicle.throttle, slip * Math.min(1, vehicle.speed / 4), vehicle.speed, active, vehicle.nitroActive, vehicle.def.sound);
    audio.updateAmbience(state.phase === 'paused' ? 0.4 : 1, radio.station.id !== 'off');

    // speed blur on the screen edges, from about 65 km/h up (not in the drone or cockpit views)
    const blur = state.phase === 'playing' && state.camMode !== 5 && state.camMode !== 4
      ? Math.round(smoothstep(18, 38, Math.abs(vehicle.speedFwd)) * 20) / 20 : 0;
    if (blur !== state.blur) { state.blur = blur; $('speedBlur').style.opacity = blur; }

    // HUD
    if (state.phase !== 'menu') {
      hudTimer -= dt;
      drawGauge();
      drawMinimap();
      $('nitroFill').style.width = (vehicle.nitro * 100).toFixed(1) + '%';
      $('nitroFill').classList.toggle('on', vehicle.nitroActive);
      const pf = (vehicle.pressure - PRESSURE_MIN) / (1 - PRESSURE_MIN);
      $('tyreFill').style.width = (pf * 100).toFixed(1) + '%';
      $('tyreText').textContent = 'TYRES ' + Math.round(11 + 21 * pf) + ' PSI';
      $('tyreBar').classList.toggle('low', pf < 0.5);
      if (hudTimer <= 0) { hudTimer = 0.05; updateModeBox(); }
    }

    renderFrame(dt);
  }

  // ---------- boot ----------
  applyQuality();
  applyLook();
  refreshMenu();
  ensureWorld(() => { showMenu(); });
  requestAnimationFrame(t => { last = t; frame(t); });

  // debug hook for testing in the console
  window.__game = { state, drag, camera, dynRes, radio, get expedition() { return expedition; }, menuCam, addCredits, get vehicle() { return vehicle; }, get terrain() { return terrain; }, get rival() { return rival; }, race, keys, startRun, showMenu };
})();
