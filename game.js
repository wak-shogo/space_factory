(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    playerStats: document.getElementById("playerStats"),
    inventory: document.getElementById("inventory"),
    buildMenu: document.getElementById("buildMenu"),
    researchPanel: document.getElementById("researchPanel"),
    objective: document.getElementById("objective"),
    power: document.getElementById("power"),
    modeLabel: document.getElementById("modeLabel"),
    log: document.getElementById("log"),
    recipes: document.getElementById("recipes"),
    progress: document.getElementById("progress"),
    savePanel: document.getElementById("savePanel"),
    debugPanel: document.getElementById("debugPanel"),
    mobileControls: document.getElementById("mobileControls")
  };

  const LEGACY_SAVE_KEY = "space_factory_phys_save_v1";
  const SAVE_INDEX_KEY = "space_factory_phys_save_index_v1";
  const SAVE_SLOT_PREFIX = "space_factory_phys_slot_";
  const DEFAULT_G = 36;
  const ATMOS_DRAW_SCALE = 0.35;
  const CELESTIAL_SIZE_SCALE = 5;
  const CELESTIAL_MASS_SCALE = 25;
  const CELESTIAL_ORBIT_SCALE = 5;
  const CAMERA_MIN_ZOOM = 0.05;
  const CAMERA_MAX_ZOOM = 2.4;

  const ITEMS = {
    iron: { name: "鉄", color: "#b9c5d2" },
    copper: { name: "銅", color: "#d59a70" },
    carbon: { name: "炭素", color: "#707783" },
    ice: { name: "氷", color: "#9de7ff" },
    titanium: { name: "チタン", color: "#b0c6dc" },
    silicon: { name: "シリコン", color: "#e9d9ab" }
  };

  const RECIPES = [
    {
      id: "thruster_mk2",
      name: "推進器 Mk2",
      time: 8,
      cost: { iron: 35, copper: 25 },
      apply: (s) => {
        s.probe.upgrades.thruster += 1;
        s.probe.thrustPower += 24;
      },
      text: "加速性能を強化"
    },
    {
      id: "drill_mk2",
      name: "ドリル Mk2",
      time: 8,
      cost: { iron: 40, titanium: 12 },
      apply: (s) => {
        s.probe.upgrades.drill += 1;
        s.probe.mineRate += 2.6;
      },
      text: "鉱脈採掘速度を強化"
    },
    {
      id: "solar_array",
      name: "太陽電池アレイ",
      time: 9,
      cost: { copper: 35, silicon: 20, titanium: 8 },
      apply: (s) => {
        s.probe.upgrades.solar += 1;
        s.probe.solarGain += 1.8;
      },
      text: "受光面積拡大で発電向上"
    },
    {
      id: "laser_cutter",
      name: "レーザー切削機",
      time: 12,
      cost: { copper: 45, carbon: 30, titanium: 12 },
      requirement: (s) => s.probe.upgrades.thruster >= 1,
      apply: (s) => {
        s.probe.upgrades.laser = true;
      },
      text: "小惑星を破砕できる"
    },
    {
      id: "tractor_arm",
      name: "収集アーム",
      time: 12,
      cost: { iron: 60, copper: 25, titanium: 24 },
      requirement: (s) => s.probe.upgrades.laser,
      apply: (s) => {
        s.probe.upgrades.arm = true;
      },
      text: "散乱資源を自動回収"
    },
    {
      id: "replicator_core",
      name: "自己複製コア",
      time: 16,
      cost: { iron: 100, copper: 80, titanium: 70, carbon: 50 },
      requirement: (s) => s.probe.upgrades.arm,
      apply: (s) => {
        s.probe.upgrades.replicator = true;
      },
      text: "自己増殖システム起動"
    },
    {
      id: "spawn_probe",
      name: "自己複製実行",
      time: 14,
      cost: { iron: 90, copper: 60, titanium: 48, carbon: 40, ice: 24 },
      repeatable: true,
      requirement: (s) => s.probe.upgrades.replicator,
      apply: (s) => {
        s.progress.clones += 1;
      },
      text: "稼働個体を1体増加"
    }
  ];

  function makeDefaultProgress() {
    return { minedIron: 0, asteroidBreaks: 0, clones: 1, crafted: 0 };
  }

  function makeDefaultProbe() {
    return {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      angVel: 0,
      radius: 14,
      mass: 40,
      energy: 90,
      maxEnergy: 140,
      hull: 100,
      collisionDamageCd: 0,
      thrustPower: 52,
      mineRate: 2.6,
      inventory: { iron: 16, copper: 8 },
      mineBuffer: 0,
      upgrades: {
        drill: 1,
        thruster: 0,
        solar: 0,
        laser: false,
        arm: false,
        replicator: false
      },
      solarGain: 2.1
    };
  }

  function makeDefaultDebug() {
    return { g: DEFAULT_G, restitution: 0.08, liftAssist: 18, groundFriction: 2.6 };
  }

  const state = {
    t: 0,
    last: 0,
    keys: {},
    keyboardKeys: {},
    virtualKeys: {},
    mouse: { x: 0, y: 0 },
    camera: { x: 0, y: 0, zoom: 0.38, targetZoom: 0.38 },
    logs: [],
    printer: { active: null, progress: 0 },
    stars: [],
    dust: [],
    chunks: [],
    popups: [],
    laser: { hitX: 0, hitY: 0, active: false },
    power: { gain: 0, use: 0, shadowed: false },
    mining: { activeNode: null, sfxTimer: 0 },
    save: { currentSlotId: "slot1", slots: [] },
    debug: makeDefaultDebug(),
    audio: {
      initialized: false,
      ctx: null,
      master: null,
      musicGain: null,
      thrustGain: null,
      laserGain: null,
      musicA: null,
      musicB: null,
      thrustOsc: null,
      laserOsc: null,
      drillGain: null,
      drillOsc: null,
      musicClock: 0,
      noteIndex: 0,
      collectCd: 0
    },
    progress: makeDefaultProgress(),
    probe: makeDefaultProbe(),
    world: {
      sun: null,
      bodies: []
    }
  };

  function rng(seed) {
    let x = seed >>> 0;
    return () => {
      x += 0x6d2b79f5;
      let t = Math.imul(x ^ (x >>> 15), 1 | x);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const random = rng(20260213);

  function initAudio() {
    if (state.audio.initialized) return;
    const ACtx = window.AudioContext || window.webkitAudioContext;
    if (!ACtx) return;
    const ctxA = new ACtx();
    const master = ctxA.createGain();
    master.gain.value = 0.14;
    master.connect(ctxA.destination);

    const musicGain = ctxA.createGain();
    musicGain.gain.value = 0.035;
    musicGain.connect(master);

    const thrustGain = ctxA.createGain();
    thrustGain.gain.value = 0;
    thrustGain.connect(master);

    const laserGain = ctxA.createGain();
    laserGain.gain.value = 0;
    laserGain.connect(master);

    const drillGain = ctxA.createGain();
    drillGain.gain.value = 0;
    drillGain.connect(master);

    const musicA = ctxA.createOscillator();
    musicA.type = "triangle";
    musicA.frequency.value = 110;
    musicA.connect(musicGain);
    musicA.start();

    const musicB = ctxA.createOscillator();
    musicB.type = "sine";
    musicB.frequency.value = 165;
    musicB.connect(musicGain);
    musicB.start();

    const thrustOsc = ctxA.createOscillator();
    thrustOsc.type = "sawtooth";
    thrustOsc.frequency.value = 72;
    thrustOsc.connect(thrustGain);
    thrustOsc.start();

    const laserOsc = ctxA.createOscillator();
    laserOsc.type = "square";
    laserOsc.frequency.value = 420;
    laserOsc.connect(laserGain);
    laserOsc.start();

    const drillOsc = ctxA.createOscillator();
    drillOsc.type = "triangle";
    drillOsc.frequency.value = 180;
    drillOsc.connect(drillGain);
    drillOsc.start();

    state.audio.initialized = true;
    state.audio.ctx = ctxA;
    state.audio.master = master;
    state.audio.musicGain = musicGain;
    state.audio.thrustGain = thrustGain;
    state.audio.laserGain = laserGain;
    state.audio.musicA = musicA;
    state.audio.musicB = musicB;
    state.audio.thrustOsc = thrustOsc;
    state.audio.laserOsc = laserOsc;
    state.audio.drillGain = drillGain;
    state.audio.drillOsc = drillOsc;
  }

  function playTone(freq, duration, gain, type = "sine") {
    const a = state.audio;
    if (!a.initialized || !a.ctx) return;
    const now = a.ctx.currentTime;
    const osc = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    osc.connect(g);
    g.connect(a.master);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function updateAudio(dt) {
    const a = state.audio;
    if (!a.initialized || !a.ctx) return;
    if (a.ctx.state === "suspended") return;

    a.musicClock += dt;
    a.collectCd = Math.max(0, a.collectCd - dt);
    if (a.musicClock >= 0.44) {
      a.musicClock = 0;
      const seq = [110, 130.81, 146.83, 164.81, 196, 174.61, 146.83, 123.47];
      a.noteIndex = (a.noteIndex + 1) % seq.length;
      const f = seq[a.noteIndex];
      a.musicA.frequency.setTargetAtTime(f, a.ctx.currentTime, 0.08);
      a.musicB.frequency.setTargetAtTime(f * 1.5, a.ctx.currentTime, 0.08);
    }

    const p = state.probe;
    const thrustOn = !!(state.keys.w || state.keys.s);
    const thrustTarget = thrustOn && p.energy > 0.2 ? 0.04 : 0.0;
    const laserTarget = state.laser.active && p.upgrades.laser ? 0.055 : 0.0;
    const drillTarget = state.keys.e && state.mining.activeNode && p.energy > 0.1 ? 0.032 : 0.0;
    a.thrustGain.gain.setTargetAtTime(thrustTarget, a.ctx.currentTime, 0.03);
    a.laserGain.gain.setTargetAtTime(laserTarget, a.ctx.currentTime, 0.02);
    a.drillGain.gain.setTargetAtTime(drillTarget, a.ctx.currentTime, 0.03);
    a.thrustOsc.frequency.setTargetAtTime(68 + Math.hypot(p.vx, p.vy) * 0.55, a.ctx.currentTime, 0.04);
    a.laserOsc.frequency.setTargetAtTime(380 + 40 * Math.sin(state.t * 24), a.ctx.currentTime, 0.02);
    a.drillOsc.frequency.setTargetAtTime(165 + 25 * Math.sin(state.t * 45), a.ctx.currentTime, 0.03);
  }

  function makeBody(opts) {
    return {
      id: opts.id,
      name: opts.name,
      type: opts.type,
      mass: opts.mass * CELESTIAL_MASS_SCALE,
      radius: opts.radius * CELESTIAL_SIZE_SCALE,
      color: opts.color,
      atmosphere: (opts.atmosphere || 0) * CELESTIAL_SIZE_SCALE,
      hp: opts.hp || 0,
      hpMax: opts.hp || 0,
      parentId: opts.parentId || null,
      orbitRadius: (opts.orbitRadius || 0) * CELESTIAL_ORBIT_SCALE,
      orbitPeriod: opts.orbitPeriod || 1,
      orbitPhase: opts.orbitPhase || 0,
      resourceKinds: opts.resourceKinds || [],
      resources: [],
      x: opts.x || 0,
      y: opts.y || 0,
      vx: 0,
      vy: 0
    };
  }

  function seedWorld() {
    state.stars = [];
    state.dust = [];
    state.chunks = [];
    state.popups = [];
    state.world = { sun: null, bodies: [] };

    state.world.sun = makeBody({
      id: "sol",
      name: "Helios",
      type: "sun",
      mass: 320000,
      radius: 280,
      color: "#ffb566",
      x: 0,
      y: 0
    });

    const gaia = makeBody({
      id: "gaia",
      name: "Gaia-b",
      type: "planet",
      mass: 18000,
      radius: 190,
      color: "#4f7cb8",
      atmosphere: 80,
      parentId: "sol",
      orbitRadius: 2600,
      orbitPeriod: 260,
      orbitPhase: 0.4,
      resourceKinds: ["iron", "copper", "silicon"]
    });

    const moon = makeBody({
      id: "selene",
      name: "Selene",
      type: "moon",
      mass: 6500,
      radius: 95,
      color: "#98a8bf",
      parentId: "gaia",
      orbitRadius: 560,
      orbitPeriod: 48,
      orbitPhase: 1.7,
      resourceKinds: ["iron", "titanium", "silicon"]
    });

    state.world.bodies = [gaia, moon];

    for (let i = 0; i < 24; i += 1) {
      const body = makeBody({
        id: `ast_${i}`,
        name: `Ast-${i}`,
        type: "asteroid",
        mass: 1200 + random() * 1400,
        radius: 22 + random() * 24,
        color: random() > 0.5 ? "#7f8694" : "#6e7686",
        hp: 80 + random() * 120,
        parentId: "sol",
        orbitRadius: 3500 + random() * 2300,
        orbitPeriod: 160 + random() * 260,
        orbitPhase: random() * Math.PI * 2,
        resourceKinds: ["carbon", "ice", "titanium", "iron"]
      });
      state.world.bodies.push(body);
    }

    for (const b of state.world.bodies) {
      seedBodyResources(b);
    }

    updateBodyOrbits(0);

    state.probe.x = gaia.x + gaia.radius + 130;
    state.probe.y = gaia.y - 40;
    state.probe.vx = 10;
    state.probe.vy = 16;
    state.probe.angle = Math.PI / 2;

    for (let i = 0; i < 600; i += 1) {
      state.stars.push({
        x: (random() - 0.5) * 32000,
        y: (random() - 0.5) * 32000,
        size: 0.6 + random() * 1.7,
        alpha: 0.3 + random() * 0.7
      });
    }

    for (let i = 0; i < 240; i += 1) {
      state.dust.push({
        x: (random() - 0.5) * 10000,
        y: (random() - 0.5) * 10000,
        z: 0.4 + random() * 1.3,
        speed: 6 + random() * 12,
        alpha: 0.05 + random() * 0.2
      });
    }
  }

  function resetSessionState() {
    state.t = 0;
    state.last = 0;
    state.logs = [];
    state.printer = { active: null, progress: 0 };
    state.laser = { hitX: 0, hitY: 0, active: false };
    state.power = { gain: 0, use: 0, shadowed: false };
    state.mining = { activeNode: null, sfxTimer: 0 };
    state.debug = makeDefaultDebug();
    state.progress = makeDefaultProgress();
    state.probe = makeDefaultProbe();
    state.keys = {};
    state.keyboardKeys = {};
    state.virtualKeys = {};
    state.camera.x = 0;
    state.camera.y = 0;
    state.camera.zoom = 0.38;
    state.camera.targetZoom = 0.38;
    state._uiTick = 0;
    state._saveTick = 0;
    seedWorld();
  }

  function seedBodyResources(body) {
    body.resources = [];
    if (!body.resourceKinds.length) return;

    const count = body.type === "asteroid" ? 7 : 22;
    for (let i = 0; i < count; i += 1) {
      let type = body.resourceKinds[Math.floor(random() * body.resourceKinds.length)];
      if (body.id === "gaia") {
        const r = random();
        if (r < 0.42) type = "iron";
        else if (r < 0.74) type = "copper";
        else if (r < 0.92) type = "silicon";
        else type = "titanium";
      }
      const rich = body.type === "asteroid" ? 28 : 70;
      body.resources.push({
        angle: random() * Math.PI * 2,
        type,
        amount: rich + random() * rich
      });
    }
  }

  function log(msg) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    state.logs.unshift(`[${hh}:${mm}:${ss}] ${msg}`);
    if (state.logs.length > 90) state.logs.length = 90;
  }

  function getBody(id) {
    if (id === "sol") return state.world.sun;
    return state.world.bodies.find((b) => b.id === id) || null;
  }

  function updateBodyOrbits(t) {
    const sun = state.world.sun;
    sun.x = 0;
    sun.y = 0;

    const unresolved = new Set(state.world.bodies.map((b) => b.id));
    while (unresolved.size) {
      for (const b of state.world.bodies) {
        if (!unresolved.has(b.id)) continue;
        const parent = getBody(b.parentId);
        if (!parent) {
          unresolved.delete(b.id);
          continue;
        }
        if (parent.id !== "sol" && unresolved.has(parent.id)) continue;

        const ang = (t / b.orbitPeriod) * Math.PI * 2 + b.orbitPhase;
        b.x = parent.x + Math.cos(ang) * b.orbitRadius;
        b.y = parent.y + Math.sin(ang) * b.orbitRadius;
        const speed = (Math.PI * 2 * b.orbitRadius) / b.orbitPeriod;
        b.vx = -Math.sin(ang) * speed;
        b.vy = Math.cos(ang) * speed;
        unresolved.delete(b.id);
      }
    }
  }

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function worldToScreen(x, y) {
    return {
      x: (x - state.camera.x) * state.camera.zoom + canvas.width / 2,
      y: (y - state.camera.y) * state.camera.zoom + canvas.height / 2
    };
  }

  function screenToWorld(x, y) {
    return {
      x: (x - canvas.width / 2) / state.camera.zoom + state.camera.x,
      y: (y - canvas.height / 2) / state.camera.zoom + state.camera.y
    };
  }

  function addItem(item, amount, x = state.probe.x, y = state.probe.y) {
    state.probe.inventory[item] = (state.probe.inventory[item] || 0) + amount;
    if (item === "iron") state.progress.minedIron += amount;
    state.popups.push({
      x,
      y,
      text: `+${amount} ${ITEMS[item]?.name || item}`,
      color: ITEMS[item]?.color || "#dce8f7",
      life: 1.1
    });
  }

  function hasCost(cost) {
    return Object.entries(cost).every(([k, v]) => (state.probe.inventory[k] || 0) >= v);
  }

  function consumeCost(cost) {
    for (const [k, v] of Object.entries(cost)) {
      state.probe.inventory[k] -= v;
    }
  }

  function canCraft(recipe) {
    if (state.printer.active) return false;
    if (recipe.requirement && !recipe.requirement(state)) return false;
    if (!recipe.repeatable && state.progress[recipe.id]) return false;
    return hasCost(recipe.cost);
  }

  function startCraft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    if (!canCraft(recipe)) {
      log("プリント条件が不足しています");
      return;
    }
    consumeCost(recipe.cost);
    state.printer.active = recipe;
    state.printer.progress = 0;
    log(`3Dプリンター起動: ${recipe.name}`);
  }

  function applyCraft(recipe) {
    recipe.apply(state);
    state.progress.crafted += 1;
    if (!recipe.repeatable) state.progress[recipe.id] = true;
    log(`プリント完了: ${recipe.name}`);
  }

  function getGravity(x, y) {
    let ax = 0;
    let ay = 0;
    const gConst = state.debug.g;
    const bodies = [state.world.sun, ...state.world.bodies];
    for (const b of bodies) {
      const dx = b.x - x;
      const dy = b.y - y;
      const r2 = dx * dx + dy * dy;
      const r = Math.max(Math.sqrt(r2), b.radius * 0.7);
      const a = (gConst * b.mass) / (r * r);
      ax += (dx / r) * a;
      ay += (dy / r) * a;
    }
    return { ax, ay };
  }

  function nearestBody(x, y) {
    let best = null;
    let bestAlt = Infinity;
    for (const b of [state.world.sun, ...state.world.bodies]) {
      const d = Math.hypot(x - b.x, y - b.y) - b.radius;
      if (d < bestAlt) {
        bestAlt = d;
        best = b;
      }
    }
    return { body: best, altitude: bestAlt };
  }

  function pointInShadow(px, py) {
    const sun = state.world.sun;
    const sx = sun.x;
    const sy = sun.y;
    const dx = px - sx;
    const dy = py - sy;
    const len2 = dx * dx + dy * dy;

    for (const b of state.world.bodies) {
      const t = ((b.x - sx) * dx + (b.y - sy) * dy) / len2;
      if (t <= 0 || t >= 1) continue;
      const cx = sx + dx * t;
      const cy = sy + dy * t;
      const dd = Math.hypot(b.x - cx, b.y - cy);
      if (dd < b.radius) return true;
    }
    return false;
  }

  function spawnChunk(x, y, type, amount, impulse = 30) {
    state.chunks.push({
      x,
      y,
      vx: (random() - 0.5) * impulse,
      vy: (random() - 0.5) * impulse,
      type,
      amount,
      life: 80 + random() * 60,
      attachedBodyId: null,
      attachedAngle: 0,
      attachedAlt: 2.5
    });
  }

  function collectChunk(i) {
    const c = state.chunks[i];
    addItem(c.type, c.amount, c.x, c.y);
    if (state.audio.initialized && state.audio.collectCd <= 0) {
      playTone(330 + random() * 120, 0.08, 0.03, "triangle");
      state.audio.collectCd = 0.05;
    }
    state.chunks.splice(i, 1);
  }

  function updateProbe(dt) {
    const p = state.probe;
    const grav = getGravity(p.x, p.y);
    let ax = grav.ax;
    let ay = grav.ay;
    let energyUse = 0;

    if (state.keys.a) p.angVel -= 0.145 * dt;
    if (state.keys.d) p.angVel += 0.145 * dt;

    const thrustVecX = Math.cos(p.angle - Math.PI / 2);
    const thrustVecY = Math.sin(p.angle - Math.PI / 2);

    if (state.keys.w && p.energy > 0.2) {
      const power = p.thrustPower;
      ax += thrustVecX * power;
      ay += thrustVecY * power;
      p.energy -= 10 * dt;
      energyUse += 10;
      addThrusterParticles(-thrustVecX, -thrustVecY, 2);
    }

    if (state.keys.s && p.energy > 0.2) {
      const power = p.thrustPower * 0.58;
      ax -= thrustVecX * power;
      ay -= thrustVecY * power;
      p.energy -= 6.2 * dt;
      energyUse += 6.2;
      addThrusterParticles(thrustVecX, thrustVecY, 1);
    }

    p.angVel = Math.max(-0.8, Math.min(0.8, p.angVel));
    p.angVel *= 1 - 0.45 * dt;
    p.angle += p.angVel;

    const near = nearestBody(p.x, p.y);
    const body = near.body;
    const alt = near.altitude;

    const atmosThickness = (body.atmosphere || 0) * ATMOS_DRAW_SCALE;
    if (atmosThickness > 0 && alt < atmosThickness) {
      const drag = Math.min(0.55, (atmosThickness - alt) / atmosThickness);
      p.vx *= 1 - drag * 0.65 * dt;
      p.vy *= 1 - drag * 0.65 * dt;
    }

    p.vx += ax * dt;
    p.vy += ay * dt;

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    handleCollision(body, dt);

    const sun = state.world.sun;
    const solarDist = Math.hypot(p.x - sun.x, p.y - sun.y);
    const shadowed = pointInShadow(p.x, p.y);
    const gain = p.solarGain * (2200 / (solarDist + 1400)) * (shadowed ? 0.12 : 1.0);
    p.energy = Math.min(p.maxEnergy, p.energy + gain * dt);

    if (state.printer.active && p.energy > 0.1) {
      const speed = 1 + p.upgrades.thruster * 0.1;
      state.printer.progress += dt * speed;
      p.energy -= 4.2 * dt;
      energyUse += 4.2;
      if (state.printer.progress >= state.printer.active.time) {
        applyCraft(state.printer.active);
        state.printer.active = null;
        state.printer.progress = 0;
      }
    }

    state.power.gain = gain;
    state.power.use = energyUse;
    state.power.shadowed = shadowed;

    state.mining.activeNode = null;
    if (p.upgrades.arm) updateTractorArm(dt);
    if (state.keys.e) updateMining(dt);
    if (state.keys[" "] && p.upgrades.laser) updateLaser(dt);

    p.energy = Math.max(0, p.energy);
    p.collisionDamageCd = Math.max(0, (p.collisionDamageCd || 0) - dt);
    p.hull = Math.max(0, Math.min(100, p.hull + (p.upgrades.replicator ? 0.07 : 0.02) * dt));
  }

  function handleCollision(body, dt) {
    if (!body) return;
    const p = state.probe;
    const dx = p.x - body.x;
    const dy = p.y - body.y;
    const dist = Math.hypot(dx, dy);
    const minDist = body.radius + Math.max(2, p.radius * 0.35);
    if (dist >= minDist) return;

    const nx = dx / (dist || 1);
    const ny = dy / (dist || 1);
    p.x = body.x + nx * minDist;
    p.y = body.y + ny * minDist;

    const bodyVx = body.vx || 0;
    const bodyVy = body.vy || 0;
    const rvx = p.vx - bodyVx;
    const rvy = p.vy - bodyVy;
    const vn = rvx * nx + rvy * ny;
    const tx = -ny;
    const ty = nx;
    const vt = rvx * tx + rvy * ty;

    if (vn < -14 && (p.collisionDamageCd || 0) <= 0) {
      const dmg = Math.min(28, Math.abs(vn) * 0.55);
      p.hull = Math.max(0, p.hull - dmg);
      p.collisionDamageCd = 0.22;
      log(`衝突ダメージ ${dmg.toFixed(1)}`);
    }

    const thrustVecX = Math.cos(p.angle - Math.PI / 2);
    const thrustVecY = Math.sin(p.angle - Math.PI / 2);
    const outwardAlign = thrustVecX * nx + thrustVecY * ny;
    const isLifting = state.keys.w && outwardAlign > 0.28 && p.energy > 0.2;

    // Resolve contact in relative-velocity space to avoid orbit-speed fake impacts.
    const restitution = Math.max(0, Math.min(1, state.debug.restitution));
    let vnOut = 0;
    if (vn > 0) vnOut = vn * 0.2;
    else if (isLifting) vnOut = Math.min((-vn) * restitution, 1.5);

    const gf = Math.max(0, state.debug.groundFriction || 0);
    const tangentialDamp = Math.max(0, 1 - gf * dt);
    const vtOut = vt * tangentialDamp;

    let relOutX = tx * vtOut + nx * vnOut;
    let relOutY = ty * vtOut + ny * vnOut;

    if (isLifting) {
      const liftAssist = Math.max(0, state.debug.liftAssist || 0);
      relOutX += nx * liftAssist * dt;
      relOutY += ny * liftAssist * dt;
    }

    p.vx = bodyVx + relOutX;
    p.vy = bodyVy + relOutY;
  }

  function updateMining(dt) {
    const p = state.probe;
    if (p.energy <= 0.1) return;

    const downX = Math.cos(p.angle + Math.PI / 2);
    const downY = Math.sin(p.angle + Math.PI / 2);
    const drillX = p.x + downX * (p.radius + 8);
    const drillY = p.y + downY * (p.radius + 8);

    for (const b of state.world.bodies) {
      if (b.type === "sun") continue;
      for (const node of b.resources) {
        if (node.amount <= 0) continue;
        const nx = b.x + Math.cos(node.angle) * (b.radius + 2);
        const ny = b.y + Math.sin(node.angle) * (b.radius + 2);
        const d = Math.hypot(drillX - nx, drillY - ny);
        if (d > 18) continue;
        state.mining.activeNode = { x: nx, y: ny, type: node.type };

        const mined = Math.min(node.amount, dt * p.mineRate * p.upgrades.drill);
        if (mined <= 0) return;
        node.amount -= mined;
        p.mineBuffer += mined;
        p.energy -= 4.4 * dt;
        state.power.use += 4.4;

        while (p.mineBuffer >= 1) {
          p.mineBuffer -= 1;
          if (random() < 0.62) addItem(node.type, 1, nx, ny);
          else spawnChunk(nx, ny, node.type, 1, 14);
        }

        for (let i = 0; i < 2; i += 1) {
          state.dust.push({
            x: nx + (random() - 0.5) * 10,
            y: ny + (random() - 0.5) * 10,
            z: 1.4,
            speed: 30 + random() * 20,
            alpha: 0.25
          });
        }
        state.mining.sfxTimer += dt;
        if (state.audio.initialized && state.mining.sfxTimer >= 0.09) {
          state.mining.sfxTimer = 0;
          playTone(220 + random() * 90, 0.05, 0.02, "square");
        }
        return;
      }
    }
  }

  function lineCircleHit(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const fx = x1 - cx;
    const fy = y1 - cy;

    const a = dx * dx + dy * dy;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sqrtDisc = Math.sqrt(disc);
    const t1 = (-b - sqrtDisc) / (2 * a);
    const t2 = (-b + sqrtDisc) / (2 * a);
    let t = null;
    if (t1 >= 0 && t1 <= 1) t = t1;
    else if (t2 >= 0 && t2 <= 1) t = t2;
    if (t === null) return null;
    return { t, x: x1 + dx * t, y: y1 + dy * t };
  }

  function updateLaser(dt) {
    const p = state.probe;
    if (p.energy < 0.2) return;

    const target = screenToWorld(state.mouse.x, state.mouse.y);
    const aim = Math.atan2(target.y - p.y, target.x - p.x);
    const rayLen = 820;
    const x1 = p.x;
    const y1 = p.y;
    const x2 = p.x + Math.cos(aim) * rayLen;
    const y2 = p.y + Math.sin(aim) * rayLen;

    let best = null;
    let bestBody = null;
    for (const b of state.world.bodies) {
      if (b.type !== "asteroid") continue;
      const hit = lineCircleHit(x1, y1, x2, y2, b.x, b.y, b.radius);
      if (!hit) continue;
      if (!best || hit.t < best.t) {
        best = hit;
        bestBody = b;
      }
    }

    state.laser.active = true;
    state.laser.hitX = best ? best.x : x2;
    state.laser.hitY = best ? best.y : y2;

    p.energy -= 14 * dt;
    state.power.use += 14;

    if (bestBody) {
      bestBody.hp -= 48 * dt;
      for (let i = 0; i < 4; i += 1) {
        state.dust.push({
          x: best.x,
          y: best.y,
          z: 1.5,
          speed: 70 + random() * 30,
          alpha: 0.35
        });
      }
      if (bestBody.hp <= 0) {
        explodeAsteroid(bestBody);
      }
    }
  }

  function explodeAsteroid(body) {
    state.progress.asteroidBreaks += 1;
    log(`小惑星 ${body.name} を破砕`);
    if (state.audio.initialized) {
      playTone(88, 0.22, 0.07, "sawtooth");
      playTone(132, 0.15, 0.04, "triangle");
    }

    for (let i = 0; i < 14; i += 1) {
      const type = body.resourceKinds[Math.floor(random() * body.resourceKinds.length)];
      spawnChunk(body.x, body.y, type, 1 + Math.floor(random() * 3), 80);
    }

    body.orbitRadius = 3500 + random() * 2300;
    body.orbitPeriod = 160 + random() * 260;
    body.orbitPhase = random() * Math.PI * 2;
    body.radius = 22 + random() * 24;
    body.mass = 1200 + random() * 1400;
    body.hpMax = 80 + random() * 120;
    body.hp = body.hpMax;
    seedBodyResources(body);
  }

  function updateTractorArm(dt) {
    const p = state.probe;
    const range = 230;
    for (let i = state.chunks.length - 1; i >= 0; i -= 1) {
      const c = state.chunks[i];
      if (c.attachedBodyId) {
        c.attachedBodyId = null;
      }
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < 22) {
        collectChunk(i);
        continue;
      }
      if (d > range) continue;
      const pull = (1 - d / range) * 120;
      c.vx += (dx / d) * pull * dt;
      c.vy += (dy / d) * pull * dt;
      p.energy = Math.max(0, p.energy - 1.6 * dt);
      state.power.use += 1.6;
    }
  }

  function updateChunks(dt) {
    for (let i = state.chunks.length - 1; i >= 0; i -= 1) {
      const c = state.chunks[i];
      c.life -= dt;

      if (c.attachedBodyId) {
        const b = getBody(c.attachedBodyId);
        if (b) {
          const rr = b.radius + c.attachedAlt;
          c.x = b.x + Math.cos(c.attachedAngle) * rr;
          c.y = b.y + Math.sin(c.attachedAngle) * rr;
          c.vx = b.vx;
          c.vy = b.vy;
        } else {
          c.attachedBodyId = null;
        }
      }

      const g = getGravity(c.x, c.y);
      c.vx += g.ax * dt;
      c.vy += g.ay * dt;
      c.vx *= 1 - 0.04 * dt;
      c.vy *= 1 - 0.04 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;

      for (const b of [state.world.sun, ...state.world.bodies]) {
        const dx = c.x - b.x;
        const dy = c.y - b.y;
        const d = Math.hypot(dx, dy) || 1;
        const surface = b.radius + c.attachedAlt;
        if (d >= surface) continue;

        const nx = dx / d;
        const ny = dy / d;
        c.x = b.x + nx * surface;
        c.y = b.y + ny * surface;

        const vn = c.vx * nx + c.vy * ny;
        if (vn < 0) {
          c.vx -= vn * nx;
          c.vy -= vn * ny;
        }
        c.vx *= 0.9;
        c.vy *= 0.9;

        const tangentSpeed = Math.hypot(c.vx - (c.vx * nx + c.vy * ny) * nx, c.vy - (c.vx * nx + c.vy * ny) * ny);
        if (tangentSpeed < 3.2) {
          c.attachedBodyId = b.id;
          c.attachedAngle = Math.atan2(c.y - b.y, c.x - b.x);
        }
        break;
      }

      const p = state.probe;
      if (Math.hypot(p.x - c.x, p.y - c.y) < 18) {
        collectChunk(i);
        continue;
      }

      if (c.life <= 0) state.chunks.splice(i, 1);
    }
  }

  function addThrusterParticles(dirX, dirY, count) {
    const p = state.probe;
    for (let i = 0; i < count; i += 1) {
      state.dust.push({
        x: p.x + dirX * (p.radius + 2),
        y: p.y + dirY * (p.radius + 2),
        z: 1.8,
        speed: 110 + random() * 40,
        alpha: 0.35
      });
    }
  }

  function updateDust(dt) {
    const p = state.probe;
    for (let i = state.dust.length - 1; i >= 0; i -= 1) {
      const d = state.dust[i];
      const drift = Math.atan2(d.y - p.y, d.x - p.x) + Math.PI;
      d.x += Math.cos(drift) * d.speed * 0.02 * dt;
      d.y += Math.sin(drift) * d.speed * 0.02 * dt;
      d.alpha *= 1 - 0.28 * dt;
      if (d.alpha < 0.02) state.dust.splice(i, 1);
    }

    if (state.dust.length < 220) {
      for (let i = 0; i < 8; i += 1) {
        state.dust.push({
          x: state.probe.x + (random() - 0.5) * 2500,
          y: state.probe.y + (random() - 0.5) * 2500,
          z: 0.5 + random() * 1.2,
          speed: 4 + random() * 10,
          alpha: 0.05 + random() * 0.12
        });
      }
    }
  }

  function updatePopups(dt) {
    for (let i = state.popups.length - 1; i >= 0; i -= 1) {
      const p = state.popups[i];
      p.life -= dt;
      p.y -= 16 * dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }
  }

  function updateCamera(dt) {
    state.camera.targetZoom += (state.keys.z ? 0.35 : 0) * dt;
    state.camera.targetZoom -= (state.keys.x ? 0.35 : 0) * dt;
    state.camera.targetZoom = Math.max(CAMERA_MIN_ZOOM, Math.min(CAMERA_MAX_ZOOM, state.camera.targetZoom));

    const p = state.probe;
    const lead = 0.24;
    const tx = p.x + p.vx * lead;
    const ty = p.y + p.vy * lead;
    state.camera.x += (tx - state.camera.x) * Math.min(1, dt * 5.2);
    state.camera.y += (ty - state.camera.y) * Math.min(1, dt * 5.2);
    state.camera.zoom += (state.camera.targetZoom - state.camera.zoom) * Math.min(1, dt * 8);
  }

  function drawBackground() {
    const grd = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grd.addColorStop(0, "#081527");
    grd.addColorStop(0.6, "#050a13");
    grd.addColorStop(1, "#02060c");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const s of state.stars) {
      const sp = worldToScreen(s.x * 0.4, s.y * 0.4);
      if (sp.x < -4 || sp.y < -4 || sp.x > canvas.width + 4 || sp.y > canvas.height + 4) continue;
      ctx.fillStyle = `rgba(220,230,255,${s.alpha})`;
      ctx.fillRect(sp.x, sp.y, s.size, s.size);
    }

    for (const d of state.dust) {
      const sp = worldToScreen(d.x, d.y);
      if (sp.x < -8 || sp.y < -8 || sp.x > canvas.width + 8 || sp.y > canvas.height + 8) continue;
      ctx.fillStyle = `rgba(255,220,170,${d.alpha})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, d.z * 1.2 * state.camera.zoom, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSunGlow() {
    const sun = state.world.sun;
    const sp = worldToScreen(sun.x, sun.y);
    const r = sun.radius * state.camera.zoom;

    const g1 = ctx.createRadialGradient(sp.x, sp.y, r * 0.2, sp.x, sp.y, r * 5.2);
    g1.addColorStop(0, "rgba(255,211,134,0.9)");
    g1.addColorStop(0.2, "rgba(255,170,90,0.45)");
    g1.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r * 5.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBody(body) {
    const p = worldToScreen(body.x, body.y);
    const r = body.radius * state.camera.zoom;
    if (p.x < -r - 40 || p.y < -r - 40 || p.x > canvas.width + r + 40 || p.y > canvas.height + r + 40) return;

    ctx.fillStyle = body.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();

    const sun = state.world.sun;
    const lx = sun.x - body.x;
    const ly = sun.y - body.y;
    const lang = Math.atan2(ly, lx);

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.clip();

    const gx1 = p.x + Math.cos(lang + Math.PI) * r * 1.2;
    const gy1 = p.y + Math.sin(lang + Math.PI) * r * 1.2;
    const gx2 = p.x + Math.cos(lang) * r * 1.2;
    const gy2 = p.y + Math.sin(lang) * r * 1.2;
    const lg = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
    lg.addColorStop(0, "rgba(4,8,16,0.82)");
    lg.addColorStop(0.55, "rgba(10,16,26,0.2)");
    lg.addColorStop(1, "rgba(255,255,255,0.08)");
    ctx.fillStyle = lg;
    ctx.fillRect(p.x - r - 2, p.y - r - 2, r * 2 + 4, r * 2 + 4);
    ctx.restore();

    if (body.atmosphere > 0) {
      ctx.strokeStyle = "rgba(116,177,255,0.28)";
      ctx.lineWidth = Math.max(1, body.atmosphere * 0.016 * state.camera.zoom);
      ctx.beginPath();
      ctx.arc(p.x, p.y, (body.radius + body.atmosphere * ATMOS_DRAW_SCALE) * state.camera.zoom, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    if (state.camera.zoom > 0.2) {
      for (const n of body.resources) {
        if (n.amount <= 0) continue;
        const nx = body.x + Math.cos(n.angle) * (body.radius + 2);
        const ny = body.y + Math.sin(n.angle) * (body.radius + 2);
        drawCrystalNode(nx, ny, n.angle, n.type);
      }
    }

    if (body.type === "asteroid" && state.camera.zoom > 0.2) {
      const hpR = Math.max(10, r * 0.9);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(p.x - hpR, p.y - r - 10, hpR * 2, 4);
      ctx.fillStyle = "rgba(255,120,120,0.8)";
      ctx.fillRect(p.x - hpR, p.y - r - 10, hpR * 2 * (body.hp / body.hpMax), 4);
    }
  }

  function drawCrystalNode(wx, wy, surfaceAngle, type) {
    const sp = worldToScreen(wx, wy);
    const base = Math.max(4, 14 * state.camera.zoom);
    const height = base * 1.9;
    const c = ITEMS[type]?.color || "#ffffff";

    const nx = Math.cos(surfaceAngle);
    const ny = Math.sin(surfaceAngle);
    const tx = -ny;
    const ty = nx;

    const p1x = sp.x - tx * base * 0.5;
    const p1y = sp.y - ty * base * 0.5;
    const p2x = sp.x + tx * base * 0.5;
    const p2y = sp.y + ty * base * 0.5;
    const tipx = sp.x + nx * height;
    const tipy = sp.y + ny * height;
    const midx = sp.x + nx * height * 0.56;
    const midy = sp.y + ny * height * 0.56;

    ctx.fillStyle = "rgba(5,12,20,0.35)";
    ctx.beginPath();
    ctx.moveTo(p1x + nx * 2, p1y + ny * 2);
    ctx.lineTo(p2x + nx * 2, p2y + ny * 2);
    ctx.lineTo(tipx + nx * 2, tipy + ny * 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(tipx, tipy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(midx, midy);
    ctx.lineTo(tipx, tipy);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(220,245,255,0.22)";
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(tipx, tipy);
    ctx.stroke();
  }

  function drawChunks() {
    for (const c of state.chunks) {
      const p = worldToScreen(c.x, c.y);
      if (p.x < -12 || p.y < -12 || p.x > canvas.width + 12 || p.y > canvas.height + 12) continue;
      const col = ITEMS[c.type]?.color || "#fff";
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.8, 4 * state.camera.zoom), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawProbe() {
    const p = state.probe;
    const s = worldToScreen(p.x, p.y);

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(p.angle);

    if ((state.keys.w || state.keys.s) && p.energy > 0.2) {
      const flameLen = state.keys.w ? 18 : 10;
      const z = state.camera.zoom;
      ctx.fillStyle = "rgba(255,170,95,0.8)";
      ctx.beginPath();
      ctx.moveTo(0, p.radius * z * 1.06 + flameLen * z);
      ctx.lineTo(5 * z, p.radius * z * 0.98);
      ctx.lineTo(-5 * z, p.radius * z * 0.98);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#8ef2ff";
    ctx.beginPath();
    ctx.moveTo(0, -p.radius * state.camera.zoom * 1.2);
    ctx.lineTo(p.radius * state.camera.zoom * 0.72, p.radius * state.camera.zoom);
    ctx.lineTo(-p.radius * state.camera.zoom * 0.72, p.radius * state.camera.zoom);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffd08c";
    ctx.fillRect(-3 * state.camera.zoom, p.radius * state.camera.zoom * 0.75, 6 * state.camera.zoom, 8 * state.camera.zoom);

    if (state.keys.e) {
      ctx.strokeStyle = "rgba(145,255,200,0.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, p.radius * state.camera.zoom + 8 * state.camera.zoom);
      ctx.lineTo(0, p.radius * state.camera.zoom + 30 * state.camera.zoom);
      ctx.stroke();
    }

    ctx.restore();

    if (state.laser.active) {
      ctx.strokeStyle = "rgba(255,90,90,0.85)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      const hit = worldToScreen(state.laser.hitX, state.laser.hitY);
      ctx.lineTo(hit.x, hit.y);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255,190,170,0.3)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(hit.x, hit.y);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  function drawPopups() {
    ctx.font = "12px Segoe UI";
    for (const p of state.popups) {
      const sp = worldToScreen(p.x, p.y);
      if (sp.x < -60 || sp.y < -40 || sp.x > canvas.width + 60 || sp.y > canvas.height + 40) continue;
      const a = Math.max(0, Math.min(1, p.life));
      ctx.fillStyle = `rgba(8,14,24,${0.65 * a})`;
      const w = ctx.measureText(p.text).width + 10;
      ctx.fillRect(sp.x - 4, sp.y - 12, w, 16);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, sp.x, sp.y);
      ctx.globalAlpha = 1;
    }
  }

  function getMiningHints(limit = 8) {
    if (!state.keys.e) return [];
    const p = state.probe;
    const hints = [];
    for (const b of state.world.bodies) {
      for (const n of b.resources) {
        if (n.amount <= 0) continue;
        const nx = b.x + Math.cos(n.angle) * (b.radius + 2);
        const ny = b.y + Math.sin(n.angle) * (b.radius + 2);
        const d = Math.hypot(nx - p.x, ny - p.y);
        if (d > 260) continue;
        hints.push({ x: nx, y: ny, type: n.type, d });
      }
    }
    hints.sort((a, b) => a.d - b.d);
    return hints.slice(0, limit);
  }

  function drawMiningHints() {
    const hints = getMiningHints();
    if (!hints.length) return;

    ctx.font = "12px Segoe UI";
    for (let i = 0; i < hints.length; i += 1) {
      const h = hints[i];
      const sp = worldToScreen(h.x, h.y);
      if (sp.x < -40 || sp.y < -40 || sp.x > canvas.width + 40 || sp.y > canvas.height + 40) continue;
      const name = ITEMS[h.type]?.name || h.type;
      const color = ITEMS[h.type]?.color || "#ffffff";
      const dir = sp.x < canvas.width * 0.5 ? 1 : -1;
      const tx = sp.x + dir * (38 + (i % 2) * 16);
      const ty = sp.y - 18 - (i % 3) * 16;
      const tw = Math.max(28, ctx.measureText(name).width + 10);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = "rgba(5,12,20,0.78)";
      ctx.fillRect(tx + (dir > 0 ? 2 : -tw - 2), ty - 11, tw, 16);
      ctx.fillStyle = color;
      ctx.fillText(name, tx + (dir > 0 ? 7 : -tw + 3), ty + 1);
    }
    ctx.lineWidth = 1;
  }

  function drawStatusBars() {
    const p = state.probe;
    const energyRatio = Math.max(0, Math.min(1, p.energy / p.maxEnergy));
    const hullRatio = Math.max(0, Math.min(1, p.hull / 100));
    const x = 18;
    const y = canvas.height - 68;
    const w = 280;
    const h = 18;

    ctx.fillStyle = "rgba(4,12,20,0.72)";
    ctx.fillRect(x - 8, y - 20, w + 16, 58);
    ctx.strokeStyle = "rgba(95,140,180,0.5)";
    ctx.strokeRect(x - 8, y - 20, w + 16, 58);

    ctx.fillStyle = "rgba(10,18,30,0.95)";
    ctx.fillRect(x, y, w, h);
    const eg = ctx.createLinearGradient(x, y, x + w, y);
    eg.addColorStop(0, "#5dd4ff");
    eg.addColorStop(1, "#74ffcb");
    ctx.fillStyle = eg;
    ctx.fillRect(x, y, w * energyRatio, h);

    ctx.fillStyle = "rgba(10,18,30,0.95)";
    ctx.fillRect(x, y + 24, w, 10);
    ctx.fillStyle = "#ff8f8f";
    ctx.fillRect(x, y + 24, w * hullRatio, 10);

    ctx.fillStyle = "#d9e7f7";
    ctx.font = "12px Segoe UI";
    ctx.fillText(`ENERGY ${p.energy.toFixed(1)} / ${p.maxEnergy}`, x + 8, y + 13);
    ctx.fillText(`HULL ${p.hull.toFixed(1)}%`, x + 8, y + 33);
  }

  function drawHudText() {
    const p = state.probe;
    const n = nearestBody(p.x, p.y);
    const speed = Math.hypot(p.vx, p.vy);
    const objective = computeObjective();

    ui.objective.innerHTML = `<strong>目標:</strong> ${objective}`;
    ui.power.innerHTML = `電力 +${state.power.gain.toFixed(2)} / -${state.power.use.toFixed(2)} ${state.power.shadowed ? "<span class='warn'>影</span>" : "<span class='ok'>日照</span>"}`;
    ui.modeLabel.innerHTML = `近傍: ${n.body.name} 高度 ${n.altitude.toFixed(1)} 速度 ${speed.toFixed(1)}`;
  }

  function computeObjective() {
    if (!state.progress.thruster_mk2) return "鉄/銅を採掘して 推進器 Mk2 をプリント";
    if (!state.progress.laser_cutter) return "小惑星帯へ移動して レーザー切削機 をプリント";
    if (!state.progress.tractor_arm) return "チタンを集めて 収集アーム をプリント";
    if (!state.progress.replicator_core) return "複製コアを完成させる";
    if (state.progress.clones < 8) return `自己複製を進める (${state.progress.clones}/8)`;
    return "自己増殖段階に到達。星系規模の拡大再生産を継続可能";
  }

  function row(k, v) {
    return `<div class='row'><span>${k}</span><span>${v}</span></div>`;
  }

  function updateUI() {
    const p = state.probe;
    ui.playerStats.innerHTML = [
      row("エネルギー", `${p.energy.toFixed(1)} / ${p.maxEnergy}`),
      row("機体健全性", `${p.hull.toFixed(1)}%`),
      row("推力", `${p.thrustPower.toFixed(1)}`),
      row("採掘速度", `${p.mineRate.toFixed(2)} /s`),
      row("稼働個体", `${state.progress.clones}`)
    ].join("");

    const inv = Object.entries(p.inventory)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => row(ITEMS[k]?.name || k, Math.floor(v)))
      .join("");
    ui.inventory.innerHTML = inv || "<div class='muted'>資源なし</div>";

    ui.buildMenu.innerHTML = RECIPES.map((r) => {
      const reqOk = !r.requirement || r.requirement(state);
      const can = canCraft(r);
      const done = !r.repeatable && !!state.progress[r.id];
      const cost = Object.entries(r.cost).map(([k, v]) => `${ITEMS[k].name}:${v}`).join(" ");
      const cls = done ? "ok" : can ? "warn" : "muted";
      return `<button class='btn' data-craft='${r.id}'>
        <div><strong>${r.name}</strong> <span class='${cls}'>${done ? "完了" : can ? "実行可" : reqOk ? "資源不足" : "未解禁"}</span></div>
        <div class='muted'>${r.text}</div>
        <div class='muted'>${cost}</div>
      </button>`;
    }).join("");

    if (state.printer.active) {
      const r = state.printer.active;
      ui.researchPanel.innerHTML = [
        row("稼働中", r.name),
        row("進捗", `${(100 * state.printer.progress / r.time).toFixed(1)}%`),
        row("残り", `${Math.max(0, r.time - state.printer.progress).toFixed(1)} s`)
      ].join("");
    } else {
      ui.researchPanel.innerHTML = [
        row("ドリル", `Lv ${p.upgrades.drill}`),
        row("推進器", `Lv ${p.upgrades.thruster + 1}`),
        row("ソーラー", `Lv ${p.upgrades.solar + 1}`),
        row("レーザー", p.upgrades.laser ? "搭載" : "未搭載"),
        row("収集アーム", p.upgrades.arm ? "搭載" : "未搭載"),
        row("複製コア", p.upgrades.replicator ? "起動" : "停止")
      ].join("");
    }

    ui.log.innerHTML = state.logs.slice(0, 40).map((l) => `<div>${l}</div>`).join("");

    ui.recipes.innerHTML = [
      row("採掘", "機体下部ドリルが鉱脈上で作動"),
      row("レーザー", "小惑星を破砕して高級資源化"),
      row("収集アーム", "散乱資源を自動吸引"),
      row("太陽光", "距離と影で発電量が変化"),
      row("影", "惑星・衛星の食に入ると発電低下"),
      row("音響", "キー入力後にBGM/SFXが有効化")
    ].join("");

    ui.progress.innerHTML = [
      row("鉄採掘量", Math.floor(state.progress.minedIron)),
      row("破砕小惑星", state.progress.asteroidBreaks),
      row("プリント回数", state.progress.crafted),
      row("自己複製数", state.progress.clones),
      row("勝利", state.progress.clones >= 8 ? "達成" : "進行中")
    ].join("");

    ui.savePanel.innerHTML = `
      <div class='row'><span>現在</span><span>${state.save.slots.find((s) => s.id === state.save.currentSlotId)?.name || state.save.currentSlotId}</span></div>
      <button class='btn' data-save-action='save-now'>手動保存</button>
      <button class='btn' data-save-action='new-slot'>新規データ作成</button>
      ${state.save.slots.map((s) => {
        const active = s.id === state.save.currentSlotId ? "selected" : "";
        const ts = s.updatedAt ? new Date(s.updatedAt).toLocaleString("ja-JP") : "-";
        return `<button class='btn ${active}' data-load-slot='${s.id}'><strong>${s.name}</strong><div class='muted'>${ts}</div></button>`;
      }).join("")}
    `;

    ui.debugPanel.innerHTML = `
      ${row("現在G", state.debug.g.toFixed(1))}
      <input id='gSlider' type='range' min='1' max='500' step='1' value='${Math.round(state.debug.g)}' style='width:100%'>
      <div class='row'><span>小さい</span><span>大きい</span></div>
      ${row("反発係数", state.debug.restitution.toFixed(2))}
      <input id='restitutionSlider' type='range' min='0' max='1' step='0.01' value='${state.debug.restitution.toFixed(2)}' style='width:100%'>
      ${row("離陸補助", state.debug.liftAssist.toFixed(1))}
      <input id='liftAssistSlider' type='range' min='0' max='80' step='1' value='${Math.round(state.debug.liftAssist)}' style='width:100%'>
      ${row("接地摩擦", state.debug.groundFriction.toFixed(2))}
      <input id='groundFrictionSlider' type='range' min='0' max='6' step='0.1' value='${state.debug.groundFriction.toFixed(1)}' style='width:100%'>
    `;

    for (const b of document.querySelectorAll("[data-craft]")) {
      b.onclick = () => {
        startCraft(b.dataset.craft);
        updateUI();
      };
    }

    for (const b of document.querySelectorAll("[data-load-slot]")) {
      b.onclick = () => {
        const ok = loadSlot(b.dataset.loadSlot);
        if (ok) {
          applyBalanceHotfix();
          log("セーブを読み込みました");
        } else {
          log("セーブ読み込みに失敗しました");
        }
        updateUI();
      };
    }

    for (const b of document.querySelectorAll("[data-save-action]")) {
      b.onclick = () => {
        const action = b.dataset.saveAction;
        if (action === "save-now") {
          save();
          log("手動保存しました");
          updateUI();
          return;
        }
        if (action === "new-slot") {
          createNewSlot();
        }
      };
    }

    const gSlider = document.getElementById("gSlider");
    if (gSlider) {
      gSlider.oninput = () => {
        state.debug.g = Number(gSlider.value);
        updateUI();
      };
    }
    const restitutionSlider = document.getElementById("restitutionSlider");
    if (restitutionSlider) {
      restitutionSlider.oninput = () => {
        state.debug.restitution = Number(restitutionSlider.value);
        updateUI();
      };
    }
    const liftAssistSlider = document.getElementById("liftAssistSlider");
    if (liftAssistSlider) {
      liftAssistSlider.oninput = () => {
        state.debug.liftAssist = Number(liftAssistSlider.value);
        updateUI();
      };
    }
    const groundFrictionSlider = document.getElementById("groundFrictionSlider");
    if (groundFrictionSlider) {
      groundFrictionSlider.oninput = () => {
        state.debug.groundFriction = Number(groundFrictionSlider.value);
        updateUI();
      };
    }

    drawHudText();
  }

  function render() {
    drawBackground();
    drawSunGlow();

    for (const b of state.world.bodies) {
      drawBody(b);
    }

    drawChunks();
    drawProbe();
    drawPopups();
    drawMiningHints();
    drawStatusBars();

    if (state.progress.clones >= 8) {
      ctx.fillStyle = "rgba(120,255,180,0.9)";
      ctx.font = "700 24px Segoe UI";
      ctx.fillText("Replication Milestone Reached", 24, 40);
    }
  }

  function slotStorageKey(slotId) {
    return `${SAVE_SLOT_PREFIX}${slotId}`;
  }

  function buildSavePayload() {
    return {
      t: state.t,
      probe: state.probe,
      progress: state.progress,
      printer: state.printer,
      bodies: state.world.bodies.map((b) => ({
        id: b.id,
        orbitRadius: b.orbitRadius,
        orbitPeriod: b.orbitPeriod,
        orbitPhase: b.orbitPhase,
        radius: b.radius,
        mass: b.mass,
        hp: b.hp,
        hpMax: b.hpMax,
        resources: b.resources
      })),
      chunks: state.chunks,
      logs: state.logs.slice(0, 50)
    };
  }

  function applySavePayload(d) {
    state.t = d.t || 0;
    state.probe = d.probe || state.probe;
    state.progress = d.progress || state.progress;
    state.printer = d.printer || state.printer;
    state.chunks = d.chunks || [];
    state.logs = d.logs || [];
    if (Array.isArray(d.bodies)) {
      for (const src of d.bodies) {
        const b = state.world.bodies.find((x) => x.id === src.id);
        if (!b) continue;
        b.orbitRadius = src.orbitRadius;
        b.orbitPeriod = src.orbitPeriod;
        b.orbitPhase = src.orbitPhase;
        b.radius = src.radius;
        b.mass = src.mass;
        b.hp = src.hp;
        b.hpMax = src.hpMax;
        b.resources = src.resources;
      }
    }
  }

  function persistSaveIndex() {
    localStorage.setItem(
      SAVE_INDEX_KEY,
      JSON.stringify({
        currentSlotId: state.save.currentSlotId,
        slots: state.save.slots
      })
    );
  }

  function ensureSaveSystem() {
    try {
      const raw = localStorage.getItem(SAVE_INDEX_KEY);
      if (raw) {
        const idx = JSON.parse(raw);
        state.save.currentSlotId = idx.currentSlotId || "slot1";
        state.save.slots = Array.isArray(idx.slots) ? idx.slots : [];
      }
    } catch (_e) {
      state.save.currentSlotId = "slot1";
      state.save.slots = [];
    }

    if (!state.save.slots.length) {
      state.save.slots = [{ id: "slot1", name: "データ 1", updatedAt: Date.now() }];
      state.save.currentSlotId = "slot1";
    }

    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    const slotHasData = localStorage.getItem(slotStorageKey(state.save.currentSlotId));
    if (legacy && !slotHasData) {
      localStorage.setItem(slotStorageKey(state.save.currentSlotId), legacy);
      localStorage.removeItem(LEGACY_SAVE_KEY);
    }

    persistSaveIndex();
  }

  function save() {
    const payload = buildSavePayload();
    localStorage.setItem(slotStorageKey(state.save.currentSlotId), JSON.stringify(payload));
    const slot = state.save.slots.find((s) => s.id === state.save.currentSlotId);
    if (slot) slot.updatedAt = Date.now();
    persistSaveIndex();
  }

  function loadSlot(slotId) {
    const raw = localStorage.getItem(slotStorageKey(slotId));
    if (!raw) return false;
    try {
      resetSessionState();
      const d = JSON.parse(raw);
      applySavePayload(d);
      state.save.currentSlotId = slotId;
      persistSaveIndex();
      return true;
    } catch (_e) {
      return false;
    }
  }

  function createNewSlot() {
    const n = state.save.slots.length + 1;
    const name = (window.prompt("新規セーブ名を入力してください", `データ ${n}`) || `データ ${n}`).trim() || `データ ${n}`;
    const id = `slot${Date.now()}`;
    state.save.slots.push({ id, name, updatedAt: Date.now() });
    state.save.currentSlotId = id;
    resetSessionState();
    applyBalanceHotfix();
    save();
    log(`新規セーブ作成: ${name}`);
    updateUI();
  }

  function applyBalanceHotfix() {
    const gaia = getBody("gaia");
    if (gaia) {
      gaia.mass = Math.min(gaia.mass, 18000 * CELESTIAL_MASS_SCALE);
      gaia.atmosphere = Math.min(gaia.atmosphere, 80 * CELESTIAL_SIZE_SCALE);
    }
    const moon = getBody("selene");
    if (moon) {
      moon.mass = Math.min(moon.mass, 6500 * CELESTIAL_MASS_SCALE);
    }

    const near = nearestBody(state.probe.x, state.probe.y);
    if (near.body && near.body.id === "gaia" && near.altitude < 6) {
      const nx = (state.probe.x - near.body.x) / Math.max(1, Math.hypot(state.probe.x - near.body.x, state.probe.y - near.body.y));
      const ny = (state.probe.y - near.body.y) / Math.max(1, Math.hypot(state.probe.x - near.body.x, state.probe.y - near.body.y));
      state.probe.x = near.body.x + nx * (near.body.radius + 95);
      state.probe.y = near.body.y + ny * (near.body.radius + 95);
      state.probe.vx += nx * 20;
      state.probe.vy += ny * 20;
      log("離陸補助: 旧セーブ互換のため初期高度を補正");
    }
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(640, Math.floor(rect.width));
    const h = Math.max(360, Math.floor(rect.height));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function syncKeyState(key) {
    state.keys[key] = !!state.keyboardKeys[key] || !!state.virtualKeys[key];
  }

  function setKeyboardKey(key, pressed) {
    state.keyboardKeys[key] = pressed;
    syncKeyState(key);
  }

  function setVirtualKey(key, pressed) {
    state.virtualKeys[key] = pressed;
    syncKeyState(key);
  }

  function updateMouseFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    state.mouse.x = ((clientX - rect.left) * canvas.width) / rect.width;
    state.mouse.y = ((clientY - rect.top) * canvas.height) / rect.height;
  }

  function step(ts) {
    resizeCanvas();

    const dt = Math.min(0.033, (ts - state.last) / 1000 || 0.016);
    state.last = ts;
    state.t += dt;

    state.laser.active = false;

    updateBodyOrbits(state.t);
    updateProbe(dt);
    updateChunks(dt);
    updateDust(dt);
    updatePopups(dt);
    updateAudio(dt);
    updateCamera(dt);

    render();

    if (!state._uiTick || ts - state._uiTick > 220) {
      updateUI();
      state._uiTick = ts;
    }

    if (!state._saveTick || ts - state._saveTick > 10000) {
      save();
      state._saveTick = ts;
    }

    requestAnimationFrame(step);
  }

  function attachInputs() {
    window.addEventListener("keydown", (e) => {
      if (!state.audio.initialized) initAudio();
      if (state.audio.ctx && state.audio.ctx.state === "suspended") state.audio.ctx.resume();
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "z", "x", "e", " ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
      }
      setKeyboardKey(k, true);
      if (k === "1") startCraft("thruster_mk2");
      if (k === "2") startCraft("drill_mk2");
      if (k === "3") startCraft("solar_array");
      if (k === "4") startCraft("laser_cutter");
      if (k === "5") startCraft("tractor_arm");
      if (k === "6") startCraft("replicator_core");
      if (k === "7") startCraft("spawn_probe");
    });

    window.addEventListener("keyup", (e) => {
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "z", "x", "e", " ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
      }
      setKeyboardKey(k, false);
    });

    canvas.addEventListener("mousemove", (e) => {
      updateMouseFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener("pointerdown", (e) => {
      if (!state.audio.initialized) initAudio();
      if (state.audio.ctx && state.audio.ctx.state === "suspended") state.audio.ctx.resume();
      if (e.pointerType === "touch") e.preventDefault();
      updateMouseFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") e.preventDefault();
      updateMouseFromClient(e.clientX, e.clientY);
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const dy = Math.sign(e.deltaY);
      state.camera.targetZoom += (dy < 0 ? 0.09 : -0.09);
      state.camera.targetZoom = Math.max(CAMERA_MIN_ZOOM, Math.min(CAMERA_MAX_ZOOM, state.camera.targetZoom));
    }, { passive: false });

    canvas.addEventListener("mousedown", () => {
      if (!state.audio.initialized) initAudio();
      if (state.audio.ctx && state.audio.ctx.state === "suspended") state.audio.ctx.resume();
    });

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    if (ui.mobileControls) {
      const bindHoldButton = (btn, key) => {
        const release = () => setVirtualKey(key, false);
        btn.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          btn.setPointerCapture(e.pointerId);
          if (!state.audio.initialized) initAudio();
          if (state.audio.ctx && state.audio.ctx.state === "suspended") state.audio.ctx.resume();
          setVirtualKey(key, true);
        });
        btn.addEventListener("pointerup", release);
        btn.addEventListener("pointercancel", release);
        btn.addEventListener("lostpointercapture", release);
      };

      for (const btn of ui.mobileControls.querySelectorAll("[data-hold-key]")) {
        const key = btn.dataset.holdKey === "space" ? " " : btn.dataset.holdKey;
        bindHoldButton(btn, key);
      }
    }
  }

  function bootstrap() {
    resetSessionState();
    ensureSaveSystem();
    const loaded = loadSlot(state.save.currentSlotId);
    applyBalanceHotfix();
    if (loaded) log("セーブを読み込みました");
    else {
      log("自己複製機械を起動。WASDで重力圏を航行できます");
      log("最初はドリル採掘(E)のみ。資源を集めて機能を解放してください");
    }
    attachInputs();
    updateUI();
    requestAnimationFrame(step);
  }

  bootstrap();
})();
