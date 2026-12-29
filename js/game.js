(() => {
  "use strict";

  const CONFIG = {
    width: 800,
    height: 600,
    groundY: 490,
    gravity: 980,
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const micrometer = {
    value: 5.0,
    min: 0,
    max: 10,
    keySpeed: 4.5, // units per second when holding Q/E
    thimbleAngle: 0,
    dragging: false,
    dragStartX: 0,
    dragStartValue: 5.0,
    panel: { x: 558, y: 14, w: 228, h: 74 },
    dial: { x: 744, y: 51, r: 24 },
    setValue(v) {
      this.value = Math.max(this.min, Math.min(this.max, v));
      this.thimbleAngle = this.value * Math.PI * 1.25;
    },
    getSteamMultiplier() {
      // Maps 0..10 to 0.35x..1.75x vent steam intensity
      return 0.35 + (this.value / this.max) * 1.4;
    },
  };
  micrometer.setValue(5.0);

  const ROOM_MODES = {
    HIGH_FRICTION: {
      id: "HIGH_FRICTION",
      label: "HIGH-FRICTION",
      friction: 0.78,
      airDrag: 0.985,
      moveAccel: 620,
      maxSpeed: 195,
      color: "#e8a54b",
      overlay: "rgba(232, 165, 75, 0.06)",
    },
    ZERO_FRICTION: {
      id: "ZERO_FRICTION",
      label: "ZERO-FRICTION",
      friction: 0.995,
      airDrag: 0.999,
      moveAccel: 280,
      maxSpeed: 290,
      color: "#52e0f0",
      overlay: "rgba(82, 224, 240, 0.08)",
    },
  };

  const micrometerB = {
    value: 5.0,
    min: 0,
    max: 10,
    keySpeed: 4.5,
    thimbleAngle: 0,
    dragging: false,
    dragStartX: 0,
    dragStartValue: 5.0,
    panel: { x: 558, y: 94, w: 228, h: 66 },
    dial: { x: 744, y: 127, r: 21 },
    setValue(v) {
      this.value = Math.max(this.min, Math.min(this.max, v));
      this.thimbleAngle = this.value * Math.PI * 1.25;
    },
  };
  micrometerB.setValue(5.0);

  const gameState = {
    running: false,
    lastTime: 0,
    elapsed: 0,
    levelTime: 0,
    score: 0,
    visitedSurfaces: new Set(),
    levelComplete: false,
    levelFailed: false,
    failReason: "",
    keys: new Set(),
    roomMode: "HIGH_FRICTION",
    steamParticles: [],
    clouds: [
      { x: 90, y: 85, w: 120, h: 28, speed: 6 },
      { x: 360, y: 65, w: 150, h: 34, speed: 4.5 },
      { x: 640, y: 105, w: 110, h: 24, speed: 5.5 },
    ],
  };

  function switchLevel(index) {
    activeLevelIndex = index % LEVELS.length;
    const lvl = getActiveLevel();
    GEYSER_VENTS = lvl.vents;
    initSteam();
    gameState.levelComplete = false;
    gameState.levelFailed = false;
    gameState.failReason = "";
    gameState.levelTime = 0;
    gameState.visitedSurfaces.clear();
    playerMarble.x = lvl.start.spawnX;
    playerMarble.y = lvl.start.spawnY - playerMarble.radius - 2;
    playerMarble.vx = 0;
    playerMarble.vy = 0;
    playerMarble.angle = 0;
    playerMarble.collision.grounded = false;
    playerMarble.collision.collidingWith = null;
    micrometer.setValue(5.0);
    micrometerB.setValue(5.0);
  }

  function restartLevel() {
    if (activeLevelIndex === 0) {
      gameState.score = 0;
    }
    switchLevel(activeLevelIndex);
  }

  const sfx = {
    ctx: null,
    muted: false,
    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
    },
    tone(freqStart, freqEnd, duration, type = "sine", volume = 0.08) {
      if (this.muted) return;
      this.ensureContext();
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },
    jump() {
      this.tone(240, 520, 0.12, "triangle", 0.09);
    },
    toggleMode() {
      this.tone(480, 640, 0.08, "sine", 0.06);
    },
    win() {
      this.tone(523, 659, 0.16, "triangle", 0.09);
      setTimeout(() => this.tone(659, 784, 0.18, "triangle", 0.09), 110);
      setTimeout(() => this.tone(784, 1046, 0.28, "triangle", 0.1), 230);
    },
    fail() {
      this.tone(260, 95, 0.34, "sawtooth", 0.07);
    },
  };

  function toggleRoomMode() {
    gameState.roomMode =
      gameState.roomMode === "HIGH_FRICTION" ? "ZERO_FRICTION" : "HIGH_FRICTION";
    sfx.toggleMode();
  }

  const playerMarble = {
    // Position
    x: 62,
    y: 446,
    // Size
    radius: 14,
    // Velocity
    vx: 0,
    vy: 0,
    // Rolling state
    angle: 0,
    // Movement tuning
    moveAccel: 520,
    maxSpeed: 210,
    jumpSpeed: 360,
    // Collision properties
    collision: {
      enabled: true,
      grounded: false,
      restitution: 0.25,
      friction: 0.88,
      airDrag: 0.99,
      collidingWith: null,
    },
    getBounds() {
      return {
        left: this.x - this.radius,
        right: this.x + this.radius,
        top: this.y - this.radius,
        bottom: this.y + this.radius,
      };
    },
    reset() {
      this.x = LEVEL_1.start.spawnX;
      this.y = LEVEL_1.start.spawnY - this.radius - 2;
      this.vx = 0;
      this.vy = 0;
      this.angle = 0;
      this.collision.grounded = false;
      this.collision.collidingWith = null;
    },
  };

  const LEVEL_1 = {
    start: { x: 20, y: 460, w: 105, h: 140, spawnX: 62, spawnY: 460 },
    chasmWaterY: 538,
    platforms: [
      { id: "start", type: "rock", x: 20, y: 460, w: 105, h: 140 },
      { id: "island-1", type: "rock", x: 215, y: 448, w: 92, h: 152 },
      { id: "marble-path", type: "marble", x: 398, y: 426, w: 202, h: 24 },
      { id: "destination", type: "goal", x: 685, y: 406, w: 95, h: 194 },
    ],
    bridges: [
      { id: "bridge-1", x: 122, y: 454, baseY: 454, w: 96, h: 10, dir: 1, range: 28, aligned: true },
      { id: "bridge-2", x: 304, y: 437, baseY: 437, w: 98, h: 10, dir: -1, range: 34, aligned: true },
      { id: "bridge-3", x: 597, y: 416, baseY: 416, w: 91, h: 10, dir: 1, range: 30, aligned: true },
    ],
    vents: [
      { x: 170, y: 536, width: 42, intensity: 1.0, cycleTimer: 0.4, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 353, y: 536, width: 48, intensity: 1.25, cycleTimer: 2.8, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 500, y: 536, width: 54, intensity: 1.15, cycleTimer: 4.5, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 643, y: 536, width: 40, intensity: 0.95, cycleTimer: 1.6, stage: "dormant", stageProgress: 0, jetHeight: 0 },
    ],
    destinationBeacon: { x: 734, y: 406 },
  };

  const LEVEL_2 = {
    name: "LEVEL 2 · SPLIT CALDERA",
    start: { x: 18, y: 468, w: 92, h: 132, spawnX: 56, spawnY: 468 },
    chasmWaterY: 540,
    platforms: [
      { id: "l2-start", type: "rock", x: 18, y: 468, w: 92, h: 132 },
      // Upper split lane
      { id: "l2-upper-1", type: "marble", x: 205, y: 342, w: 122, h: 20 },
      { id: "l2-upper-2", type: "marble", x: 432, y: 326, w: 136, h: 20 },
      // Lower split lane
      { id: "l2-lower-1", type: "rock", x: 215, y: 472, w: 100, h: 128 },
      { id: "l2-lower-2", type: "rock", x: 448, y: 464, w: 106, h: 136 },
      // Destination
      { id: "l2-goal", type: "goal", x: 690, y: 392, w: 92, h: 208 },
    ],
    bridges: [
      // Dual bridge target — upper lane
      { id: "l2-bridge-up-1", x: 108, y: 405, baseY: 405, w: 98, h: 10, dir: 1, range: 32, aligned: true },
      { id: "l2-bridge-up-2", x: 326, y: 334, baseY: 334, w: 108, h: 10, dir: -1, range: 34, aligned: true },
      { id: "l2-bridge-up-3", x: 567, y: 358, baseY: 358, w: 125, h: 10, dir: 1, range: 30, aligned: true },
      // Dual bridge target — lower lane
      { id: "l2-bridge-lo-1", x: 108, y: 470, baseY: 470, w: 109, h: 10, dir: -1, range: 26, aligned: true },
      { id: "l2-bridge-lo-2", x: 314, y: 468, baseY: 468, w: 136, h: 10, dir: 1, range: 30, aligned: true },
      { id: "l2-bridge-lo-3", x: 553, y: 428, baseY: 428, w: 139, h: 10, dir: -1, range: 28, aligned: true },
    ],
    vents: [
      { x: 158, y: 538, width: 38, intensity: 1.05, cycleTimer: 0.3, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 266, y: 538, width: 42, intensity: 1.2, cycleTimer: 2.1, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 380, y: 538, width: 46, intensity: 1.3, cycleTimer: 3.9, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 498, y: 538, width: 44, intensity: 1.15, cycleTimer: 1.2, stage: "dormant", stageProgress: 0, jetHeight: 0 },
      { x: 618, y: 538, width: 42, intensity: 1.25, cycleTimer: 3.0, stage: "dormant", stageProgress: 0, jetHeight: 0 },
    ],
    destinationBeacon: { x: 736, y: 392 },
  };

  let activeLevelIndex = 0;
  const LEVELS = [LEVEL_1, LEVEL_2];

  function getActiveLevel() {
    return LEVELS[activeLevelIndex];
  }

  let GEYSER_VENTS = LEVEL_1.vents;

  const TREES = [
    { x: 42, scale: 1.0 },
    { x: 82, scale: 0.78 },
    { x: 112, scale: 0.92 },
    { x: 705, scale: 0.85 },
    { x: 742, scale: 1.08 },
    { x: 778, scale: 0.74 },
  ];

  const ROCKS = [
    { x: 150, y: 492, rx: 18, ry: 9 },
    { x: 315, y: 494, rx: 22, ry: 10 },
    { x: 345, y: 495, rx: 12, ry: 7 },
    { x: 525, y: 493, rx: 20, ry: 9 },
    { x: 675, y: 493, rx: 16, ry: 8 },
  ];

  function setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CONFIG.width * dpr;
    canvas.height = CONFIG.height * dpr;
    canvas.style.width = `${CONFIG.width}px`;
    canvas.style.height = `${CONFIG.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const VENT_STAGES = {
    dormant: 2.4,
    building: 1.4,
    erupting: 2.0,
    subsiding: 1.0,
  };
  const VENT_CYCLE_TOTAL =
    VENT_STAGES.dormant + VENT_STAGES.building + VENT_STAGES.erupting + VENT_STAGES.subsiding;

  function updateMicrometer(dt) {
    // Micrometer A (Upper / Primary bridges)
    if (gameState.keys.has("KeyQ") || gameState.keys.has("BracketLeft") || gameState.keys.has("Minus")) {
      micrometer.setValue(micrometer.value - micrometer.keySpeed * dt);
    }
    if (gameState.keys.has("KeyE") || gameState.keys.has("BracketRight") || gameState.keys.has("Equal")) {
      micrometer.setValue(micrometer.value + micrometer.keySpeed * dt);
    }
    // Micrometer B (Lower / Secondary bridges)
    if (gameState.keys.has("KeyZ")) {
      micrometerB.setValue(micrometerB.value - micrometerB.keySpeed * dt);
    }
    if (gameState.keys.has("KeyC")) {
      micrometerB.setValue(micrometerB.value + micrometerB.keySpeed * dt);
    }
  }

  function getActiveVentStages() {
    if (activeLevelIndex === 1) {
      return { dormant: 1.5, building: 1.0, erupting: 2.3, subsiding: 0.7 };
    }
    return VENT_STAGES;
  }

  function updateVents(dt) {
    const stages = getActiveVentStages();
    const cycleTotal = stages.dormant + stages.building + stages.erupting + stages.subsiding;
    const steamMult = micrometer.getSteamMultiplier();
    for (const vent of GEYSER_VENTS) {
      vent.cycleTimer = (vent.cycleTimer + dt) % cycleTotal;
      const t = vent.cycleTimer;
      const dEnd = stages.dormant;
      const bEnd = dEnd + stages.building;
      const eEnd = bEnd + stages.erupting;
      const maxJet = 210 * vent.intensity * steamMult;

      if (t < dEnd) {
        vent.stage = "dormant";
        vent.stageProgress = t / stages.dormant;
        vent.timeToErupt = bEnd - t;
        vent.pressure = (t / bEnd) * 0.45;
        vent.jetHeight = 0;
      } else if (t < bEnd) {
        vent.stage = "building";
        vent.stageProgress = (t - dEnd) / stages.building;
        vent.timeToErupt = bEnd - t;
        vent.pressure = 0.45 + vent.stageProgress * 0.55;
        vent.jetHeight = vent.stageProgress * 28 * steamMult;
      } else if (t < eEnd) {
        vent.stage = "erupting";
        vent.stageProgress = (t - bEnd) / stages.erupting;
        vent.timeToErupt = 0;
        vent.pressure = 1.0;
        const surge = 0.92 + 0.08 * Math.sin(gameState.elapsed * 22 + vent.x);
        vent.jetHeight = maxJet * surge;
      } else {
        vent.stage = "subsiding";
        vent.stageProgress = (t - eEnd) / stages.subsiding;
        vent.timeToErupt = cycleTotal - t + bEnd;
        vent.pressure = 1 - vent.stageProgress;
        vent.jetHeight = maxJet * (1 - vent.stageProgress);
      }
    }
  }

  function spawnSteamParticle(vent) {
    const isErupting = vent.stage === "erupting";
    const isBuilding = vent.stage === "building";
    const speedMult = isErupting ? 3.2 : isBuilding ? 1.6 : 0.85;
    const alphaBase = isErupting ? 0.36 : isBuilding ? 0.28 : 0.14;

    return {
      x: vent.x + (Math.random() - 0.5) * vent.width * (isErupting ? 0.45 : 0.55),
      y: vent.y - (isErupting ? 18 : 6),
      vx: (Math.random() - 0.5) * (isErupting ? 26 : 14) + 5,
      vy: -(28 + Math.random() * 32) * vent.intensity * speedMult,
      radius: (isErupting ? 9 : 5) + Math.random() * (isErupting ? 12 : 8),
      alpha: alphaBase + Math.random() * 0.16,
      life: 0,
      maxLife: (isErupting ? 1.5 : 2.2) + Math.random() * 1.1,
    };
  }

  function initSteam() {
    gameState.steamParticles = [];
    for (const vent of GEYSER_VENTS) {
      for (let i = 0; i < 8; i++) {
        const p = spawnSteamParticle(vent);
        p.life = Math.random() * p.maxLife;
        p.y += p.vy * p.life * 0.5;
        p.x += p.vx * p.life * 0.5;
        p.radius += p.life * 6;
        gameState.steamParticles.push(p);
      }
    }
  }

  function handleKeyDown(event) {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(event.code)) {
      event.preventDefault();
    }
    if (event.code === "KeyF" && !event.repeat) {
      toggleRoomMode();
    }
    if (event.code === "KeyR" && !event.repeat) {
      restartLevel();
    }
    if (event.code === "Enter" && !event.repeat) {
      if (gameState.levelComplete) {
        switchLevel(activeLevelIndex + 1);
      } else if (gameState.levelFailed) {
        restartLevel();
      }
    }
    if (event.code === "KeyN" && !event.repeat) {
      switchLevel(activeLevelIndex + 1);
    }
    gameState.keys.add(event.code);
  }

  function handleKeyUp(event) {
    gameState.keys.delete(event.code);
  }

  function getCanvasMousePos(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CONFIG.width,
      y: ((event.clientY - rect.top) / rect.height) * CONFIG.height,
    };
  }

  function isPointInPanel(panel, px, py) {
    return px >= panel.x && px <= panel.x + panel.w && py >= panel.y && py <= panel.y + panel.h;
  }

  function handleMouseDown(event) {
    const pos = getCanvasMousePos(event);
    if (isPointInPanel(micrometer.panel, pos.x, pos.y)) {
      micrometer.dragging = true;
      micrometer.dragStartX = pos.x;
      micrometer.dragStartValue = micrometer.value;
    } else if (isPointInPanel(micrometerB.panel, pos.x, pos.y)) {
      micrometerB.dragging = true;
      micrometerB.dragStartX = pos.x;
      micrometerB.dragStartValue = micrometerB.value;
    }
  }

  function handleMouseMove(event) {
    const pos = getCanvasMousePos(event);
    if (micrometer.dragging) {
      micrometer.setValue(micrometer.dragStartValue + (pos.x - micrometer.dragStartX) * 0.055);
    }
    if (micrometerB.dragging) {
      micrometerB.setValue(micrometerB.dragStartValue + (pos.x - micrometerB.dragStartX) * 0.055);
    }
  }

  function handleMouseUp() {
    micrometer.dragging = false;
    micrometerB.dragging = false;
  }

  function handleWheel(event) {
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.25 : -0.25;
    micrometer.setValue(micrometer.value + step);
  }

  function bindEvents() {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    canvas.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    canvas.addEventListener("wheel", handleWheel, { passive: false });
  }

  function getSolidSurfaces() {
    const lvl = getActiveLevel();
    return [...lvl.platforms, ...lvl.bridges];
  }

  function updateMarble(dt) {
    const m = playerMarble;
    const col = m.collision;
    const mode = ROOM_MODES[gameState.roomMode];

    // Sync physics properties from active room mode
    m.moveAccel = mode.moveAccel;
    m.maxSpeed = mode.maxSpeed;
    col.friction = mode.friction;
    col.airDrag = mode.airDrag;

    // Input forces
    if (gameState.keys.has("ArrowLeft") || gameState.keys.has("KeyA")) {
      m.vx -= m.moveAccel * dt;
    }
    if (gameState.keys.has("ArrowRight") || gameState.keys.has("KeyD")) {
      m.vx += m.moveAccel * dt;
    }
    if (
      (gameState.keys.has("ArrowUp") || gameState.keys.has("KeyW") || gameState.keys.has("Space")) &&
      col.grounded
    ) {
      m.vy = -m.jumpSpeed;
      col.grounded = false;
      sfx.jump();
    }

    // Clamp horizontal speed
    if (m.vx > m.maxSpeed) m.vx = m.maxSpeed;
    if (m.vx < -m.maxSpeed) m.vx = -m.maxSpeed;

    // Apply drag/friction
    if (col.grounded) {
      if (
        !gameState.keys.has("ArrowLeft") &&
        !gameState.keys.has("KeyA") &&
        !gameState.keys.has("ArrowRight") &&
        !gameState.keys.has("KeyD")
      ) {
        m.vx *= Math.pow(col.friction, dt * 60);
        if (Math.abs(m.vx) < 2) m.vx = 0;
      }
    } else {
      m.vx *= Math.pow(col.airDrag, dt * 60);
    }

    // Apply gravity
    m.vy += CONFIG.gravity * dt;

    // Integrate position
    const prevBottom = m.y + m.radius;
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    // Update rolling angle from horizontal distance traveled
    m.angle += (m.vx * dt) / m.radius;

    // Canvas horizontal bounds
    if (m.x - m.radius < 0) {
      m.x = m.radius;
      m.vx = -m.vx * col.restitution;
    } else if (m.x + m.radius > CONFIG.width) {
      m.x = CONFIG.width - m.radius;
      m.vx = -m.vx * col.restitution;
    }

    // Surface collision detection & resolution
    col.grounded = false;
    col.collidingWith = null;

    if (col.enabled) {
      const bounds = m.getBounds();
      for (const s of getSolidSurfaces()) {
        const overlapsX = bounds.right > s.x && bounds.left < s.x + s.w;
        // Aligned (calibrated) bridges get a forgiving step-up tolerance so the marble rolls across smoothly
        const stepTolerance = s.aligned ? 14 : 8;
        const landingOnTop = m.vy >= 0 && prevBottom <= s.y + stepTolerance && bounds.bottom >= s.y;

        if (overlapsX && landingOnTop) {
          m.y = s.y - m.radius;
          if (Math.abs(m.vy) > 95) {
            m.vy = -m.vy * col.restitution;
          } else {
            m.vy = 0;
          }
          col.grounded = true;
          col.collidingWith = s.id;
          if (!gameState.visitedSurfaces.has(s.id) && s.id !== "start") {
            gameState.visitedSurfaces.add(s.id);
            gameState.score += s.type === "marble" ? 250 : 150;
          }
          break;
        }
      }
    }

    // Erupting geyser vent updraft pushes the marble upward
    for (const vent of GEYSER_VENTS) {
      if (vent.stage === "erupting" && vent.jetHeight > 20) {
        const halfW = vent.width * 0.65;
        const inX = m.x + m.radius > vent.x - halfW && m.x - m.radius < vent.x + halfW;
        const inY = m.y + m.radius > vent.y - vent.jetHeight && m.y - m.radius < vent.y;
        if (inX && inY) {
          m.vy -= 1250 * micrometer.getSteamMultiplier() * dt;
          col.grounded = false;
        }
      }
    }

    // Check destination beacon win condition
    const lvl = getActiveLevel();
    const d = lvl.destinationBeacon;
    const dist = Math.hypot(m.x - d.x, m.y - (d.y - 26));
    if (dist < 38) {
      gameState.levelComplete = true;
      gameState.score += Math.max(200, Math.round(1000 - gameState.levelTime * 10));
      m.vx = 0;
      m.vy = 0;
      sfx.win();
    }

    // Fail if marble falls into the boiling geothermal chasm water
    if (m.y - m.radius > lvl.chasmWaterY + 12) {
      gameState.levelFailed = true;
      gameState.failReason = "Fell into the boiling geothermal chasm!";
      m.vx = 0;
      m.vy = 0;
      sfx.fail();
    }
  }

  function updateBridges() {
    const deltaA = (micrometer.value - 5.0) / 5.0;
    const deltaB = (micrometerB.value - 5.0) / 5.0;
    for (const b of getActiveLevel().bridges) {
      const useB = b.id.includes("-lo-") || b.id === "bridge-2";
      const deltaNorm = useB ? deltaB : deltaA;
      const targetY = b.baseY - deltaNorm * b.range * b.dir;
      b.y = targetY;
      b.aligned = Math.abs(b.y - b.baseY) <= 5;
    }
  }

  function update(dt) {
    gameState.elapsed += dt;
    updateMicrometer(dt);
    updateBridges();
    updateVents(dt);
    if (!gameState.levelComplete && !gameState.levelFailed) {
      gameState.levelTime += dt;
      updateMarble(dt);
    }

    for (const cloud of gameState.clouds) {
      cloud.x += cloud.speed * dt;
      if (cloud.x - cloud.w > CONFIG.width) {
        cloud.x = -cloud.w;
      }
    }

    for (let i = 0; i < gameState.steamParticles.length; i++) {
      const p = gameState.steamParticles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.radius += 7 * dt;

      if (p.life >= p.maxLife) {
        const vent = GEYSER_VENTS[i % GEYSER_VENTS.length];
        gameState.steamParticles[i] = spawnSteamParticle(vent);
      }
    }
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, CONFIG.groundY);
    sky.addColorStop(0, "#1c334a");
    sky.addColorStop(0.55, "#466e85");
    sky.addColorStop(0.85, "#a8b5a2");
    sky.addColorStop(1, "#dfcaa3");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Low alpine sun glow
    const sunX = 590;
    const sunY = 180;
    const glow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 130);
    glow.addColorStop(0, "rgba(255, 244, 210, 0.95)");
    glow.addColorStop(0.25, "rgba(255, 224, 165, 0.45)");
    glow.addColorStop(1, "rgba(255, 210, 140, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
    ctx.fill();

    // Soft clouds
    ctx.fillStyle = "rgba(240, 244, 245, 0.28)";
    for (const c of gameState.clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.4, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + c.w * 0.22, c.y - 6, c.w * 0.3, c.h * 0.52, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - c.w * 0.22, c.y + 2, c.w * 0.28, c.h * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMountains() {
    // Distant ridge
    ctx.fillStyle = "#3f586b";
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.groundY);
    ctx.lineTo(0, 325);
    ctx.lineTo(95, 245);
    ctx.lineTo(190, 300);
    ctx.lineTo(310, 210);
    ctx.lineTo(445, 295);
    ctx.lineTo(545, 235);
    ctx.lineTo(665, 285);
    ctx.lineTo(750, 225);
    ctx.lineTo(CONFIG.width, 275);
    ctx.lineTo(CONFIG.width, CONFIG.groundY);
    ctx.closePath();
    ctx.fill();

    // Midground foothills
    ctx.fillStyle = "#2f444d";
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.groundY);
    ctx.lineTo(0, 375);
    ctx.quadraticCurveTo(130, 315, 260, 385);
    ctx.quadraticCurveTo(390, 345, 520, 395);
    ctx.quadraticCurveTo(670, 330, CONFIG.width, 380);
    ctx.lineTo(CONFIG.width, CONFIG.groundY);
    ctx.closePath();
    ctx.fill();

    // Warm mineral basin slope behind the ground platform
    const basin = ctx.createLinearGradient(0, 415, 0, CONFIG.groundY);
    basin.addColorStop(0, "#5c6053");
    basin.addColorStop(1, "#7b7862");
    ctx.fillStyle = basin;
    ctx.beginPath();
    ctx.moveTo(0, CONFIG.groundY);
    ctx.lineTo(0, 435);
    ctx.quadraticCurveTo(210, 405, 410, 440);
    ctx.quadraticCurveTo(610, 410, CONFIG.width, 438);
    ctx.lineTo(CONFIG.width, CONFIG.groundY);
    ctx.closePath();
    ctx.fill();
  }

  function drawHotSpringPool() {
    const pool = ctx.createRadialGradient(430, 468, 18, 430, 468, 185);
    pool.addColorStop(0, "#3ee2d8");
    pool.addColorStop(0.55, "#1f8c94");
    pool.addColorStop(1, "#c8b26a");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(430, 470, 175, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle shimmer
    const pulse = 0.25 + 0.1 * Math.sin(gameState.elapsed * 2.2);
    ctx.fillStyle = `rgba(220, 255, 250, ${pulse})`;
    ctx.beginPath();
    ctx.ellipse(410, 468, 65, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTrees() {
    for (const tree of TREES) {
      const h = 76 * tree.scale;
      const w = 36 * tree.scale;
      const baseY = CONFIG.groundY - 4;

      // Trunk
      ctx.fillStyle = "#3c2f27";
      ctx.fillRect(tree.x - 4 * tree.scale, baseY - 14 * tree.scale, 8 * tree.scale, 16 * tree.scale);

      // Foliage tiers
      ctx.fillStyle = "#223b32";
      for (let tier = 0; tier < 3; tier++) {
        const tierY = baseY - (12 + tier * 18) * tree.scale;
        const tierW = w * (1 - tier * 0.2);
        const tierH = h * 0.42;
        ctx.beginPath();
        ctx.moveTo(tree.x, tierY - tierH);
        ctx.lineTo(tree.x - tierW / 2, tierY);
        ctx.lineTo(tree.x + tierW / 2, tierY);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawSteam() {
    for (const p of gameState.steamParticles) {
      const t = p.life / p.maxLife;
      const alpha = p.alpha * Math.sin(t * Math.PI);
      if (alpha <= 0) continue;

      ctx.fillStyle = `rgba(235, 245, 248, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawChasmWater() {
    const waterY = LEVEL_1.chasmWaterY;
    const waterGrad = ctx.createLinearGradient(0, waterY, 0, CONFIG.height);
    waterGrad.addColorStop(0, "#2bc4be");
    waterGrad.addColorStop(0.4, "#156d75");
    waterGrad.addColorStop(1, "#0b2e35");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterY, CONFIG.width, CONFIG.height - waterY);

    // Gentle surface ripples
    const shimmer = 0.22 + 0.08 * Math.sin(gameState.elapsed * 2.4);
    ctx.strokeStyle = `rgba(210, 255, 250, ${shimmer})`;
    ctx.lineWidth = 2;
    for (let x = 140; x < 680; x += 68) {
      const offset = Math.sin(gameState.elapsed * 1.8 + x * 0.05) * 5;
      ctx.beginPath();
      ctx.moveTo(x + offset, waterY + 6);
      ctx.lineTo(x + 28 + offset, waterY + 6);
      ctx.stroke();
    }
  }

  function drawMarblePath(p) {
    // Support pillars down into the basin
    ctx.fillStyle = "#5c574d";
    ctx.fillRect(p.x + 24, p.y + p.h, 16, CONFIG.height - (p.y + p.h));
    ctx.fillRect(p.x + p.w - 40, p.y + p.h, 16, CONFIG.height - (p.y + p.h));

    // Marble slab body
    const marbleGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
    marbleGrad.addColorStop(0, "#f5f2ea");
    marbleGrad.addColorStop(0.65, "#ded9cc");
    marbleGrad.addColorStop(1, "#b8b1a1");
    ctx.fillStyle = marbleGrad;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Subtle marble veining
    ctx.strokeStyle = "rgba(130, 140, 148, 0.28)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(p.x + 18, p.y + 4);
    ctx.lineTo(p.x + 42, p.y + 18);
    ctx.moveTo(p.x + 88, p.y + 3);
    ctx.lineTo(p.x + 122, p.y + 20);
    ctx.moveTo(p.x + 146, p.y + 6);
    ctx.lineTo(p.x + 178, p.y + 19);
    ctx.stroke();

    // Gold/bronze trim along top edge
    ctx.fillStyle = "#d4a84f";
    ctx.fillRect(p.x, p.y, p.w, 4);

    // Label
    ctx.fillStyle = "#8aa0b5";
    ctx.font = "600 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MARBLE PATH", p.x + p.w / 2, p.y - 8);
  }

  function drawRockPlatform(p) {
    const grad = ctx.createLinearGradient(0, p.y, 0, CONFIG.height);
    grad.addColorStop(0, "#554f44");
    grad.addColorStop(0.25, "#3b3732");
    grad.addColorStop(1, "#1c1d20");
    ctx.fillStyle = grad;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Pale mineral sinter top crust
    ctx.fillStyle = "#cbc0a3";
    ctx.fillRect(p.x - 2, p.y - 2, p.w + 4, 7);

    // Sulfur accent on inner edges
    ctx.fillStyle = "rgba(212, 174, 72, 0.5)";
    ctx.fillRect(p.x + 8, p.y - 2, Math.min(34, p.w - 16), 5);
  }

  function drawBridges() {
    for (const b of getActiveLevel().bridges) {
      // Side cables / handrails (glow green when aligned with platforms)
      ctx.strokeStyle = b.aligned ? "#3dd6a3" : "#8b6d4a";
      ctx.lineWidth = b.aligned ? 2.4 : 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 12);
      ctx.lineTo(b.x + b.w, b.y - 12);
      ctx.stroke();

      // Posts
      ctx.fillStyle = "#5c4329";
      ctx.fillRect(b.x + 2, b.y - 14, 4, 18);
      ctx.fillRect(b.x + b.w - 6, b.y - 14, 4, 18);
      ctx.fillRect(b.x + b.w / 2 - 2, b.y - 12, 4, 16);

      // Narrow wooden deck planks
      const plankW = 10;
      const gap = 2;
      for (let px = b.x; px < b.x + b.w; px += plankW + gap) {
        ctx.fillStyle = "#9c7246";
        ctx.fillRect(px, b.y, Math.min(plankW, b.x + b.w - px), b.h);
        ctx.fillStyle = "#6e4e2e";
        ctx.fillRect(px, b.y + b.h - 3, Math.min(plankW, b.x + b.w - px), 3);
      }
    }
  }

  function drawStartMarker() {
    const start = getActiveLevel().start;
    const sx = start.spawnX;
    const sy = start.spawnY - 2;

    // Flag pole
    ctx.fillStyle = "#d9e2ec";
    ctx.fillRect(sx - 18, sy - 42, 3, 42);

    // Pennant flag
    ctx.fillStyle = "#3dd6a3";
    ctx.beginPath();
    ctx.moveTo(sx - 15, sy - 42);
    ctx.lineTo(sx + 10, sy - 33);
    ctx.lineTo(sx - 15, sy - 24);
    ctx.closePath();
    ctx.fill();

    // Label
    ctx.fillStyle = "#9cf2d5";
    ctx.font = "700 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("START", sx, sy - 50);

    // Glowing spawn pad
    ctx.fillStyle = "rgba(61, 214, 163, 0.35)";
    ctx.fillRect(sx - 16, sy - 3, 32, 4);
  }

  function drawDestination() {
    const d = getActiveLevel().destinationBeacon;
    const pulse = 0.65 + 0.35 * Math.sin(gameState.elapsed * 3.0);

    // Archway pillars
    ctx.fillStyle = "#e6dfd0";
    ctx.fillRect(d.x - 24, d.y - 68, 9, 68);
    ctx.fillRect(d.x + 15, d.y - 68, 9, 68);

    // Arch lintel
    ctx.fillStyle = "#d4a84f";
    ctx.fillRect(d.x - 28, d.y - 74, 56, 9);

    // Beacon glow
    const glow = ctx.createRadialGradient(d.x, d.y - 36, 6, d.x, d.y - 36, 42);
    glow.addColorStop(0, `rgba(255, 224, 120, ${0.75 * pulse})`);
    glow.addColorStop(0.5, `rgba(61, 214, 200, ${0.28 * pulse})`);
    glow.addColorStop(1, "rgba(61, 214, 200, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(d.x, d.y - 36, 42, 0, Math.PI * 2);
    ctx.fill();

    // Inner diamond core
    ctx.fillStyle = "#fff1b8";
    ctx.beginPath();
    ctx.moveTo(d.x, d.y - 48);
    ctx.lineTo(d.x + 8, d.y - 36);
    ctx.lineTo(d.x, d.y - 24);
    ctx.lineTo(d.x - 8, d.y - 36);
    ctx.closePath();
    ctx.fill();

    // Label
    ctx.fillStyle = "#ffe596";
    ctx.font = "700 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DESTINATION", d.x, d.y - 84);
  }

  function drawVents() {
    for (const vent of GEYSER_VENTS) {
      const rumble = vent.stage === "building" ? Math.sin(gameState.elapsed * 45 + vent.x) * 1.8 : 0;
      const vx = vent.x + rumble;

      // Pressurized vertical steam column during building / erupting / subsiding
      if (vent.jetHeight > 2) {
        const colW = vent.width * (vent.stage === "erupting" ? 0.58 : 0.36);
        const jetGrad = ctx.createLinearGradient(vx, vent.y - 10, vx, vent.y - 10 - vent.jetHeight);
        jetGrad.addColorStop(0, "rgba(235, 250, 255, 0.78)");
        jetGrad.addColorStop(0.55, "rgba(210, 240, 248, 0.45)");
        jetGrad.addColorStop(1, "rgba(210, 240, 248, 0)");

        ctx.fillStyle = jetGrad;
        ctx.beginPath();
        ctx.moveTo(vx - colW * 0.45, vent.y - 8);
        ctx.lineTo(vx - colW * 0.95, vent.y - 10 - vent.jetHeight);
        ctx.lineTo(vx + colW * 0.95, vent.y - 10 - vent.jetHeight);
        ctx.lineTo(vx + colW * 0.45, vent.y - 8);
        ctx.closePath();
        ctx.fill();
      }

      // Cone mound sitting on chasm floor / water surface
      ctx.fillStyle = "#7a7362";
      ctx.beginPath();
      ctx.moveTo(vx - vent.width * 0.65, vent.y + 4);
      ctx.lineTo(vx - vent.width * 0.28, vent.y - 10);
      ctx.lineTo(vx + vent.width * 0.28, vent.y - 10);
      ctx.lineTo(vx + vent.width * 0.65, vent.y + 4);
      ctx.closePath();
      ctx.fill();

      // Crater rim color reflects eruption stage
      let rimColor = "#172529";
      if (vent.stage === "building") rimColor = "#e89c3a";
      else if (vent.stage === "erupting") rimColor = "#c8f7ff";
      else if (vent.stage === "subsiding") rimColor = "#5eb1bf";

      ctx.fillStyle = rimColor;
      ctx.beginPath();
      ctx.ellipse(vx, vent.y - 9, vent.width * 0.26, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pressure bar beneath each vent
      const barW = 36;
      const barH = 4;
      const bx = vx - barW / 2;
      const by = vent.y + 10;
      ctx.fillStyle = "rgba(14, 19, 24, 0.7)";
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle =
        vent.stage === "erupting"
          ? "#ff5f56"
          : vent.stage === "building"
          ? "#e8a54b"
          : "#3dd6a3";
      ctx.fillRect(bx, by, barW * (vent.pressure || 0), barH);

      // Warning countdown indicator before eruption
      if (vent.stage === "building") {
        const pulse = 0.7 + 0.3 * Math.sin(gameState.elapsed * 16);
        const wy = vent.y - 118;
        ctx.fillStyle = `rgba(232, 165, 75, ${pulse})`;
        ctx.beginPath();
        ctx.moveTo(vx, wy - 14);
        ctx.lineTo(vx - 11, wy + 5);
        ctx.lineTo(vx + 11, wy + 5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = "#161f28";
        ctx.font = "800 10px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", vx, wy - 1);

        ctx.fillStyle = "#ffe596";
        ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
        ctx.fillText(`${vent.timeToErupt.toFixed(1)}s`, vx, wy + 15);
      } else if (vent.stage === "erupting") {
        ctx.fillStyle = "#ff857d";
        ctx.font = "700 9.5px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("BLOCKED", vx, vent.y - 118);
      }
    }
  }

  function drawLevel1() {
    const lvl = getActiveLevel();
    drawChasmWater();
    drawVents();
    drawBridges();

    for (const p of lvl.platforms) {
      if (p.type === "marble") {
        drawMarblePath(p);
      } else {
        drawRockPlatform(p);
      }
    }

    drawStartMarker();
    drawDestination();

    // Minimal HUD level badge
    ctx.fillStyle = "rgba(14, 19, 24, 0.55)";
    ctx.fillRect(14, 14, 122, 28);
    ctx.fillStyle = "#e6edf3";
    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(lvl.name || "LEVEL 1 · BASIN", 22, 28);
  }

  function drawRollingMarble() {
    const m = playerMarble;

    ctx.save();
    ctx.translate(m.x, m.y);

    // Subtle ground contact shadow when grounded
    if (m.collision.grounded) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.beginPath();
      ctx.ellipse(0, m.radius - 1, m.radius * 0.9, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotating marble body
    ctx.save();
    ctx.rotate(m.angle);

    // Base glass/mineral marble sphere gradient
    const sphereGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, m.radius);
    sphereGrad.addColorStop(0, "#ffffff");
    sphereGrad.addColorStop(0.32, "#74d4e8");
    sphereGrad.addColorStop(0.75, "#1f6f8b");
    sphereGrad.addColorStop(1, "#0f2d3c");
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
    ctx.fill();

    // Inner swirl stripe so rolling rotation is clearly visible
    ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius * 0.56, 0.2, Math.PI * 0.95);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 214, 102, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius * 0.56, Math.PI + 0.3, Math.PI * 1.9);
    ctx.stroke();

    ctx.restore();

    // Crisp rim outline
    ctx.strokeStyle = "rgba(220, 245, 255, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, m.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Fixed top-left specular highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.beginPath();
    ctx.ellipse(-m.radius * 0.34, -m.radius * 0.36, 4.2, 2.6, -0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawControlsHint() {
    ctx.fillStyle = "rgba(14, 19, 24, 0.72)";
    ctx.strokeStyle = "#3a4b5c";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(14, CONFIG.height - 38, CONFIG.width - 28, 24, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#c8d6e5";
    ctx.font = "500 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Move: ←/→ or A/D  ·  Jump: Space/↑/W  ·  Micrometer: Q/E, Drag or Scroll  ·  Room Mode: F  ·  Restart: R",
      CONFIG.width / 2,
      CONFIG.height - 26
    );
  }

  function drawMicrometerPanel(mic, title, hint, accent) {
    const p = mic.panel;
    const d = mic.dial;
    const norm = (mic.value - mic.min) / (mic.max - mic.min);

    ctx.fillStyle = "rgba(14, 19, 24, 0.78)";
    ctx.strokeStyle = mic.dragging ? accent : "#485b6e";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#9cb0c4";
    ctx.font = "700 10px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, p.x + 12, p.y + 15);

    ctx.fillStyle = "#ffe596";
    ctx.font = "700 13px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${mic.value.toFixed(1)}`, p.x + 148, p.y + 15);

    const barX = p.x + 14;
    const barY = p.y + 37;
    const barW = 132;
    ctx.fillStyle = "#2b3640";
    ctx.fillRect(barX, barY - 5, barW, 10);

    ctx.strokeStyle = "#c8d6e5";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(barX, barY);
    ctx.lineTo(barX + barW, barY);
    ctx.stroke();

    for (let i = 0; i <= 10; i++) {
      const tx = barX + (i / 10) * barW;
      ctx.beginPath();
      ctx.moveTo(tx, barY - (i % 2 === 0 ? 5 : 2.5));
      ctx.lineTo(tx, barY + (i % 2 === 0 ? 5 : 2.5));
      ctx.stroke();
    }

    const indicatorX = barX + norm * barW;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(indicatorX, barY - 9);
    ctx.lineTo(indicatorX - 4, barY - 15);
    ctx.lineTo(indicatorX + 4, barY - 15);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#7c90a3";
    ctx.font = "500 9.5px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(hint, p.x + 14, p.y + p.h - 11);

    ctx.save();
    ctx.translate(d.x, d.y);
    const bezelGrad = ctx.createRadialGradient(-5, -5, 4, 0, 0, d.r);
    bezelGrad.addColorStop(0, "#687b8c");
    bezelGrad.addColorStop(0.7, "#364450");
    bezelGrad.addColorStop(1, "#1b242c");
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.arc(0, 0, d.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = mic.dragging ? accent : "#8aa0b5";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.save();
    ctx.rotate(mic.thimbleAngle);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = i === 0 ? "#ffe596" : "rgba(220, 232, 245, 0.55)";
      ctx.lineWidth = i === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (d.r - 7), Math.sin(a) * (d.r - 7));
      ctx.lineTo(Math.cos(a) * (d.r - 2), Math.sin(a) * (d.r - 2));
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = "#161f28";
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawMicrometer() {
    drawMicrometerPanel(micrometer, "MIC A · UPPER", "Q/E · Drag · Scroll", "#3dd6a3");
    drawMicrometerPanel(micrometerB, "MIC B · LOWER", "Z/C · Drag", "#52e0f0");
  }

  function drawRoomStatusBadge() {
    const mode = ROOM_MODES[gameState.roomMode];

    // Subtle atmospheric tint across the room
    ctx.fillStyle = mode.overlay;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Score & Timer panel (below LEVEL 1 badge)
    ctx.fillStyle = "rgba(14, 19, 24, 0.72)";
    ctx.strokeStyle = "#3a4b5c";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(14, 48, 174, 26, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffe596";
    ctx.font = "700 11px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`SCORE ${String(gameState.score).padStart(4, "0")}`, 24, 61);

    ctx.fillStyle = "#9cb0c4";
    ctx.textAlign = "right";
    ctx.fillText(`${gameState.levelTime.toFixed(1)}s`, 178, 61);

    // Room status badge next to Level badge
    ctx.fillStyle = "rgba(14, 19, 24, 0.72)";
    ctx.strokeStyle = mode.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(140, 14, 174, 28, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = mode.color;
    ctx.beginPath();
    ctx.arc(154, 28, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e6edf3";
    ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`${mode.label}  [F]`, 166, 28);

    // Calibration status badge
    const bridges = getActiveLevel().bridges;
    const alignedCount = bridges.filter((b) => b.aligned).length;
    const totalBridges = bridges.length;
    const isCalibrated = alignedCount === totalBridges;
    const calColor = isCalibrated ? "#3dd6a3" : "#e8a54b";

    ctx.fillStyle = "rgba(14, 19, 24, 0.72)";
    ctx.strokeStyle = calColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(196, 48, 178, 26, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = calColor;
    ctx.font = "700 10.5px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      isCalibrated ? `CALIBRATED (${alignedCount}/${totalBridges}) ✓` : `ALIGN BRIDGES (${alignedCount}/${totalBridges})`,
      208,
      61
    );
  }

  function drawLevelCompleteOverlay() {
    if (!gameState.levelComplete && !gameState.levelFailed) return;

    const won = gameState.levelComplete;
    const lvlNum = activeLevelIndex + 1;
    const accent = won ? "#3dd6a3" : "#ff5f56";
    const title = won ? `LEVEL ${lvlNum} COMPLETE!` : `LEVEL ${lvlNum} FAILED`;

    ctx.fillStyle = "rgba(10, 15, 20, 0.74)";
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.fillStyle = "#16202a";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(CONFIG.width / 2 - 180, CONFIG.height / 2 - 86, 360, 172, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, CONFIG.width / 2, CONFIG.height / 2 - 40);

    ctx.fillStyle = "#e6edf3";
    ctx.font = "500 14px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(
      won
        ? `Score: ${gameState.score}  ·  Time: ${gameState.levelTime.toFixed(1)}s`
        : gameState.failReason,
      CONFIG.width / 2,
      CONFIG.height / 2 + 4
    );

    if (!won) {
      ctx.fillStyle = "#ffe596";
      ctx.font = "500 12.5px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(`Score: ${gameState.score}`, CONFIG.width / 2, CONFIG.height / 2 + 28);
    }

    ctx.fillStyle = "#9cb0c4";
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    const prompt = won
      ? activeLevelIndex === 0
        ? "Press Enter for Level 2  ·  R to restart"
        : "Press Enter to replay Level 1  ·  R to restart"
      : "Press R or Enter to restart";
    ctx.fillText(prompt, CONFIG.width / 2, CONFIG.height / 2 + 56);
  }

  function render() {
    drawSky();
    drawMountains();
    drawHotSpringPool();
    drawTrees();
    drawSteam();
    drawLevel1();
    drawRollingMarble();
    drawControlsHint();
    drawRoomStatusBadge();
    drawMicrometer();
    drawLevelCompleteOverlay();
  }

  function gameLoop(timestamp) {
    if (!gameState.running) return;

    const dt = Math.min((timestamp - gameState.lastTime) / 1000, 0.05);
    gameState.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  function init() {
    setupCanvas();
    initSteam();
    bindEvents();
    gameState.running = true;
    gameState.lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }

  init();
})();
