(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("start-btn");
  const overlay = document.getElementById("overlay");
  const lvlEl = document.getElementById("lvl-val");
  const goalEl = document.getElementById("goal-val");
  const scoreEl = document.getElementById("score-val");
  const comboEl = document.getElementById("combo-val");
  const timeEl = document.getElementById("time-val");
  const tideEl = document.getElementById("tide-val");
  const statusEl = document.getElementById("status-msg");
  const muteBtn = document.getElementById("mute-btn");
  const volSlider = document.getElementById("vol-slider");
  const contrastBtn = document.getElementById("contrast-btn");

  const W = canvas.width;
  const H = canvas.height;

  // Web Audio API synthesizer with master gain for volume & mute
  let audioCtx = null;
  let masterGain = null;
  let isMuted = false;
  let masterVolume = 0.8;

  function syncAudioGain() {
    if (masterGain && audioCtx) {
      masterGain.gain.setValueAtTime(isMuted ? 0 : masterVolume, audioCtx.currentTime);
    }
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        masterGain = audioCtx.createGain();
        masterGain.connect(audioCtx.destination);
        syncAudioGain();
      }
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
      // Vessel selection: marimba fundamental + soft octave overtone
      const baseFreq = 220 + level * 440;
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      const overtone = audioCtx.createOscillator();
      const overGain = audioCtx.createGain();
      overtone.type = "sine";
      overtone.frequency.setValueAtTime(baseFreq * 2, now);
      overGain.gain.setValueAtTime(0.05, now);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      overtone.connect(overGain);
      overGain.connect(audioCtx.destination);
      overtone.start(now);
      overtone.stop(now + 0.19);
    }

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  function playIncorrectTiming() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (const freq of [130.81, 138.59]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.75, now + 0.2);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  }

  function playLevelComplete() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const fanfare = [392.0, 493.88, 587.33, 783.99];
    fanfare.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.16, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.55);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.56);
    });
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

  const LEVELS = {
    1: {
      name: "Level 1 — Introductory Siphons",
      goalTarget: 2,
      dampenersEnabled: false,
      tideSpeed: 0.45,
      vessels: [
        { x: 320, y: 270, width: 96, height: 180, level: 0.28, target: 0.68 },
        { x: 640, y: 270, width: 96, height: 180, level: 0.62, target: 0.34 }
      ]
    },
    2: {
      name: "Level 2 — High-Pressure Finale",
      goalTarget: 4,
      dampenersEnabled: true,
      tideSpeed: 0.65,
      vessels: [
        { x: 185, y: 295, width: 84, height: 170, level: 0.22, target: 0.72 },
        { x: 380, y: 235, width: 84, height: 170, level: 0.70, target: 0.28 },
        { x: 580, y: 235, width: 84, height: 170, level: 0.30, target: 0.76 },
        { x: 775, y: 295, width: 84, height: 170, level: 0.74, target: 0.26 }
      ]
    },
    3: {
      name: "Level 3 — Six-Node Symphony",
      goalTarget: 6,
      dampenersEnabled: true,
      tideSpeed: 0.85,
      vessels: [
        { x: 130, y: 315, width: 74, height: 155, level: 0.20, target: 0.74 },
        { x: 270, y: 255, width: 74, height: 155, level: 0.76, target: 0.26 },
        { x: 410, y: 220, width: 74, height: 155, level: 0.28, target: 0.78 },
        { x: 550, y: 220, width: 74, height: 155, level: 0.72, target: 0.24 },
        { x: 690, y: 255, width: 74, height: 155, level: 0.25, target: 0.70 },
        { x: 830, y: 315, width: 74, height: 155, level: 0.78, target: 0.30 }
      ]
    }
  };

  // Game state
  const state = {
    level: 1,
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
    dampenerActive: false,
    dampenerSweepX: 0,
    showFirstHint: true,
    vessels: [],
    ripples: [],
    particles: [],
    lastTimestamp: 0,
    rafId: null
  };

  function createVessels(levelNum = state.level) {
    const cfg = LEVELS[levelNum] || LEVELS[1];
    return cfg.vessels.map((def, idx) => ({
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
      gateAnim: 0,
      selectScale: 1,
      dampenedFlash: 0,
      matched: false
    }));
  }

  function randomTarget() {
    return 0.2 + Math.random() * 0.65;
  }

  function resetGame(levelNum = 1) {
    const cfg = LEVELS[levelNum] || LEVELS[1];
    state.level = levelNum;
    state.running = true;
    state.gameOver = false;
    state.completed = false;
    state.goalTarget = cfg.goalTarget;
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
    state.dampenerSweepX = 0;
    state.showFirstHint = levelNum === 1;
    heldKeys.clear();
    state.vessels = createVessels(levelNum);
    for (const v of state.vessels) {
      v.level = v.resetValue.level;
      v.target = v.resetValue.target;
      v.gateOpen = v.resetValue.gateOpen;
      v.uiState = v.resetValue.uiState;
    }
    state.ripples = [];
    state.particles = [];
    updateHUD();
    setStatus(
      levelNum === 1
        ? "Level 1: Tide is FLOODING. Open gates to match target rings!"
        : "Level 2 Finale: Avoid moving off-beat dampeners while matching all 4 vessels!"
    );
  }

  function setStatus(msg) {
    statusEl.textContent = msg;
  }

  function updateHUD() {
    if (state.completed || state.gameOver) return;
    if (lvlEl) lvlEl.textContent = `${state.level} / 3`;
    if (goalEl) goalEl.textContent = `${state.goalProgress} / ${state.goalTarget}`;
    scoreEl.textContent = String(state.score);
    if (comboEl) comboEl.textContent = `x${state.combo}`;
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
      if (scoreEl) {
        scoreEl.classList.add("hud-pop");
        setTimeout(() => scoreEl.classList.remove("hud-pop"), 150);
      }
      state.goalProgress = Math.min(state.goalTarget, state.goalProgress + matchedCount);
      playResonateChord(matchedCount);
      setStatus(`RESONANCE! +${gained} pts (${matchedCount} vessel${matchedCount > 1 ? "s" : ""} matched).`);
      updateHUD();
      if (state.goalProgress >= state.goalTarget) {
        state.completed = true;
        state.running = false;
        playLevelComplete();
        for (const vessel of state.vessels) {
          spawnParticles(vessel.x, vessel.y - 30, "#f0b354", 16);
          spawnRipple(vessel.x, vessel.y, "#3ad1c8");
        }
        if (state.level === 1) {
          setStatus(`LEVEL 1 COMPLETE! Score ${state.score} in ${state.time.toFixed(1)}s.`);
          overlay.classList.remove("hidden");
          overlay.querySelector("h1").innerHTML = "LEVEL 1<br />COMPLETE";
          overlay.querySelector(".subtitle").innerHTML =
            `Score: <strong>${state.score}</strong> in <strong>${state.time.toFixed(1)}s</strong>. Ready for the 4-node High-Pressure Finale with moving off-beat dampeners?`;
          startBtn.textContent = "NEXT: LEVEL 2";
          startBtn.dataset.nextLevel = "2";
        } else if (state.level === 2) {
          setStatus(`LEVEL 2 COMPLETE! Score ${state.score} in ${state.time.toFixed(1)}s.`);
          overlay.classList.remove("hidden");
          overlay.querySelector("h1").innerHTML = "LEVEL 2<br />COMPLETE";
          overlay.querySelector(".subtitle").innerHTML =
            `Score: <strong>${state.score}</strong> in <strong>${state.time.toFixed(1)}s</strong>. Advance to the 6-node Symphony with rapid tide reversals!`;
          startBtn.textContent = "NEXT: LEVEL 3";
          startBtn.dataset.nextLevel = "3";
        } else {
          setStatus(`SYMPHONY COMPLETE! Final Score ${state.score} in ${state.time.toFixed(1)}s.`);
          overlay.classList.remove("hidden");
          overlay.querySelector("h1").innerHTML = "AMPHITHEATRE<br />MASTERED";
          overlay.querySelector(".subtitle").innerHTML =
            `Final Score: <strong>${state.score}</strong> in <strong>${state.time.toFixed(1)}s</strong>.`;
          startBtn.textContent = "PLAY AGAIN";
          startBtn.dataset.nextLevel = "1";
        }
      }
    } else {
      state.combo = 1;
      playIncorrectTiming();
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
    // Always animate ripples and particles (including victory sequence)
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const r = state.ripples[i];
      r.r += dt * 160;
      r.alpha -= dt * 1.4;
      if (r.alpha <= 0) state.ripples.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    if (!state.running || state.gameOver || state.completed) return;

    state.time += dt;
    if (timeEl) timeEl.textContent = `${state.time.toFixed(1)}s`;

    // Tide oscillation between FLOOD (+1) and EBB (-1)
    const cfg = LEVELS[state.level] || LEVELS[1];
    state.tidePhase += dt * cfg.tideSpeed;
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

    // Beat timer & moving off-beat acoustic dampeners (active in Level 2)
    state.beatTimer += dt;
    if (state.beatTimer >= state.beatInterval) {
      state.beatTimer -= state.beatInterval;
      state.beatIndex = (state.beatIndex + 1) % 4;
    }
    if (cfg.dampenersEnabled) {
      const beatProgress = state.beatTimer / state.beatInterval;
      state.dampenerActive =
        (state.beatIndex === 1 || state.beatIndex === 3) &&
        beatProgress >= 0.35 &&
        beatProgress <= 0.85;
      state.dampenerSweepX = ((state.time * 260) % (W + 120)) - 60;
    } else {
      state.dampenerActive = false;
    }

    // Update vessels
    const flowRate = 0.24;
    for (const v of state.vessels) {
      if (v.gateOpen) {
        v.level += state.tideDir * flowRate * dt;
        v.level = Math.max(0.02, Math.min(0.98, v.level));
        if (Math.random() < dt * 10) {
          state.particles.push({
            x: v.x + (Math.random() - 0.5) * 20,
            y: v.y + v.height / 2 + 4,
            vx: (Math.random() - 0.5) * 18,
            vy: state.tideDir > 0 ? -35 - Math.random() * 25 : 25 + Math.random() * 25,
            life: 0.35,
            maxLife: 0.35,
            color: state.tideDir > 0 ? "#3ad1c8" : "#f39c6b"
          });
        }
      }
      v.gateAnim += ((v.gateOpen ? 1 : 0) - v.gateAnim) * Math.min(1, dt * 10);
      v.selectScale += ((v.uiState === "selected" ? 1.04 : 1) - v.selectScale) * Math.min(1, dt * 10);
      v.matched = Math.abs(v.level - v.target) <= 0.075;
      if (v.malletAnim > 0) v.malletAnim = Math.max(0, v.malletAnim - dt * 4.5);
      if (v.dampenedFlash > 0) v.dampenedFlash = Math.max(0, v.dampenedFlash - dt * 2.5);
    }
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H * 0.85;

    // 1. Subtle overhead stage lighting & radial amphitheatre backdrop
    const bgGrad = ctx.createRadialGradient(cx, 120, 40, cx, cy, 620);
    bgGrad.addColorStop(0, "rgba(32, 48, 74, 0.55)");
    bgGrad.addColorStop(0.55, "rgba(15, 22, 36, 0.85)");
    bgGrad.addColorStop(1, "rgba(8, 12, 20, 1)");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Layered amphitheatre stone tiers & radial aisle dividers
    for (let i = 4; i >= 1; i--) {
      ctx.beginPath();
      ctx.arc(cx, cy, i * 135, Math.PI, Math.PI * 2);
      ctx.strokeStyle = i % 2 === 0 ? "rgba(38, 52, 74, 0.36)" : "rgba(28, 40, 58, 0.30)";
      ctx.lineWidth = 22;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, i * 135 + 11, Math.PI, Math.PI * 2);
      ctx.strokeStyle = "rgba(74, 98, 132, 0.12)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Radial acoustic aisle lines
    ctx.strokeStyle = "rgba(42, 58, 82, 0.22)";
    ctx.lineWidth = 2;
    for (const angle of [Math.PI * 1.18, Math.PI * 1.38, Math.PI * 1.62, Math.PI * 1.82]) {
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * 140, cy + Math.sin(angle) * 140);
      ctx.lineTo(cx + Math.cos(angle) * 540, cy + Math.sin(angle) * 540);
      ctx.stroke();
    }

    // Flanking architectural pillars
    for (const px of [42, W - 66]) {
      ctx.fillStyle = "rgba(22, 32, 48, 0.65)";
      ctx.fillRect(px, 60, 24, H - 120);
      ctx.fillStyle = "rgba(58, 80, 112, 0.18)";
      ctx.fillRect(px + 2, 60, 4, H - 120);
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

    // 3. Animated water reflections in the lower tide basin
    for (let r = 0; r < 5; r++) {
      const ry = H - 92 + r * 14;
      const waveOffset = Math.sin(state.time * 1.6 + r * 1.1) * 24;
      ctx.strokeStyle = state.tideDir > 0 ? "rgba(58, 209, 200, 0.10)" : "rgba(243, 156, 107, 0.10)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 260 + waveOffset, ry);
      ctx.lineTo(cx + 260 + waveOffset, ry);
      ctx.stroke();
    }

    // 4. Atmospheric floating dust motes (low-contrast background)
    for (let m = 0; m < 14; m++) {
      const mx = ((m * 73 + state.time * (10 + (m % 3) * 4)) % (W - 80)) + 40;
      const my = H - 80 - ((m * 47 + state.time * (8 + (m % 4) * 3)) % (H - 140));
      ctx.fillStyle = "rgba(180, 205, 235, 0.14)";
      ctx.beginPath();
      ctx.arc(mx, my, 1.5 + (m % 2), 0, Math.PI * 2);
      ctx.fill();
    }

    // Water-drip siphon bridge connecting the clepsydra nodes
    ctx.strokeStyle = "rgba(58, 209, 200, 0.28)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    if (state.vessels.length >= 2) {
      ctx.moveTo(state.vessels[0].x, 145);
      ctx.lineTo(state.vessels[state.vessels.length - 1].x, 145);
    }
    ctx.stroke();

    // Moving off-beat acoustic dampener sweep in Level 2
    if ((LEVELS[state.level] || LEVELS[1]).dampenersEnabled && state.dampenerActive) {
      ctx.save();
      ctx.fillStyle = "rgba(232, 93, 117, 0.16)";
      ctx.fillRect(state.dampenerSweepX - 45, 0, 90, H);
      ctx.strokeStyle = "rgba(232, 93, 117, 0.75)";
      ctx.lineWidth = 3;
      ctx.strokeRect(state.dampenerSweepX - 45, 6, 90, H - 12);
      ctx.restore();
    }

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

      // Gate valve indicator at bottom (smoothly slides open with gateAnim)
      const slide = v.gateAnim * 10;
      ctx.fillStyle = v.gateOpen ? "#3ad1c8" : "#273349";
      ctx.fillRect(v.x - 18 - slide, top + v.height + 6, 18, 10);
      ctx.fillRect(v.x + slide, top + v.height + 6, 18, 10);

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
    const nextLvl = Number(startBtn.dataset.nextLevel || "1");
    startBtn.dataset.nextLevel = "1";
    resetGame(nextLvl);
  });

  // Held-input tracking (cleared on window blur)
  const heldKeys = new Set();

  window.addEventListener("blur", () => {
    heldKeys.clear();
  });

  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      isMuted = !isMuted;
      muteBtn.setAttribute("aria-pressed", String(isMuted));
      muteBtn.textContent = isMuted ? "🔇 Muted" : "🔊 Mute";
      syncAudioGain();
    });
  }

  if (volSlider) {
    volSlider.addEventListener("input", () => {
      masterVolume = Number(volSlider.value) / 100;
      syncAudioGain();
    });
  }

  if (contrastBtn) {
    contrastBtn.addEventListener("click", () => {
      const active = document.body.classList.toggle("high-contrast");
      contrastBtn.setAttribute("aria-pressed", String(active));
    });
  }

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.key === "Enter" && !overlay.classList.contains("hidden")) {
      startBtn.click();
      return;
    }
    heldKeys.add(e.code);
    if (e.key >= "1" && e.key <= "6") {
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
