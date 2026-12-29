(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("start-btn");
  const overlay = document.getElementById("overlay");
  const goalEl = document.getElementById("goal-val");
  const scoreEl = document.getElementById("score-val");
  const timeEl = document.getElementById("time-val");
  const tideEl = document.getElementById("tide-val");
  const statusEl = document.getElementById("status-msg");

  const W = canvas.width;
  const H = canvas.height;

  // Web Audio API synthesizer for mallet-pitch chimes & dampened thuds
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playMalletChime(level, dampened) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    if (dampened) {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else {
      // Pentatonic-inspired pitch mapped to vessel water level (0..1)
      const baseFreq = 220 + level * 440;
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    }

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  function playResonateChord(count) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const freqs = [261.63, 329.63, 392.0, 523.25];
    for (let i = 0; i < Math.min(count, 4); i++) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.04);
      gain.gain.setValueAtTime(0.14, now + i * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.45);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.04);
      osc.stop(now + i * 0.04 + 0.46);
    }
  }

  // Game state
  const state = {
    running: false,
    gameOver: false,
    completed: false,
    goalTarget: 2,
    goalProgress: 0,
    score: 0,
    combo: 1,
    seals: 3,
    time: 0,
    tidePhase: 0, // 0..2*PI: sin > 0 => FLOOD, sin < 0 => EBB
    tideDir: 1,   // +1 FLOOD, -1 EBB
    beatTimer: 0,
    beatInterval: 0.65, // seconds per beat
    beatIndex: 0,
    dampenerActive: false, // Later hazards (off-beat dampeners) kept inactive in intro
    showFirstHint: true,
    vessels: [],
    ripples: [],
    particles: [],
    lastTimestamp: 0,
    rafId: null
  };

  function createVessels() {
    // Two-node clepsydra introductory layout with explicit position, shape, state, and resetValue
    const defs = [
      { x: 320, y: 270, width: 96, height: 180, level: 0.28, target: 0.68 },
      { x: 640, y: 270, width: 96, height: 180, level: 0.62, target: 0.34 }
    ];
    return defs.map((def, idx) => ({
      id: idx,
      position: { x: def.x, y: def.y },
      shape: { width: def.width, height: def.height },
      x: def.x,
      y: def.y,
      width: def.width,
      height: def.height,
      level: def.level,
      target: def.target,
      gateOpen: false,
      uiState: "idle", // "idle" | "selected" | "completed"
      resetValue: {
        level: def.level,
        target: def.target,
        gateOpen: false,
        uiState: "idle"
      },
      malletAnim: 0,
      dampenedFlash: 0,
      matched: false
    }));
  }

  function randomTarget() {
    return 0.2 + Math.random() * 0.65;
  }

  function resetGame() {
    state.running = true;
    state.gameOver = false;
    state.completed = false;
    state.goalProgress = 0;
    state.score = 0;
    state.combo = 1;
    state.seals = 3;
    state.time = 0;
    state.tidePhase = 0;
    state.tideDir = 1;
    state.beatTimer = 0;
    state.beatIndex = 0;
    state.dampenerActive = false;
    state.showFirstHint = true;
    state.vessels = createVessels();
    for (const v of state.vessels) {
      v.level = v.resetValue.level;
      v.target = v.resetValue.target;
      v.gateOpen = v.resetValue.gateOpen;
      v.uiState = v.resetValue.uiState;
    }
    state.ripples = [];
    state.particles = [];
    updateHUD();
    setStatus("Tide is FLOODING. Open gates on-beat to match target rings!");
  }

  function setStatus(msg) {
    statusEl.textContent = msg;
  }

  function updateHUD() {
    if (state.completed || state.gameOver) return;
    if (goalEl) goalEl.textContent = `${state.goalProgress} / ${state.goalTarget}`;
    scoreEl.textContent = String(state.score);
    if (timeEl) timeEl.textContent = `${state.time.toFixed(1)}s`;
    if (state.tideDir > 0) {
      tideEl.textContent = "FLOOD ▲";
      tideEl.className = "hud-value tide-flood";
    } else {
      tideEl.textContent = "EBB ▼";
      tideEl.className = "hud-value tide-ebb";
    }
  }

  function spawnRipple(x, y, color) {
    state.ripples.push({ x, y, r: 14, maxR: 110, alpha: 0.9, color });
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 50 + Math.random() * 90;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.5 + Math.random() * 0.3,
        maxLife: 0.8,
        color
      });
    }
  }

  function toggleGate(index) {
    if (!state.running || state.gameOver) return;
    const v = state.vessels[index];
    if (!v) return;

    v.malletAnim = 1.0;

    if (state.dampenerActive) {
      // Off-beat acoustic dampener penalty!
      v.dampenedFlash = 1.0;
      state.combo = 1;
      state.seals = Math.max(0, state.seals - 1);
      playMalletChime(v.level, true);
      spawnRipple(v.x, v.y, "#e85d75");
      setStatus("DAMPENED! Avoid adjusting gates during off-beat dampener pulses.");
      if (state.seals <= 0) {
        triggerGameOver();
      }
      updateHUD();
      return;
    }

    v.gateOpen = !v.gateOpen;
    v.uiState = v.gateOpen ? "selected" : "idle";
    state.showFirstHint = false;
    playMalletChime(v.level, false);
    spawnRipple(v.x, v.y, v.gateOpen ? "#3ad1c8" : "#f0b354");
    setStatus(
      `Vessel ${index + 1} gate ${v.gateOpen ? "OPENED" : "CLOSED"} — ${
        state.tideDir > 0 ? "Flooding" : "Ebbing"
      }.`
    );
  }

  function resonateMatched() {
    if (!state.running || state.gameOver) return;
    if (state.dampenerActive) {
      state.combo = 1;
      state.seals = Math.max(0, state.seals - 1);
      playMalletChime(0.2, true);
      setStatus("DAMPENED RESONANCE! Wait for the off-beat dampener to clear.");
      if (state.seals <= 0) triggerGameOver();
      updateHUD();
      return;
    }

    let matchedCount = 0;
    for (const v of state.vessels) {
      if (Math.abs(v.level - v.target) <= 0.075) {
        matchedCount++;
        v.gateOpen = false;
        v.uiState = "completed";
        v.malletAnim = 1.0;
        v.target = randomTarget();
        spawnParticles(v.x, v.y - v.height * 0.2, "#f0b354", 12);
      }
    }

    if (matchedCount > 0) {
      const gained = matchedCount * 100 * state.combo;
      state.score += gained;
      state.combo = Math.min(8, state.combo + matchedCount);
      state.goalProgress = Math.min(state.goalTarget, state.goalProgress + matchedCount);
      playResonateChord(matchedCount);
      setStatus(`RESONANCE! +${gained} pts (${matchedCount} vessel${matchedCount > 1 ? "s" : ""} matched).`);
      updateHUD();
      if (state.goalProgress >= state.goalTarget) {
        state.completed = true;
        state.running = false;
        setStatus(`LEVEL 1 COMPLETE! Score ${state.score} in ${state.time.toFixed(1)}s.`);
      }
    } else {
      state.combo = 1;
      setStatus("No vessels within target ring yet. Adjust gates to match!");
    }
    updateHUD();
  }

  function triggerGameOver() {
    state.running = false;
    state.gameOver = true;
    overlay.classList.remove("hidden");
    overlay.querySelector("h1").innerHTML = "PERFORMANCE<br />CONCLUDED";
    overlay.querySelector(".subtitle").innerHTML =
      `Final Score: <strong>${state.score}</strong>. The amphitheatre's acoustic seals were exhausted by off-beat dampeners.`;
    startBtn.textContent = "PLAY AGAIN";
    setStatus("Game Over. Press PLAY AGAIN to restart.");
  }

  function update(dt) {
    if (!state.running || state.gameOver || state.completed) return;

    state.time += dt;
    if (timeEl) timeEl.textContent = `${state.time.toFixed(1)}s`;

    // Tide oscillation between FLOOD (+1) and EBB (-1)
    state.tidePhase += dt * 0.45;
    const prevDir = state.tideDir;
    state.tideDir = Math.sin(state.tidePhase) >= 0 ? 1 : -1;
    if (state.tideDir !== prevDir) {
      updateHUD();
      setStatus(
        state.tideDir > 0
          ? "Tide reversed to FLOOD ▲ — open gates to fill vessels!"
          : "Tide reversed to EBB ▼ — open gates to drain vessels!"
      );
    }

    // Beat timer (off-beat dampeners remain inactive in this introductory layout)
    state.beatTimer += dt;
    if (state.beatTimer >= state.beatInterval) {
      state.beatTimer -= state.beatInterval;
      state.beatIndex = (state.beatIndex + 1) % 4;
    }
    state.dampenerActive = false;

    // Update vessels
    const flowRate = 0.24;
    for (const v of state.vessels) {
      if (v.gateOpen) {
        v.level += state.tideDir * flowRate * dt;
        v.level = Math.max(0.02, Math.min(0.98, v.level));
      }
      v.matched = Math.abs(v.level - v.target) <= 0.075;
      if (v.malletAnim > 0) v.malletAnim = Math.max(0, v.malletAnim - dt * 4.5);
      if (v.dampenedFlash > 0) v.dampenedFlash = Math.max(0, v.dampenedFlash - dt * 2.5);
    }

    // Update ripples
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const r = state.ripples[i];
      r.r += dt * 160;
      r.alpha -= dt * 1.4;
      if (r.alpha <= 0) state.ripples.splice(i, 1);
    }

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    // Low-contrast amphitheatre background (separated from usable foreground objects)
    const cx = W / 2;
    const cy = H * 0.85;
    for (let i = 4; i >= 1; i--) {
      ctx.beginPath();
      ctx.arc(cx, cy, i * 135, Math.PI, Math.PI * 2);
      ctx.strokeStyle = "rgba(38, 52, 74, 0.32)";
      ctx.lineWidth = 22;
      ctx.stroke();
    }

    // Subtle marimba-bar silhouettes in the upper arch
    for (let b = 0; b < 7; b++) {
      const bw = 28;
      const bh = 46 - b * 4;
      const bx = cx - 126 + b * 38;
      const by = 42;
      ctx.fillStyle = "rgba(34, 46, 66, 0.45)";
      ctx.fillRect(bx, by, bw, bh);
    }

    // Water-drip siphon bridge connecting the two clepsydra nodes
    ctx.strokeStyle = "rgba(58, 209, 200, 0.28)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(320, 145);
    ctx.lineTo(640, 145);
    ctx.stroke();

    // Dampener acoustic pulse ring
    if (state.dampenerActive) {
      ctx.save();
      ctx.fillStyle = "rgba(232, 93, 117, 0.10)";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "rgba(232, 93, 117, 0.65)";
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, W - 20, H - 20);
      ctx.fillStyle = "#e85d75";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("OFF-BEAT ACOUSTIC DAMPENER — HOLD!", cx, 36);
      ctx.restore();
    }

    // Tide channel bar at bottom
    const barW = 540;
    const barX = cx - barW / 2;
    const barY = H - 56;
    ctx.fillStyle = "#141d2c";
    ctx.fillRect(barX, barY, barW, 18);
    const tideNorm = (Math.sin(state.tidePhase) + 1) / 2;
    ctx.fillStyle = state.tideDir > 0 ? "#3ad1c8" : "#f39c6b";
    ctx.fillRect(barX, barY, barW * tideNorm, 18);
    ctx.strokeStyle = "#2e3d57";
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barW, 18);

    ctx.fillStyle = "#8b9bb4";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      state.tideDir > 0 ? "TIDE CURRENT: FLOOD (RISING)" : "TIDE CURRENT: EBB (DRAINING)",
      cx,
      barY - 8
    );

    // Beat metronome dots
    for (let i = 0; i < 4; i++) {
      const bx = cx - 45 + i * 30;
      const by = 64;
      ctx.beginPath();
      ctx.arc(bx, by, i === state.beatIndex ? 8 : 5, 0, Math.PI * 2);
      if (i === 1 || i === 3) {
        ctx.fillStyle = i === state.beatIndex && state.dampenerActive ? "#e85d75" : "#4b2633";
      } else {
        ctx.fillStyle = i === state.beatIndex ? "#3ad1c8" : "#1f3240";
      }
      ctx.fill();
    }

    // Ripples
    for (const r of state.ripples) {
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Clepsydra vessels
    for (const v of state.vessels) {
      const left = v.x - v.width / 2;
      const top = v.y - v.height / 2;

      // Vessel body
      ctx.fillStyle = "#101724";
      ctx.fillRect(left, top, v.width, v.height);

      // Water fill
      const fillH = v.height * v.level;
      const fillY = top + v.height - fillH;
      ctx.fillStyle = v.matched ? "rgba(240, 179, 84, 0.72)" : "rgba(58, 209, 200, 0.65)";
      ctx.fillRect(left + 3, fillY, v.width - 6, fillH);

      // Target level band & fill line label
      const targetY = top + v.height * (1 - v.target);
      ctx.strokeStyle = v.matched ? "#ffe08a" : "#f0b354";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(left - 8, targetY);
      ctx.lineTo(left + v.width + 8, targetY);
      ctx.stroke();

      ctx.fillStyle = "#c5d1e3";
      ctx.font = "11px Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${Math.round(v.level * 100)}%`, left + 6, top + v.height - 8);

      // Vessel frame — distinct idle, selected, and completed states
      if (v.dampenedFlash > 0) {
        ctx.strokeStyle = "#e85d75";
      } else if (v.uiState === "completed") {
        ctx.strokeStyle = "#f0b354";
      } else if (v.uiState === "selected") {
        ctx.strokeStyle = "#3ad1c8";
      } else {
        ctx.strokeStyle = "#3a4c6b";
      }
      ctx.lineWidth = v.uiState === "idle" ? 3 : 4;
      ctx.strokeRect(left, top, v.width, v.height);

      if (v.uiState === "completed") {
        ctx.fillStyle = "#f0b354";
        ctx.font = "bold 16px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("✓", v.x, top + 22);
      }

      // Gate valve indicator at bottom
      ctx.fillStyle = v.gateOpen ? "#3ad1c8" : "#273349";
      ctx.fillRect(v.x - 18, top + v.height + 6, 36, 10);

      // Mallet striker
      const malletAngle = -0.35 + v.malletAnim * 0.45;
      ctx.save();
      ctx.translate(left - 18, v.y - 20);
      ctx.rotate(malletAngle);
      ctx.fillStyle = "#c98b3c";
      ctx.fillRect(0, -3, 28, 6);
      ctx.beginPath();
      ctx.arc(28, 0, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#f0b354";
      ctx.fill();
      ctx.restore();

      // Key label
      ctx.fillStyle = "#e8eef7";
      ctx.font = "bold 14px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`[${v.id + 1}]`, v.x, top - 14);
    }

    // First-interaction hint (removed after first successful gate toggle)
    if (state.running && state.showFirstHint && state.vessels.length > 0) {
      const first = state.vessels[0];
      ctx.save();
      ctx.fillStyle = "rgba(240, 179, 84, 0.95)";
      ctx.font = "bold 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Click or press [1] to open gate", first.x, first.y - first.height / 2 - 36);
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Single requestAnimationFrame loop
  function gameLoop(timestamp) {
    if (!state.lastTimestamp) state.lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTimestamp) / 1000);
    state.lastTimestamp = timestamp;

    update(dt);
    render();

    state.rafId = requestAnimationFrame(gameLoop);
  }

  // Input handlers
  startBtn.addEventListener("click", () => {
    ensureAudio();
    overlay.classList.add("hidden");
    resetGame();
  });

  // Held-input tracking (cleared on window blur)
  const heldKeys = new Set();

  window.addEventListener("blur", () => {
    heldKeys.clear();
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    heldKeys.add(e.code);
    if (e.key === "1" || e.key === "2") {
      toggleGate(Number(e.key) - 1);
    } else if (e.code === "Space") {
      e.preventDefault();
      resonateMatched();
    }
  });

  window.addEventListener("keyup", (e) => {
    heldKeys.delete(e.code);
  });

  function mapPointerToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width;
    const scaleY = H / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  canvas.addEventListener("click", (e) => {
    if (!state.running || state.gameOver) return;
    const { x: mx, y: my } = mapPointerToCanvas(e.clientX, e.clientY);

    for (const v of state.vessels) {
      if (
        mx >= v.x - v.width / 2 - 15 &&
        mx <= v.x + v.width / 2 + 15 &&
        my >= v.y - v.height / 2 - 20 &&
        my <= v.y + v.height / 2 + 25
      ) {
        toggleGate(v.id);
        break;
      }
    }
  });

  // Initialize vessels for title screen preview and start single rAF loop
  state.vessels = createVessels();
  state.rafId = requestAnimationFrame(gameLoop);
})();
