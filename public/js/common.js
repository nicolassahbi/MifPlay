window.NoelCommon = (() => {
  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (muted) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function tone(freq, duration, { type = 'sine', volume = 0.16, delay = 0, slideTo = null } = {}) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function playSound(kind) {
    if (muted) return;
    switch (kind) {
      case 'buzz':
        tone(520, 0.14, { type: 'square', volume: 0.12, slideTo: 760 });
        tone(780, 0.22, { type: 'triangle', volume: 0.18, delay: 0.08 });
        break;
      case 'correct':
        tone(523.25, 0.14, { delay: 0, volume: 0.16 });
        tone(659.25, 0.14, { delay: 0.1, volume: 0.16 });
        tone(783.99, 0.28, { delay: 0.2, volume: 0.18 });
        break;
      case 'wrong':
        tone(220, 0.24, { type: 'sawtooth', volume: 0.12, slideTo: 155 });
        tone(160, 0.3, { type: 'sawtooth', volume: 0.12, delay: 0.18, slideTo: 120 });
        break;
      case 'join':
        tone(660, 0.12, { volume: 0.12 });
        tone(880, 0.18, { volume: 0.12, delay: 0.08 });
        break;
      case 'start':
        tone(440, 0.12, { volume: 0.11 });
        tone(554.37, 0.12, { volume: 0.11, delay: 0.09 });
        tone(659.25, 0.2, { volume: 0.14, delay: 0.18 });
        break;
      case 'click':
        tone(740, 0.06, { volume: 0.07 });
        break;
      case 'reveal':
        tone(587.33, 0.16, { delay: 0, volume: 0.13 });
        tone(880, 0.32, { delay: 0.1, volume: 0.15 });
        break;
      case 'fanfare':
        tone(523.25, 0.16, { delay: 0, volume: 0.16 });
        tone(659.25, 0.16, { delay: 0.14, volume: 0.16 });
        tone(783.99, 0.16, { delay: 0.28, volume: 0.16 });
        tone(1046.5, 0.55, { delay: 0.42, volume: 0.2 });
        break;
      default:
        break;
    }
  }

  function setMuted(value) {
    muted = Boolean(value);
  }

  function isMuted() {
    return muted;
  }

  const NOTE_MAP = {
    C4: 261.63, 'C#4': 277.18, D4: 293.66, 'D#4': 311.13, E4: 329.63,
    F4: 349.23, 'F#4': 369.99, G4: 392.0, 'G#4': 415.3, A4: 440.0, 'A#4': 466.16, B4: 493.88,
    C5: 523.25, 'C#5': 554.37, D5: 587.33, 'D#5': 622.25, E5: 659.25,
    F5: 698.46, 'F#5': 739.99, G5: 783.99, 'G#5': 830.61, A5: 880.0, 'A#5': 932.33, B5: 987.77,
  };
  let melodyTimerIds = [];

  function stopMelody() {
    melodyTimerIds.forEach((id) => clearTimeout(id));
    melodyTimerIds = [];
  }

  function playMelody(melody, onEnd) {
    stopMelody();
    if (!melody || !Array.isArray(melody.notes)) return;
    const ctx = ensureAudio();
    const beatMs = (60 / (melody.tempo || 130)) * 1000;
    let offsetMs = 0;

    for (const [note, beats] of melody.notes) {
      const durMs = Math.max(80, beats * beatMs);
      const freq = NOTE_MAP[note];
      if (freq && ctx && !muted) {
        const delaySec = offsetMs / 1000;
        const playSec = Math.max(0.08, (durMs * 0.86) / 1000);
        tone(freq, playSec, { type: 'triangle', volume: 0.18, delay: delaySec });
        tone(freq * 2, playSec * 0.65, { type: 'sine', volume: 0.05, delay: delaySec });
      }
      offsetMs += durMs;
    }

    const doneId = setTimeout(() => {
      if (typeof onEnd === 'function') onEnd();
    }, offsetMs + 120);
    melodyTimerIds.push(doneId);
  }

  // Attribuer un nom stable à chaque onglet et réutiliser les onglets existants sans recharger
  if (!window.name) {
    if (window.location.pathname === '/host') window.name = 'noel_host_window';
    else if (window.location.pathname === '/') window.name = 'noel_tv_window';
  }
  document.addEventListener('click', (e) => {
    const link = e.target.closest?.('a[data-reuse-tab]');
    if (!link) return;
    e.preventDefault();
    const targetName = link.getAttribute('data-reuse-tab');
    const win = window.open('', targetName);
    if (!win) return;
    try {
      if (!win.location.href || win.location.href === 'about:blank') {
        win.location.href = link.href;
      }
    } catch {
      // Onglet sur une autre origine : ne pas forcer de rechargement
    }
    win.focus();
  });

  function initSnow() {
    const canvas = document.getElementById('snow-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const flakes = [];
    let w = 0;
    let h = 0;

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    for (let i = 0; i < 42; i += 1) {
      flakes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.5 + Math.random() * 3.2,
        speed: 0.35 + Math.random() * 0.9,
        drift: (Math.random() - 0.5) * 0.45,
        alpha: 0.2 + Math.random() * 0.45,
      });
    }

    function tick() {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.speed;
        f.x += f.drift + Math.sin(f.y * 0.01) * 0.25;
        if (f.y > h + 8) {
          f.y = -8;
          f.x = Math.random() * w;
        }
        if (f.x > w + 8) f.x = -8;
        if (f.x < -8) f.x = w + 8;
        ctx.fillStyle = `rgba(255, 250, 238, ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    tick();
  }

  function burstConfetti() {
    let canvas = document.getElementById('confetti-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'confetti-canvas';
      document.body.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const colors = ['#f4c668', '#e74c3c', '#2ecc71', '#fff8ea', '#3b9eff', '#ff79c6'];
    const parts = Array.from({ length: 120 }, () => ({
      x: w * 0.5 + (Math.random() - 0.5) * 180,
      y: h * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 10,
      size: 6 + Math.random() * 7,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 160 + Math.random() * 60,
    }));

    function frame() {
      ctx.clearRect(0, 0, w, h);
      let alive = 0;
      for (const p of parts) {
        if (p.life <= 0) continue;
        alive += 1;
        p.life -= 1;
        p.vy += 0.25;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, p.life / 40);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
      }
      if (alive > 0) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    }
    frame();
  }

  function toast(message, duration = 2800) {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), duration);
  }

  return { esc, ensureAudio, playSound, playMelody, stopMelody, setMuted, isMuted, initSnow, burstConfetti, toast };
})();
