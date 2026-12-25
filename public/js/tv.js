(() => {
  const { esc, ensureAudio, playSound, playMelody, stopMelody, setMuted, isMuted, initSnow, burstConfetti, toast } = window.NoelCommon;
  initSnow();

  const socket = io();
  const stage = document.getElementById('tv-stage');
  const modeBadge = document.getElementById('tv-mode-badge');
  const roundBadge = document.getElementById('tv-round-badge');
  const btnNextRound = document.getElementById('btn-next-round');
  const btnBackLobby = document.getElementById('btn-back-lobby');
  const btnSound = document.getElementById('btn-sound');
  const btnFullscreen = document.getElementById('btn-fullscreen');

  let state = null;
  let timerRaf = null;
  let lastPodiumCelebrated = false;
  let isMelodyPlaying = false;
  let currentDeezerAudio = null;
  let currentDeezerTrackKey = null;
  let audioStandby = false;
  const tabId = Math.random().toString(36).slice(2);
  const tvChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('noel_tv_audio') : null;

  if (tvChannel) {
    tvChannel.onmessage = (ev) => {
      if (ev.data?.type === 'claim' && ev.data.tabId !== tabId) {
        audioStandby = true;
        stopDeezerAudio();
        stopMelody();
      }
    };
  }

  function claimAudioOwnership() {
    audioStandby = false;
    tvChannel?.postMessage({ type: 'claim', tabId });
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && audioStandby) {
      claimAudioOwnership();
      socket.emit('role:tv');
    }
  });

  const MODE_LABELS = {
    lobby: 'Salon d’accueil',
    photo_zoom: 'Zoom Mystère',
    photo_year: 'C’était en quelle année ?',
    photo_order: 'Avant ou Après ?',
    trivia: 'Quiz de Noël',
    most_likely: 'Le plus susceptible de…',
    true_false: 'Vrai ou Faux express',
    melody: 'Devine la mélodie',
    count_fast: 'Compte vite !',
    juste_prix: 'Le Juste Prix',
    deezer_owner: 'À qui la chanson ?',
    buzzer: 'Buzzer Libre',
    podium: 'Podium Final',
  };

  btnNextRound.addEventListener('click', () => {
    ensureAudio();
    socket.emit('host:nextRound');
  });

  btnBackLobby.addEventListener('click', () => {
    ensureAudio();
    socket.emit('host:lobby');
  });

  btnSound.addEventListener('click', () => {
    const next = !isMuted();
    setMuted(next);
    if (currentDeezerAudio) currentDeezerAudio.muted = next;
    btnSound.textContent = next ? '🔇 Son coupé' : '🔊 Son activé';
    if (!next) {
      ensureAudio();
      playSound('click');
    }
  });

  btnFullscreen.addEventListener('click', () => {
    ensureAudio();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  document.addEventListener('click', () => ensureAudio(), { once: true });

  socket.on('connect', () => {
    claimAudioOwnership();
    socket.emit('role:tv');
  });

  socket.on('tv:audioStandby', () => {
    audioStandby = true;
    stopDeezerAudio();
    stopMelody();
  });

  socket.on('game:sound', (evt) => {
    if (audioStandby || state?.audioEnabled === false) return;
    if (evt?.type) playSound(evt.type);
    if (evt?.type === 'fanfare' || evt?.type === 'correct') {
      if (evt?.type === 'fanfare') burstConfetti();
    }
  });

  socket.on('game:zoom', ({ revealProgress }) => {
    const img = document.getElementById('zoom-photo-img');
    if (img) applyZoomStyle(img, revealProgress);
  });

  socket.on('game:melody', (melody) => {
    isMelodyPlaying = true;
    const disc = document.getElementById('melody-disc');
    if (disc) disc.classList.add('playing');
    playMelody(melody, () => {
      isMelodyPlaying = false;
      const d = document.getElementById('melody-disc');
      if (d) d.classList.remove('playing');
    });
  });

  socket.on('game:melodyStop', () => {
    stopMelody();
    isMelodyPlaying = false;
    const disc = document.getElementById('melody-disc');
    if (disc) disc.classList.remove('playing');
  });

  socket.on('game:state', (nextState) => {
    state = nextState;
    render();
  });

  function applyZoomStyle(img, progress) {
    const p = Math.max(0, Math.min(1, Number(progress) || 0));
    const blurPx = (1 - p) * 26;
    const scale = 1 + (1 - p) * 1.45;
    img.style.filter = `blur(${blurPx.toFixed(1)}px)`;
    img.style.transform = `scale(${scale.toFixed(3)})`;
  }

  function startTimerLoop() {
    if (timerRaf) cancelAnimationFrame(timerRaf);
    const fill = document.getElementById('tv-timer-fill');
    if (!fill || !state?.questionEndsAt || !state?.questionDurationMs) return;

    function tick() {
      const remaining = Math.max(0, state.questionEndsAt - Date.now());
      const pct = Math.max(0, Math.min(100, (remaining / state.questionDurationMs) * 100));
      fill.style.width = `${pct}%`;
      if (remaining > 0 && state.phase === 'playing') {
        timerRaf = requestAnimationFrame(tick);
      }
    }
    tick();
  }

  function renderScoreStrip() {
    if (!state?.players?.length) return '';
    return `
      <div class="tv-score-strip">
        ${state.players
          .map(
            (p) => `
          <div class="badge" style="border-color:${esc(p.color)};">
            <span>${esc(p.avatar)}</span>
            <span>${esc(p.name)}</span>
            <strong style="color:var(--gold-bright);">${p.score}</strong>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderBuzzerScoreboard() {
    if (!state?.players?.length) {
      return `<div class="muted" style="text-align:center;">En attente de joueurs…</div>`;
    }
    const activeId = state.buzzes?.[0]?.playerId || null;
    return `
      <div class="tv-buzzer-scoreboard">
        ${state.players
          .map(
            (p, idx) => `
          <div class="tv-buzzer-score-card ${p.id === activeId ? 'active-buzz' : ''} ${p.online ? '' : 'offline'}" style="border-color:${esc(p.color)};">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span class="muted" style="font-size:0.85rem;">#${idx + 1}</span>
              <span style="font-size:1.35rem;">${esc(p.avatar)}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.name)}</span>
            </div>
            <strong style="color:var(--gold-bright);font-size:1.2rem;white-space:nowrap;">${p.score} pts</strong>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderLobby() {
    const playersHtml = state.players.length
      ? state.players
          .map(
            (p) => `
        <div class="player-chip ${p.online ? '' : 'offline'}" style="border-color:${esc(p.color)};">
          <span class="avatar">${esc(p.avatar)}</span>
          <span>${esc(p.name)}</span>
          ${p.score > 0 ? `<span class="badge badge-gold">${p.score} pts</span>` : ''}
        </div>`
          )
          .join('')
      : `<p class="muted" style="font-size:1.05rem;">En attente des joueurs… Scannez le QR code avec vos téléphones ! 📱</p>`;

    const photoNote =
      state.photoCounts.total > 0
        ? `<span class="badge badge-green">📸 ${state.photoCounts.total} photo(s) prête(s)</span>`
        : `<span class="badge badge-red">📸 0 photo (configure Google Photos dans Animateur)</span>`;

    stage.innerHTML = `
      <div class="tv-lobby-grid">
        <section class="card tv-qr-card">
          <div class="badge badge-gold">Wi-Fi local • Rejoindre</div>
          <div class="tv-qr-box">
            <img src="${esc(state.qrDataUrl || '')}" alt="QR Code pour rejoindre" />
          </div>
          <div class="tv-join-url">${esc(state.joinUrl || '')}</div>
          <p class="muted" style="font-size:0.94rem;">
            Chaque membre de la famille scanne ce code pour transformer son téléphone en <strong>buzzer</strong> !
          </p>
        </section>

        <section class="tv-lobby-right">
          <div class="card tv-players-panel">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <h2>👨‍👩‍👧‍👦 Joueurs connectés (${state.players.length})</h2>
              ${photoNote}
            </div>
            <div class="tv-players-list">${playersHtml}</div>
          </div>

          <div class="tv-games-grid">
            <button class="card game-tile" data-start="photo_zoom">
              <div class="game-tile-icon">🔍</div>
              <div>
                <h3>Zoom Mystère</h3>
                <p>Photo floutée → buzze pour deviner !</p>
              </div>
              <span class="badge badge-gold">Photos • Buzzer</span>
            </button>

            <button class="card game-tile" data-start="photo_year">
              <div class="game-tile-icon">📅</div>
              <div>
                <h3>Quelle année ?</h3>
                <p>Retrouve l’année de la photo.</p>
              </div>
              <span class="badge badge-gold">Photos • QCM</span>
            </button>

            <button class="card game-tile" data-start="photo_order">
              <div class="game-tile-icon">⏳</div>
              <div>
                <h3>Avant ou Après ?</h3>
                <p>Quelle photo a été prise en premier ?</p>
              </div>
              <span class="badge badge-gold">Photos • Duel</span>
            </button>

            <button class="card game-tile" data-start="trivia">
              <div class="game-tile-icon">🎅</div>
              <div>
                <h3>Quiz de Noël</h3>
                <p>20 questions pour toute la famille.</p>
              </div>
              <span class="badge badge-green">Prêt</span>
            </button>

            <button class="card game-tile" data-start="most_likely">
              <div class="game-tile-icon">🗳️</div>
              <div>
                <h3>Le plus susceptible…</h3>
                <p>Votez secrètement pour un joueur !</p>
              </div>
              <span class="badge badge-green">Fous rires</span>
            </button>

            <button class="card game-tile" data-start="true_false">
              <div class="game-tile-icon">⚡</div>
              <div>
                <h3>Vrai ou Faux</h3>
                <p>2 gros boutons, rapidité & surprises.</p>
              </div>
              <span class="badge badge-green">Express</span>
            </button>

            <button class="card game-tile" data-start="melody">
              <div class="game-tile-icon">🎵</div>
              <div>
                <h3>Devine la mélodie</h3>
                <p>La télé joue l’air, buzze le premier !</p>
              </div>
              <span class="badge badge-green">Audio • Buzzer</span>
            </button>

            <button class="card game-tile" data-start="count_fast">
              <div class="game-tile-icon">👀</div>
              <div>
                <h3>Compte vite !</h3>
                <p>6 secondes pour compter les emojis.</p>
              </div>
              <span class="badge badge-green">Enfants + Adultes</span>
            </button>

            <button class="card game-tile" data-start="juste_prix">
              <div class="game-tile-icon">📏</div>
              <div>
                <h3>Le Juste Prix</h3>
                <p>4 choix enfants / 6 choix adultes !</p>
              </div>
              <span class="badge badge-gold">2 niveaux</span>
            </button>

            <button class="card game-tile" data-start="deezer_owner">
              <div class="game-tile-icon">🎧</div>
              <div>
                <h3>À qui la chanson ?</h3>
                <p>Devine de quelle playlist Deezer / Spotify ça vient !</p>
              </div>
              <span class="badge badge-gold">Deezer/Spotify • ${state.deezerCounts?.owners || 0}</span>
            </button>

            <button class="card game-tile" data-start="buzzer">
              <div class="game-tile-icon">🚨</div>
              <div>
                <h3>Buzzer Libre</h3>
                <p>Blind test, mime, devinettes maison…</p>
              </div>
              <span class="badge badge-green">Libre</span>
            </button>

            <a class="card game-tile" href="/host" target="noel_host_window" data-reuse-tab="noel_host_window" style="text-decoration:none;color:inherit;">
              <div class="game-tile-icon">⚙️</div>
              <div>
                <h3>Console /host</h3>
                <p>Google Photos, Deezer/Spotify &amp; scores.</p>
              </div>
              <span class="badge">Ouvrir →</span>
            </a>
          </div>
        </section>
      </div>
    `;

    stage.querySelectorAll('[data-start]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ensureAudio();
        const mode = btn.getAttribute('data-start');
        socket.emit('host:startGame', { mode, rounds: 8 }, (resp) => {
          if (resp && !resp.ok) {
            toast(resp.error || 'Impossible de lancer ce jeu.');
          }
        });
      });
    });
  }

  function renderPhotoZoom() {
    const r = state.round;
    const revealed = state.phase === 'revealed';
    const winner = state.buzzes?.[0];

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div class="tv-question-title">
          ${revealed ? '🎉 Souvenir révélé !' : '🔍 Quelle est cette photo ? Buzzez !'}
        </div>

        <div class="tv-photo-frame">
          ${r.hint && !revealed ? `<div class="tv-hint-banner">💡 Indice : ${esc(r.hint)}</div>` : ''}
          <img id="zoom-photo-img" src="${esc(r.photoUrl)}" alt="Photo mystère" />
          ${
            winner && !revealed
              ? `
            <div class="tv-buzz-overlay">
              <div style="display:flex;align-items:center;gap:14px;">
                <span>${esc(winner.avatar)}</span>
                <span>${esc(winner.name)} a buzzé !</span>
              </div>
              <div class="row" style="gap:10px;">
                <button id="tv-zoom-ok" class="btn btn-green">✅ Bonne réponse</button>
                <button id="tv-zoom-ko" class="btn btn-red" style="border-color:rgba(255,255,255,0.45);">❌ Mauvaise (-20)</button>
              </div>
            </div>`
              : ''
          }
        </div>

        ${
          revealed
            ? `
          <div class="tv-reveal-banner">
            ${esc(r.answerCaption)} — <span style="color:var(--gold-bright);">${esc(r.dateLabel)}</span>
          </div>`
            : r.hasHint
              ? `<div style="text-align:center;"><button id="tv-zoom-hint" class="btn btn-sm">💡 ${r.hint ? 'Masquer' : 'Afficher'} l’indice</button></div>`
              : ''
        }

        ${renderScoreStrip()}
      </div>
    `;

    const img = document.getElementById('zoom-photo-img');
    if (img) applyZoomStyle(img, r.revealProgress);

    document.getElementById('tv-zoom-ok')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:zoomJudge', { verdict: 'correct' });
    });
    document.getElementById('tv-zoom-ko')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:zoomJudge', { verdict: 'wrong' });
    });
    document.getElementById('tv-zoom-hint')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:toggleHint');
    });
  }

  function renderPhotoYear() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
          <div class="tv-question-title" style="text-align:left;flex:1;">
            📅 En quelle année cette photo a-t-elle été prise ?
          </div>
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} réponse(s)
          </span>
        </div>

        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}

        <div class="tv-photo-frame">
          <img src="${esc(r.photoUrl)}" alt="Photo à dater" />
        </div>

        ${
          revealed
            ? `<div class="tv-reveal-banner">📸 Prise le <strong>${esc(r.dateLabel)}</strong>${r.caption ? ` — ${esc(r.caption)}` : ''}</div>`
            : ''
        }

        <div class="tv-options-grid">
          ${r.options
            .map((opt, idx) => {
              const cls = revealed
                ? idx === r.correctIndex
                  ? 'correct'
                  : 'dimmed'
                : '';
              const stat = revealed && r.stats ? `<span class="badge">${r.stats[idx]} vote(s)</span>` : '';
              return `<div class="tv-option opt-color-${idx} ${cls}"><span>${esc(opt)}</span>${stat}</div>`;
            })
            .join('')}
        </div>
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderPhotoOrder() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
          <div class="tv-question-title" style="text-align:left;flex:1;">
            ⏳ Laquelle a été prise en PREMIER ?
          </div>
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} réponse(s)
          </span>
        </div>

        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}

        <div class="tv-compare-grid">
          <div class="tv-polaroid ${revealed && r.correctIndex === 0 ? 'winner' : ''}">
            <div class="tv-polaroid-img-wrap">
              <img src="${esc(r.photoA.url)}" alt="Photo A" />
            </div>
            <div class="tv-polaroid-label">
              <span>🅰️ Photo A</span>
              ${revealed ? `<span>${esc(r.dateLabelA)} ${r.correctIndex === 0 ? '✅' : ''}</span>` : `<span class="muted">?</span>`}
            </div>
            ${revealed && r.stats ? `<div style="font-weight:700;color:#415649;">${r.stats[0]} vote(s)</div>` : ''}
          </div>

          <div class="tv-polaroid ${revealed && r.correctIndex === 1 ? 'winner' : ''}">
            <div class="tv-polaroid-img-wrap">
              <img src="${esc(r.photoB.url)}" alt="Photo B" />
            </div>
            <div class="tv-polaroid-label">
              <span>🅱️ Photo B</span>
              ${revealed ? `<span>${esc(r.dateLabelB)} ${r.correctIndex === 1 ? '✅' : ''}</span>` : `<span class="muted">?</span>`}
            </div>
            ${revealed && r.stats ? `<div style="font-weight:700;color:#415649;">${r.stats[1]} vote(s)</div>` : ''}
          </div>
        </div>
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderTrivia() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    stage.innerHTML = `
      <div class="card tv-round-card" style="justify-content:center;gap:22px;">
        <div style="display:flex;justify-content:center;">
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} joueur(s) ont répondu
          </span>
        </div>

        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}

        <div class="tv-question-title" style="padding:10px 24px;">
          ${esc(r.question)}
        </div>

        <div class="tv-options-grid">
          ${r.options
            .map((opt, idx) => {
              const cls = revealed ? (idx === r.correctIndex ? 'correct' : 'dimmed') : '';
              const stat = revealed && r.stats ? `<span class="badge">${r.stats[idx]} vote(s)</span>` : '';
              const letter = ['A', 'B', 'C', 'D'][idx];
              return `
                <div class="tv-option opt-color-${idx} ${cls}">
                  <span><strong>${letter}.</strong> ${esc(opt)}</span>
                  ${stat}
                </div>`;
            })
            .join('')}
        </div>

        ${revealed && r.funFact ? `<div class="tv-reveal-banner">✨ ${esc(r.funFact)}</div>` : ''}
        ${renderScoreStrip()}
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderBuzzer() {
    const first = state.buzzes[0];
    const resultHtml = state.lastBuzzerResult
      ? state.lastBuzzerResult.type === 'correct'
        ? `<div class="tv-reveal-banner">🎉 +${state.lastBuzzerResult.points} pts pour ${esc(state.lastBuzzerResult.avatar)} ${esc(state.lastBuzzerResult.name)} !</div>`
        : `<div class="badge" style="margin:0 auto;font-size:1.1rem;padding:10px 18px;">↩️ Buzz de ${esc(state.lastBuzzerResult.avatar)} ${esc(state.lastBuzzerResult.name)} annulé</div>`
      : '';

    const listHtml = state.buzzes.length
      ? state.buzzes
          .map(
            (b, idx) => `
          <div class="tv-buzz-row ${idx === 0 ? 'first' : ''}">
            <div style="display:flex;align-items:center;gap:16px;">
              <span>#${idx + 1}</span>
              <span>${esc(b.avatar)}</span>
              <span>${esc(b.name)}</span>
            </div>
            <span class="badge badge-gold">${idx === 0 ? 'PREMIER !' : `+${b.deltaMs} ms`}</span>
          </div>`
          )
          .join('')
      : `<div style="text-align:center;font-size:1.8rem;color:var(--muted);padding:40px;">
          ${state.buzzerLocked ? '🔒 Buzzers verrouillés' : '🚨 Appuyez sur vos buzzers !'}
         </div>`;

    const actionsHtml = first
      ? `
        <div class="row" style="justify-content:center;gap:12px;">
          <button id="tv-buzz-ok" class="btn btn-green" style="font-size:1.1rem;padding:13px 24px;">
            ✅ Bonne réponse (${esc(first.name)} +100 pts)
          </button>
          <button id="tv-buzz-cancel" class="btn btn-red" style="font-size:1.1rem;padding:13px 22px;">
            ↩️ Annuler
          </button>
          <button id="tv-buzz-reset" class="btn" style="font-size:1.05rem;padding:13px 18px;">
            ↺ Réinitialiser
          </button>
        </div>`
      : '';

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div class="tv-question-title">🚨 Buzzer Libre</div>
        ${resultHtml}
        <div class="tv-buzzer-list">${listHtml}</div>
        ${actionsHtml}
        ${renderBuzzerScoreboard()}
      </div>
    `;

    document.getElementById('tv-buzz-ok')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:buzzerJudge', { verdict: 'correct' });
    });
    document.getElementById('tv-buzz-cancel')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:buzzerJudge', { verdict: 'cancel' });
    });
    document.getElementById('tv-buzz-reset')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:resetBuzzers', { unlock: true });
    });
  }

  function renderPodium() {
    const players = state.players || [];
    const first = players[0];
    const second = players[1];
    const third = players[2];

    stage.innerHTML = `
      <div class="card tv-round-card" style="justify-content:center;align-items:center;gap:16px;">
        <div class="tv-question-title" style="color:var(--gold-bright);">🏆 Classement Final de Noël 🏆</div>
        <div class="tv-podium">
          ${
            second
              ? `<div class="podium-col podium-2">
                  <div style="font-size:3rem;">${esc(second.avatar)}</div>
                  <div style="font-size:1.3rem;font-weight:900;">${esc(second.name)}</div>
                  <div style="font-size:1.1rem;font-weight:800;">${second.score} pts</div>
                  <div style="font-size:1.8rem;font-weight:900;">🥈</div>
                 </div>`
              : ''
          }
          ${
            first
              ? `<div class="podium-col podium-1">
                  <div style="font-size:3.6rem;">${esc(first.avatar)}</div>
                  <div style="font-size:1.55rem;font-weight:900;">${esc(first.name)}</div>
                  <div style="font-size:1.25rem;font-weight:900;">${first.score} pts</div>
                  <div style="font-size:2.1rem;font-weight:900;">🥇</div>
                 </div>`
              : '<p class="muted">Aucun joueur pour l’instant.</p>'
          }
          ${
            third
              ? `<div class="podium-col podium-3">
                  <div style="font-size:2.7rem;">${esc(third.avatar)}</div>
                  <div style="font-size:1.2rem;font-weight:900;">${esc(third.name)}</div>
                  <div style="font-size:1rem;font-weight:800;">${third.score} pts</div>
                  <div style="font-size:1.6rem;font-weight:900;">🥉</div>
                 </div>`
              : ''
          }
        </div>
        ${renderScoreStrip()}
        <button id="tv-back-lobby" class="btn btn-gold" style="margin-top:8px;">🏠 Retour au salon</button>
      </div>
    `;

    document.getElementById('tv-back-lobby')?.addEventListener('click', () => {
      socket.emit('host:lobby');
    });
  }

  function renderMostLikely() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    let bodyHtml = '';
    if (revealed && r.tally) {
      const max = Math.max(1, r.tally.maxVotes);
      bodyHtml = `
        <div class="tv-vote-list">
          ${r.tally.rows
            .map((row) => {
              const pct = Math.round((row.votes / max) * 100);
              return `
                <div class="tv-vote-row ${row.isWinner ? 'winner' : ''}">
                  <div style="display:flex;align-items:center;gap:10px;font-size:1.25rem;font-weight:800;">
                    <span>${esc(row.avatar)}</span>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(row.name)}</span>
                    ${row.isWinner ? '<span>👑</span>' : ''}
                  </div>
                  <div class="tv-vote-bar-track">
                    <div class="tv-vote-bar-fill" style="width:${pct}%;background:${esc(row.color)};"></div>
                  </div>
                  <strong style="text-align:right;font-size:1.2rem;color:var(--gold-bright);">${row.votes} vote${row.votes > 1 ? 's' : ''}</strong>
                </div>`;
            })
            .join('')}
        </div>`;
    } else {
      bodyHtml = `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;">
          <div style="font-size:4.2rem;">🗳️🤫</div>
          <div class="badge badge-gold" style="font-size:1.2rem;padding:12px 24px;">
            Votez en secret sur votre téléphone ! (${r.answeredCount} / ${r.totalPlayers})
          </div>
          <div class="tv-players-list" style="justify-content:center;">
            ${r.candidates
              .map(
                (c) => `<div class="player-chip" style="border-color:${esc(c.color)};"><span>${esc(c.avatar)}</span><span>${esc(c.name)}</span></div>`
              )
              .join('')}
          </div>
        </div>`;
    }

    stage.innerHTML = `
      <div class="card tv-round-card" style="gap:18px;">
        <div class="tv-question-title">${esc(r.question)}</div>
        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}
        ${bodyHtml}
        ${renderScoreStrip()}
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderTrueFalse() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    stage.innerHTML = `
      <div class="card tv-round-card" style="justify-content:center;gap:24px;">
        <div style="display:flex;justify-content:center;">
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} joueur(s) ont répondu
          </span>
        </div>
        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}
        <div class="tv-question-title" style="padding:10px 28px;">${esc(r.statement)}</div>
        <div class="tv-options-grid">
          <div class="tv-option opt-color-0 ${revealed ? (r.correctIndex === 0 ? 'correct' : 'dimmed') : ''}" style="justify-content:center;padding:30px;font-size:2rem;">
            <span>❌ FAUX</span>
            ${revealed && r.stats ? `<span class="badge">${r.stats[0]} vote(s)</span>` : ''}
          </div>
          <div class="tv-option opt-color-3 ${revealed ? (r.correctIndex === 1 ? 'correct' : 'dimmed') : ''}" style="justify-content:center;padding:30px;font-size:2rem;">
            <span>✅ VRAI</span>
            ${revealed && r.stats ? `<span class="badge">${r.stats[1]} vote(s)</span>` : ''}
          </div>
        </div>
        ${revealed && r.explanation ? `<div class="tv-reveal-banner">✨ ${esc(r.explanation)}</div>` : ''}
        ${renderScoreStrip()}
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderMelody() {
    const r = state.round;
    const revealed = state.phase === 'revealed';
    const winner = state.buzzes?.[0];

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div class="tv-question-title">
          ${revealed ? `🎵 C’était : ${esc(r.title)}` : '🎵 Écoutez bien… et buzzez dès que vous reconnaissez l’air !'}
        </div>
        <div class="melody-stage">
          <div id="melody-disc" class="melody-disc ${isMelodyPlaying && !revealed ? 'playing' : ''}">🎶</div>
          ${
            !revealed
              ? `<button id="tv-replay-melody" class="btn btn-gold" style="font-size:1.1rem;padding:12px 24px;">🔁 Réécouter la mélodie</button>`
              : `<div class="tv-reveal-banner" style="font-size:1.8rem;">🎶 ${esc(r.title)}</div>`
          }
          ${
            winner && !revealed
              ? `
            <div class="tv-buzz-overlay">
              <div style="display:flex;align-items:center;gap:14px;">
                <span>${esc(winner.avatar)}</span>
                <span>${esc(winner.name)} a buzzé !</span>
              </div>
              <div class="row" style="gap:10px;">
                <button id="tv-melody-ok" class="btn btn-green">✅ Bonne réponse</button>
                <button id="tv-melody-ko" class="btn btn-red" style="border-color:rgba(255,255,255,0.45);">❌ Mauvaise (-20)</button>
              </div>
            </div>`
              : ''
          }
        </div>
        ${renderScoreStrip()}
      </div>
    `;

    document.getElementById('tv-replay-melody')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:replayMelody');
    });
    document.getElementById('tv-melody-ok')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:zoomJudge', { verdict: 'correct' });
    });
    document.getElementById('tv-melody-ko')?.addEventListener('click', () => {
      ensureAudio();
      socket.emit('host:zoomJudge', { verdict: 'wrong' });
    });
  }

  function renderCountFast() {
    const r = state.round;
    const isFlash = state.phase === 'flash';
    const revealed = state.phase === 'revealed';

    let centerHtml = '';
    if (isFlash || revealed) {
      centerHtml = `
        <div class="count-arena">
          ${r.items
            .map((it) => {
              const cls = revealed ? (it.isTarget ? 'target-highlight' : 'dimmed') : '';
              return `<span class="count-emoji ${cls}" style="left:${it.x}%;top:${it.y}%;font-size:${it.size}rem;transform:translate(-50%,-50%) rotate(${it.rot}deg);">${esc(it.emoji)}</span>`;
            })
            .join('')}
        </div>`;
    } else {
      centerHtml = `
        <div class="count-arena" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
          <div style="font-size:5.5rem;">${esc(r.targetEmoji)}</div>
          <div class="badge badge-gold" style="font-size:1.2rem;padding:10px 20px;">
            ${r.answeredCount} / ${r.totalPlayers} réponse(s)
          </div>
        </div>`;
    }

    const title = isFlash
      ? '👀 Observez bien toutes les formes !'
      : revealed
        ? `🎉 Il y avait exactement ${r.targetCount} ${r.targetEmoji} !`
        : `❓ Combien y avait-il de ${r.targetEmoji} ?`;

    stage.innerHTML = `
      <div class="card tv-round-card">
        <div class="tv-question-title">${esc(title)}</div>
        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}
        ${centerHtml}
        ${
          !isFlash
            ? `<div class="tv-options-grid">
                ${r.options
                  .map((opt, idx) => {
                    const cls = revealed ? (idx === r.correctIndex ? 'correct' : 'dimmed') : '';
                    const stat = revealed && r.stats ? `<span class="badge">${r.stats[idx]} vote(s)</span>` : '';
                    return `<div class="tv-option opt-color-${idx} ${cls}"><span>${esc(opt)}</span>${stat}</div>`;
                  })
                  .join('')}
              </div>`
            : ''
        }
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function renderJustePrix() {
    const r = state.round;
    const revealed = state.phase === 'revealed';

    stage.innerHTML = `
      <div class="card tv-round-card" style="justify-content:center;gap:20px;">
        <div style="display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;">
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} réponse(s)
          </span>
          <span class="badge" style="font-size:0.95rem;">
            🧒 4 choix enfants • 🧑 6 choix adultes
          </span>
        </div>

        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}

        <div class="tv-question-title" style="padding:8px 24px;">${esc(r.question)}</div>

        <div class="tv-options-grid-3">
          ${r.options
            .map((opt, idx) => {
              const cls = revealed ? (opt === r.answer ? 'correct' : 'dimmed') : '';
              const stat = revealed && r.adultStats ? `<span class="badge">${r.adultStats[idx]} vote(s)</span>` : '';
              return `<div class="tv-option opt-color-${idx % 6} ${cls}"><span>${esc(opt)}</span>${stat}</div>`;
            })
            .join('')}
        </div>

        ${revealed && r.funFact ? `<div class="tv-reveal-banner">✨ ${esc(r.funFact)}</div>` : ''}
        ${renderScoreStrip()}
      </div>
    `;
    if (!revealed) startTimerLoop();
  }

  function stopDeezerAudio() {
    if (currentDeezerAudio) {
      try {
        currentDeezerAudio.pause();
        currentDeezerAudio.src = '';
      } catch {}
      currentDeezerAudio = null;
    }
    currentDeezerTrackKey = null;
  }

  function ensureDeezerPlayback(trackKey, previewUrl, mutedFlag) {
    if (currentDeezerTrackKey === trackKey && currentDeezerAudio) {
      currentDeezerAudio.muted = mutedFlag;
      return;
    }
    stopDeezerAudio();
    const audio = new Audio(previewUrl);
    audio.muted = mutedFlag;
    audio.volume = 0.85;
    currentDeezerAudio = audio;
    currentDeezerTrackKey = trackKey;
    audio.addEventListener('playing', () => {
      const d = document.getElementById('dz-disc');
      if (d) d.classList.add('playing');
    });
    audio.addEventListener('pause', () => {
      const d = document.getElementById('dz-disc');
      if (d) d.classList.remove('playing');
    });
    audio.addEventListener('ended', () => {
      const d = document.getElementById('dz-disc');
      if (d) d.classList.remove('playing');
    });
    audio.play().catch(() => {
      const hint = document.getElementById('dz-play-btn');
      if (hint) hint.textContent = '▶️ Cliquez ici pour lancer le son';
    });
  }

  function renderDeezerOwner() {
    const r = state.round;
    const revealed = state.phase === 'revealed';
    const trackKey = `${state.roundIndex}_${r.trackId}`;

    if (audioStandby || state.audioEnabled === false) {
      stopDeezerAudio();
    } else if (!revealed) {
      ensureDeezerPlayback(trackKey, r.previewUrl, isMuted());
    } else if (currentDeezerAudio) {
      currentDeezerAudio.volume = 0.35;
    }

    const isPlayingNow = currentDeezerAudio && !currentDeezerAudio.paused;

    stage.innerHTML = `
      <div class="card tv-round-card" style="gap:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;">
          <div class="tv-question-title" style="text-align:left;flex:1;">
            ${revealed ? `🎉 C’était dans la playlist de ${esc(r.correctOwner)} !` : '🎧 À qui appartient cette chanson ?'}
          </div>
          <span class="badge badge-gold" style="font-size:1.05rem;">
            ${r.answeredCount} / ${r.totalPlayers} vote(s)
          </span>
        </div>

        ${!revealed ? `<div class="tv-timer-track"><div id="tv-timer-fill" class="tv-timer-fill" style="width:100%;"></div></div>` : ''}

        <div class="melody-stage" style="gap:16px;">
          ${
            revealed
              ? `
            <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap;justify-content:center;">
              ${r.cover ? `<img src="${esc(r.cover)}" alt="Pochette" style="width:190px;height:190px;border-radius:18px;box-shadow:0 16px 40px rgba(0,0,0,0.45);border:3px solid var(--gold-bright);" />` : ''}
              <div style="max-width:520px;text-align:left;">
                <div class="badge badge-gold" style="margin-bottom:8px;">Playlist : ${esc(r.playlistTitle)}</div>
                <div style="font-size:2rem;font-weight:900;color:var(--cream);">${esc(r.title)}</div>
                <div style="font-size:1.35rem;color:var(--gold-bright);margin-top:4px;">${esc(r.artist)}</div>
              </div>
            </div>`
              : `
            <div id="dz-disc" class="melody-disc ${isPlayingNow ? 'playing' : ''}" style="width:185px;height:185px;">🎧</div>
            <div class="row" style="gap:10px;">
              <button id="dz-play-btn" class="btn btn-gold">🔁 Réécouter l’extrait</button>
              <button id="dz-pause-btn" class="btn btn-sm">⏸️ Pause / Reprendre</button>
            </div>`
          }
        </div>

        <div class="${r.options.length > 4 ? 'tv-options-grid-3' : 'tv-options-grid'}">
          ${r.options
            .map((opt, idx) => {
              const cls = revealed ? (idx === r.correctIndex ? 'correct' : 'dimmed') : '';
              const stat = revealed && r.stats ? `<span class="badge">${r.stats[idx]} vote(s)</span>` : '';
              return `<div class="tv-option opt-color-${idx % 6} ${cls}"><span>👤 ${esc(opt)}</span>${stat}</div>`;
            })
            .join('')}
        </div>

        ${renderScoreStrip()}
      </div>
    `;

    document.getElementById('dz-play-btn')?.addEventListener('click', () => {
      ensureAudio();
      claimAudioOwnership();
      socket.emit('role:tv');
      if (!currentDeezerAudio || currentDeezerTrackKey !== trackKey) {
        ensureDeezerPlayback(trackKey, r.previewUrl, isMuted());
        return;
      }
      currentDeezerAudio.currentTime = 0;
      currentDeezerAudio.muted = isMuted();
      currentDeezerAudio.play().catch(() => {});
    });

    document.getElementById('dz-pause-btn')?.addEventListener('click', () => {
      if (!currentDeezerAudio) return;
      if (currentDeezerAudio.paused) currentDeezerAudio.play().catch(() => {});
      else currentDeezerAudio.pause();
    });

    if (!revealed) startTimerLoop();
  }

  function render() {
    if (!state) return;
    if (state.audioEnabled === true) {
      audioStandby = false;
    } else if (state.audioEnabled === false) {
      audioStandby = true;
      stopDeezerAudio();
      stopMelody();
    }
    if (state.mode !== 'deezer_owner') {
      stopDeezerAudio();
    }
    modeBadge.textContent = MODE_LABELS[state.mode] || state.mode;
    btnBackLobby.style.display = state.mode === 'lobby' ? 'none' : 'inline-flex';
    if (state.totalRounds > 0 && !['lobby', 'podium', 'buzzer'].includes(state.mode)) {
      roundBadge.style.display = 'inline-flex';
      roundBadge.textContent = `Manche ${state.roundIndex} / ${state.totalRounds}`;
      btnNextRound.style.display = 'inline-flex';
      btnNextRound.textContent =
        state.roundIndex >= state.totalRounds ? '🏆 Voir le podium' : '➡️ Question suivante';
    } else {
      roundBadge.style.display = 'none';
      btnNextRound.style.display = 'none';
    }

    if (state.mode === 'podium') {
      if (!lastPodiumCelebrated) {
        lastPodiumCelebrated = true;
        burstConfetti();
      }
    } else {
      lastPodiumCelebrated = false;
    }

    switch (state.mode) {
      case 'lobby': renderLobby(); break;
      case 'photo_zoom': renderPhotoZoom(); break;
      case 'photo_year': renderPhotoYear(); break;
      case 'photo_order': renderPhotoOrder(); break;
      case 'trivia': renderTrivia(); break;
      case 'most_likely': renderMostLikely(); break;
      case 'true_false': renderTrueFalse(); break;
      case 'melody': renderMelody(); break;
      case 'count_fast': renderCountFast(); break;
      case 'juste_prix': renderJustePrix(); break;
      case 'deezer_owner': renderDeezerOwner(); break;
      case 'buzzer': renderBuzzer(); break;
      case 'podium': renderPodium(); break;
      default: renderLobby();
    }
  }
})();
