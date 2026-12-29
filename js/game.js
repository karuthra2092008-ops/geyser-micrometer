(() => {
  "use strict";

  const CONFIG = {
    width: 800,
    height: 600,
    backgroundColor: "#161f28",
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const gameState = {
    running: false,
    lastTime: 0,
    elapsed: 0,
    keys: new Set(),
  };

  function setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CONFIG.width * dpr;
    canvas.height = CONFIG.height * dpr;
    canvas.style.width = `${CONFIG.width}px`;
    canvas.style.height = `${CONFIG.height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
  }

  function render() {
    // Clear canvas
    ctx.fillStyle = CONFIG.backgroundColor;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    // Subtle center guide
    ctx.strokeStyle = "rgba(130, 170, 210, 0.15)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(CONFIG.width / 2, 0);
    ctx.lineTo(CONFIG.width / 2, CONFIG.height);
    ctx.moveTo(0, CONFIG.height / 2);
    ctx.lineTo(CONFIG.width, CONFIG.height / 2);
    ctx.stroke();

    // Title / ready message
    ctx.fillStyle = "#e6edf3";
    ctx.font = "600 28px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Geyser Micrometer", CONFIG.width / 2, CONFIG.height / 2 - 16);

    ctx.fillStyle = "#8aa0b5";
    ctx.font = "16px system-ui, -apple-system, sans-serif";
    ctx.fillText("Game environment initialized", CONFIG.width / 2, CONFIG.height / 2 + 20);
  }

  function gameLoop(timestamp) {
    if (!gameState.running) return;

    const dt = (timestamp - gameState.lastTime) / 1000;
    gameState.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  function init() {
    setupCanvas();
    bindEvents();
    gameState.running = true;
    gameState.lastTime = performance.now();
    requestAnimationFrame(gameLoop);
  }

  init();
})();
