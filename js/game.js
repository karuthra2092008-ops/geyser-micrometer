(() => {
  "use strict";

  const CONFIG = {
    width: 800,
    height: 600,
    groundY: 490,
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const gameState = {
    running: false,
    lastTime: 0,
    elapsed: 0,
    keys: new Set(),
    steamParticles: [],
    clouds: [
      { x: 90, y: 85, w: 120, h: 28, speed: 6 },
      { x: 360, y: 65, w: 150, h: 34, speed: 4.5 },
      { x: 640, y: 105, w: 110, h: 24, speed: 5.5 },
    ],
  };

  const GEYSER_VENTS = [
    { x: 220, width: 42, intensity: 0.9 },
    { x: 430, width: 64, intensity: 1.4 },
    { x: 625, width: 34, intensity: 0.7 },
  ];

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

  function spawnSteamParticle(vent) {
    return {
      x: vent.x + (Math.random() - 0.5) * vent.width * 0.55,
      y: CONFIG.groundY - 4,
      vx: (Math.random() - 0.5) * 14 + 6,
      vy: -(24 + Math.random() * 28) * vent.intensity,
      radius: 6 + Math.random() * 9,
      alpha: 0.22 + Math.random() * 0.22,
      life: 0,
      maxLife: 2.2 + Math.random() * 1.8,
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
    gameState.keys.add(event.code);
  }

  function handleKeyUp(event) {
    gameState.keys.delete(event.code);
  }

  function bindEvents() {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
  }

  function update(dt) {
    gameState.elapsed += dt;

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

  function drawGroundPlatform() {
    const y = CONFIG.groundY;

    // Deep basalt ground layer
    const groundGrad = ctx.createLinearGradient(0, y, 0, CONFIG.height);
    groundGrad.addColorStop(0, "#4f4a40");
    groundGrad.addColorStop(0.22, "#393632");
    groundGrad.addColorStop(1, "#1e1f22");
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, y, CONFIG.width, CONFIG.height - y);

    // Pale mineral sinter crust along top edge
    ctx.fillStyle = "#c9bfa2";
    ctx.fillRect(0, y - 3, CONFIG.width, 7);

    // Sulfur / ochre accent streaks
    ctx.fillStyle = "rgba(212, 174, 72, 0.55)";
    ctx.fillRect(185, y - 3, 72, 6);
    ctx.fillRect(380, y - 3, 104, 6);
    ctx.fillRect(600, y - 3, 52, 6);

    // Geyser vents embedded in platform
    for (const vent of GEYSER_VENTS) {
      // Cone mound
      ctx.fillStyle = "#8a816e";
      ctx.beginPath();
      ctx.moveTo(vent.x - vent.width * 0.65, y);
      ctx.lineTo(vent.x - vent.width * 0.28, y - 10);
      ctx.lineTo(vent.x + vent.width * 0.28, y - 10);
      ctx.lineTo(vent.x + vent.width * 0.65, y);
      ctx.closePath();
      ctx.fill();

      // Dark crater rim
      ctx.fillStyle = "#1b282c";
      ctx.beginPath();
      ctx.ellipse(vent.x, y - 9, vent.width * 0.26, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Scattered foreground rocks
    for (const r of ROCKS) {
      ctx.fillStyle = "#5c574d";
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.rx, r.ry, 0, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
    }
  }

  function render() {
    drawSky();
    drawMountains();
    drawHotSpringPool();
    drawTrees();
    drawSteam();
    drawGroundPlatform();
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
