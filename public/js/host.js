(() => {
  const { esc, toast } = window.NoelCommon;
  const socket = io();

  let gameState = null;
  let info = null;
  let pollTimer = null;
  let pickerPopup = null;
  let lastDeezerCount = null;

  const netInfo = document.getElementById('net-info');
  const hostModeBadge = document.getElementById('host-mode-badge');
  const hostRoundBadge = document.getElementById('host-round-badge');
  const photoCountPill = document.getElementById('photo-count-pill');
  const liveBody = document.getElementById('live-controls-body');
  const playersList = document.getElementById('host-players-list');
  const playersCount = document.getElementById('players-count');

  const gBadge = document.getElementById('google-status-badge');
  const gForm = document.getElementById('google-config-form');
  const gClientId = document.getElementById('g-client-id');
  const gClientSecret = document.getElementById('g-client-secret');
  const gLoginBtn = document.getElementById('btn-google-login');
  const gDisconnectBtn = document.getElementById('btn-google-disconnect');
  const callbackDisplay = document.getElementById('callback-uri-display');
  const btnOpenPicker = document.getElementById('btn-open-picker');
  const pickerStatus = document.getElementById('picker-status');
  const pickerProgress = document.getElementById('picker-progress');
  const pickerProgressFill = document.getElementById('picker-progress-fill');
  const gallery = document.getElementById('photo-gallery');
  const galleryCount = document.getElementById('gallery-count');
  const dzForm = document.getElementById('deezer-add-form');
  const dzOwner = document.getElementById('dz-owner');
  const dzUrl = document.getElementById('dz-url');
  const dzSubmit = document.getElementById('dz-submit');
  const dzStatus = document.getElementById('deezer-status');
  const dzList = document.getElementById('deezer-playlists-list');
  const dzCountPill = document.getElementById('deezer-count-pill');

  const MODE_LABELS = {
    lobby: 'Salon d’accueil',
    photo_zoom: 'Zoom Mystère',
    photo_year: 'Quelle année ?',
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

  socket.on('connect', () => {
    socket.emit('role:host');
  });

  socket.on('game:state', (state) => {
    gameState = state;
    renderGameControls();
    renderPlayers();
    const dzCount = state.deezerCounts?.playlists ?? 0;
    if (lastDeezerCount !== null && dzCount !== lastDeezerCount) {
      loadDeezerPlaylists();
    }
    lastDeezerCount = dzCount;
  });

  socket.on('photos:progress', ({ current, total }) => {
    pickerProgress.style.display = 'block';
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    pickerProgressFill.style.width = `${pct}%`;
    pickerStatus.style.display = 'block';
    pickerStatus.textContent = `⏳ Mise en cache rapide des photos… ${current} / ${total}`;
  });

  // Notifications de retour OAuth
  const params = new URLSearchParams(window.location.search);
  if (params.get('googleConnected')) {
    toast('✅ Compte Google Photos connecté !');
    window.history.replaceState({}, '', '/host');
  } else if (params.get('googleError')) {
    toast(`❌ Google OAuth : ${params.get('googleError')}`, 5000);
    window.history.replaceState({}, '', '/host');
  }

  async function loadInfo() {
    const res = await fetch('/api/info');
    info = await res.json();
    netInfo.textContent = `Téléphones (Wi-Fi) : ${info.joinUrl}  •  Astuce Chromecast : caste l’onglet Écran TV depuis Chrome`;
  }

  async function loadGoogleStatus() {
    const res = await fetch('/api/google/status');
    const st = await res.json();
    callbackDisplay.textContent = st.redirectUri;

    if (st.isConnected) {
      gBadge.className = 'badge badge-green';
      gBadge.textContent = '✅ Connecté';
      gLoginBtn.style.display = 'inline-flex';
      gLoginBtn.textContent = '🔄 Reconnecter Google';
      gDisconnectBtn.style.display = 'inline-flex';
      btnOpenPicker.disabled = false;
    } else if (st.hasCredentials) {
      gBadge.className = 'badge badge-gold';
      gBadge.textContent = 'Identifiants prêts';
      gLoginBtn.style.display = 'inline-flex';
      gLoginBtn.textContent = '🔑 Se connecter avec Google';
      gDisconnectBtn.style.display = 'none';
      btnOpenPicker.disabled = true;
    } else {
      gBadge.className = 'badge badge-red';
      gBadge.textContent = 'Non configuré';
      gLoginBtn.style.display = 'none';
      gDisconnectBtn.style.display = 'none';
      btnOpenPicker.disabled = true;
    }
  }

  async function loadPhotos() {
    const res = await fetch('/api/photos');
    const data = await res.json();
    renderGallery(data.photos || []);
  }

  function renderGallery(list) {
    galleryCount.textContent = list.length;
    if (!list.length) {
      gallery.innerHTML = `<p class="muted" style="grid-column:1/-1;font-size:0.9rem;">Aucune photo pour l’instant. Utilise le bouton Google Photos Picker API ci-dessus, ajoute des fichiers locaux, ou charge le pack démo !</p>`;
      return;
    }

    gallery.innerHTML = list
      .map(
        (p) => `
      <div class="photo-item ${p.enabled ? '' : 'disabled'}" data-id="${esc(p.id)}">
        <img src="${esc(p.url)}" alt="${esc(p.filename)}" loading="lazy" />
        <div class="photo-item-body">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:0.78rem;">
            <span class="badge badge-gold" style="padding:2px 7px;font-size:0.72rem;">${esc(p.year || '?')}</span>
            <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
              <input type="checkbox" class="js-toggle" ${p.enabled ? 'checked' : ''} /> Actif
            </label>
          </div>
          <input type="text" class="js-caption" value="${esc(p.caption)}" placeholder="Légende / réponse (Zoom)" />
          <input type="text" class="js-hint" value="${esc(p.hint)}" placeholder="Indice optionnel" />
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span class="muted" style="font-size:0.72rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.dateLabel)}</span>
            <button type="button" class="btn btn-sm btn-red js-delete" style="padding:3px 7px;font-size:0.74rem;">✕</button>
          </div>
        </div>
      </div>`
      )
      .join('');

    gallery.querySelectorAll('.photo-item').forEach((card) => {
      const id = card.getAttribute('data-id');
      card.querySelector('.js-toggle').addEventListener('change', async (e) => {
        await fetch(`/api/photos/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: e.target.checked }),
        });
        card.classList.toggle('disabled', !e.target.checked);
      });

      let saveTimeout = null;
      const saveText = () => {
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(async () => {
          await fetch(`/api/photos/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              caption: card.querySelector('.js-caption').value,
              hint: card.querySelector('.js-hint').value,
            }),
          });
        }, 350);
      };
      card.querySelector('.js-caption').addEventListener('input', saveText);
      card.querySelector('.js-hint').addEventListener('input', saveText);

      card.querySelector('.js-delete').addEventListener('click', async () => {
        await fetch(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
        loadPhotos();
      });
    });
  }

  function renderGameControls() {
    if (!gameState) return;
    hostModeBadge.textContent = MODE_LABELS[gameState.mode] || gameState.mode;
    photoCountPill.textContent = `📸 ${gameState.photoCounts.total} photo(s) (${gameState.photoCounts.dated} datée(s))`;
    photoCountPill.className = gameState.photoCounts.total > 0 ? 'badge badge-green' : 'badge badge-red';

    if (gameState.totalRounds > 0 && !['lobby', 'podium', 'buzzer'].includes(gameState.mode)) {
      hostRoundBadge.style.display = 'inline-flex';
      hostRoundBadge.textContent = `Manche ${gameState.roundIndex} / ${gameState.totalRounds}`;
    } else {
      hostRoundBadge.style.display = 'none';
    }

    const secret = gameState.hostSecret;
    const isPlaying = gameState.phase === 'playing';
    const isRevealed = gameState.phase === 'revealed';

    if (gameState.mode === 'lobby') {
      liveBody.innerHTML = `<p class="muted">En attente des joueurs. Dès que tout le monde est connecté sur la télé, choisis un jeu ci-dessus !</p>`;
      return;
    }

    if (gameState.mode === 'podium') {
      liveBody.innerHTML = `
        <div class="row">
          <button id="hc-fanfare" class="btn btn-gold">🎺 Relancer la fanfare</button>
          <button id="hc-lobby" class="btn">🏠 Retour au salon</button>
        </div>`;
      document.getElementById('hc-fanfare')?.addEventListener('click', () => socket.emit('host:sound', { type: 'fanfare' }));
      document.getElementById('hc-lobby')?.addEventListener('click', () => socket.emit('host:lobby'));
      return;
    }

    if (gameState.mode === 'buzzer') {
      const first = gameState.buzzes[0];
      const resultBanner = gameState.lastBuzzerResult
        ? gameState.lastBuzzerResult.type === 'correct'
          ? `<div class="badge badge-green" style="font-size:0.95rem;padding:8px 14px;">🎉 +${gameState.lastBuzzerResult.points} pts accordés à ${esc(gameState.lastBuzzerResult.avatar)} ${esc(gameState.lastBuzzerResult.name)} !</div>`
          : `<div class="badge" style="font-size:0.92rem;padding:8px 14px;">↩️ Buzz de ${esc(gameState.lastBuzzerResult.avatar)} ${esc(gameState.lastBuzzerResult.name)} annulé</div>`
        : '';

      const activeActionsHtml = first
        ? `
          <div class="player-row" style="border:2px solid var(--gold);margin-bottom:10px;flex-wrap:wrap;">
            <span style="font-size:1.05rem;"><strong>${esc(first.avatar)} ${esc(first.name)}</strong> a la main !</span>
            <div class="row" style="gap:8px;">
              <button id="hc-buzz-ok" class="btn btn-green btn-sm">✅ Bonne réponse (+100)</button>
              <button id="hc-buzz-cancel" class="btn btn-red btn-sm">↩️ Annuler</button>
            </div>
          </div>`
        : '';

      const buzzHtml = gameState.buzzes.length
        ? gameState.buzzes
            .map(
              (b, idx) => `
          <div class="player-row">
            <span><strong>#${idx + 1}</strong> ${esc(b.avatar)} ${esc(b.name)} ${idx === 0 ? '<span class="badge badge-gold">1er</span>' : `<span class="muted">+${b.deltaMs} ms</span>`}</span>
            <div class="row" style="gap:6px;">
              <button class="btn btn-sm btn-green js-buzz-ok" data-p="${esc(b.playerId)}" title="Valider la réponse (+100)">✅ +100</button>
              <button class="btn btn-sm js-pts" data-p="${esc(b.playerId)}" data-d="50">+50</button>
              <button class="btn btn-sm btn-red js-pts" data-p="${esc(b.playerId)}" data-d="-25">-25</button>
              <button class="btn btn-sm js-buzz-cancel" data-p="${esc(b.playerId)}" title="Annuler ce buzz">↩️</button>
            </div>
          </div>`
            )
            .join('')
        : `<p class="muted">Personne n’a encore buzzé.</p>`;

      liveBody.innerHTML = `
        <div class="row" style="margin-bottom:10px;">
          <button id="hc-reset-buzz" class="btn btn-gold">↺ Tout réinitialiser</button>
          <button id="hc-lock-buzz" class="btn">${gameState.buzzerLocked ? '🔓 Déverrouiller' : '🔒 Verrouiller'}</button>
          ${resultBanner}
        </div>
        ${activeActionsHtml}
        <div style="display:flex;flex-direction:column;gap:8px;">${buzzHtml}</div>
      `;
      document.getElementById('hc-buzz-ok')?.addEventListener('click', () => socket.emit('host:buzzerJudge', { verdict: 'correct' }));
      document.getElementById('hc-buzz-cancel')?.addEventListener('click', () => socket.emit('host:buzzerJudge', { verdict: 'cancel' }));
      document.getElementById('hc-reset-buzz')?.addEventListener('click', () => socket.emit('host:resetBuzzers', { unlock: true }));
      document.getElementById('hc-lock-buzz')?.addEventListener('click', () => socket.emit('host:setBuzzerLocked', { locked: !gameState.buzzerLocked }));
      liveBody.querySelectorAll('.js-buzz-ok').forEach((btn) => {
        btn.addEventListener('click', () => {
          socket.emit('host:buzzerJudge', { verdict: 'correct', playerId: btn.getAttribute('data-p') });
        });
      });
      liveBody.querySelectorAll('.js-buzz-cancel').forEach((btn) => {
        btn.addEventListener('click', () => {
          socket.emit('host:buzzerJudge', { verdict: 'cancel', playerId: btn.getAttribute('data-p') });
        });
      });
      bindPointButtons();
      return;
    }

    if (gameState.mode === 'photo_zoom') {
      const active = gameState.buzzes[0];
      const previewUrl = gameState.round?.photoUrl || '';
      liveBody.innerHTML = `
        <div class="host-secret-box" style="margin-bottom:12px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
          ${
            previewUrl
              ? `<img src="${esc(previewUrl)}" alt="Aperçu animateur" style="width:170px;height:120px;object-fit:cover;border-radius:12px;border:2px solid var(--gold);background:#0a1712;flex-shrink:0;" />`
              : ''
          }
          <div style="min-width:180px;flex:1;">
            <strong>🔒 Info privée (animateur uniquement) :</strong><br/>
            Réponse : <strong>${esc(secret?.caption || 'Sans légende')}</strong><br/>
            Date : <strong>${esc(secret?.dateLabel || 'Inconnue')}</strong><br/>
            ${secret?.hint ? `Indice : ${esc(secret.hint)}` : '<span class="muted">Aucun indice saisi pour cette photo.</span>'}
          </div>
        </div>

        ${
          active && isPlaying
            ? `
          <div class="player-row" style="border:2px solid var(--gold);margin-bottom:12px;">
            <span style="font-size:1.1rem;"><strong>${esc(active.avatar)} ${esc(active.name)}</strong> a buzzé !</span>
            <div class="row" style="gap:8px;">
              <button id="hc-zoom-ok" class="btn btn-green btn-sm">✅ Bonne réponse</button>
              <button id="hc-zoom-ko" class="btn btn-red btn-sm">❌ Mauvaise (-20)</button>
            </div>
          </div>`
            : ''
        }

        <div class="row">
          ${isPlaying ? `<button id="hc-hint" class="btn btn-sm">💡 Afficher / masquer indice</button>` : ''}
          ${isPlaying ? `<button id="hc-reveal" class="btn btn-blue btn-sm">👁️ Révéler la photo</button>` : ''}
          ${isPlaying ? `<button id="hc-reset-buzz" class="btn btn-sm">↺ Débloquer buzzers</button>` : ''}
          <button id="hc-next" class="btn btn-gold">${gameState.roundIndex >= gameState.totalRounds ? '🏆 Voir le podium' : '➡️ Photo suivante'}</button>
        </div>
      `;

      document.getElementById('hc-zoom-ok')?.addEventListener('click', () => socket.emit('host:zoomJudge', { verdict: 'correct' }));
      document.getElementById('hc-zoom-ko')?.addEventListener('click', () => socket.emit('host:zoomJudge', { verdict: 'wrong' }));
      document.getElementById('hc-hint')?.addEventListener('click', () => socket.emit('host:toggleHint'));
      document.getElementById('hc-reveal')?.addEventListener('click', () => socket.emit('host:reveal'));
      document.getElementById('hc-reset-buzz')?.addEventListener('click', () => socket.emit('host:resetBuzzers', { unlock: true, clearBlocked: true }));
      document.getElementById('hc-next')?.addEventListener('click', () => socket.emit('host:nextRound'));
      return;
    }

    if (gameState.mode === 'melody') {
      const active = gameState.buzzes[0];
      liveBody.innerHTML = `
        <div class="host-secret-box" style="margin-bottom:12px;">
          <strong>🔒 Mélodie secrète (animateur) :</strong><br/>
          <strong>🎶 ${esc(secret?.title || '')}</strong>
        </div>
        ${
          active && isPlaying
            ? `
          <div class="player-row" style="border:2px solid var(--gold);margin-bottom:12px;flex-wrap:wrap;">
            <span style="font-size:1.1rem;"><strong>${esc(active.avatar)} ${esc(active.name)}</strong> a buzzé !</span>
            <div class="row" style="gap:8px;">
              <button id="hc-mel-ok" class="btn btn-green btn-sm">✅ Bonne réponse</button>
              <button id="hc-mel-ko" class="btn btn-red btn-sm">❌ Mauvaise (-20)</button>
            </div>
          </div>`
            : ''
        }
        <div class="row">
          ${isPlaying ? `<button id="hc-mel-replay" class="btn btn-sm">🔁 Réécouter</button>` : ''}
          ${isPlaying ? `<button id="hc-reveal" class="btn btn-blue btn-sm">👁️ Révéler le titre</button>` : ''}
          <button id="hc-next" class="btn btn-gold">${gameState.roundIndex >= gameState.totalRounds ? '🏆 Voir le podium' : '➡️ Mélodie suivante'}</button>
        </div>
      `;
      document.getElementById('hc-mel-ok')?.addEventListener('click', () => socket.emit('host:zoomJudge', { verdict: 'correct' }));
      document.getElementById('hc-mel-ko')?.addEventListener('click', () => socket.emit('host:zoomJudge', { verdict: 'wrong' }));
      document.getElementById('hc-mel-replay')?.addEventListener('click', () => socket.emit('host:replayMelody'));
      document.getElementById('hc-reveal')?.addEventListener('click', () => socket.emit('host:reveal'));
      document.getElementById('hc-next')?.addEventListener('click', () => socket.emit('host:nextRound'));
      return;
    }

    // photo_year, photo_order, trivia, most_likely, true_false, count_fast, juste_prix
    let secretHtml = '';
    if (gameState.mode === 'photo_year' && secret) {
      secretHtml = `Année correcte : <strong>${esc(secret.correctYear)}</strong> (${esc(secret.dateLabel)})`;
    } else if (gameState.mode === 'photo_order' && secret) {
      secretHtml = `<strong>${esc(secret.correctLabel)}</strong><br/>A : ${esc(secret.dateLabelA)} • B : ${esc(secret.dateLabelB)}`;
    } else if (gameState.mode === 'trivia' && secret) {
      secretHtml = `Réponse : <strong>${esc(secret.correctOption)}</strong><br/><span class="muted">${esc(secret.funFact || '')}</span>`;
    } else if (gameState.mode === 'most_likely' && secret) {
      secretHtml = `Question : <strong>${esc(secret.question)}</strong><br/><span class="muted">La majorité remporte +100 pts !</span>`;
    } else if (gameState.mode === 'true_false' && secret) {
      secretHtml = `Réponse : <strong>${esc(secret.correctLabel)}</strong><br/><span class="muted">${esc(secret.explanation || '')}</span>`;
    } else if (gameState.mode === 'count_fast' && secret) {
      secretHtml = `À compter : <strong>${esc(secret.targetEmoji)}</strong> → Réponse : <strong>${esc(secret.targetCount)}</strong>`;
    } else if (gameState.mode === 'juste_prix' && secret) {
      secretHtml = `Juste prix : <strong>${esc(secret.answer)}</strong><br/><span class="muted">${esc(secret.funFact || '')}</span>`;
    } else if (gameState.mode === 'deezer_owner' && secret) {
      secretHtml = `Playlist de : <strong>${esc(secret.ownerName)}</strong> (${esc(secret.playlistTitle)})<br/>🎶 <strong>${esc(secret.title)}</strong> — ${esc(secret.artist)}`;
    }

    liveBody.innerHTML = `
      <div class="host-secret-box" style="margin-bottom:12px;">
        <strong>🔒 Info privée :</strong><br/>${secretHtml}
      </div>
      <div class="row" style="justify-content:space-between;">
        <span class="badge">${gameState.answersCount || 0} réponse(s) reçue(s)</span>
        <div class="row">
          ${isPlaying ? `<button id="hc-reveal" class="btn btn-blue">👁️ Révéler maintenant</button>` : ''}
          <button id="hc-next" class="btn btn-gold">${gameState.roundIndex >= gameState.totalRounds ? '🏆 Voir le podium' : '➡️ Question suivante'}</button>
        </div>
      </div>
    `;
    document.getElementById('hc-reveal')?.addEventListener('click', () => socket.emit('host:reveal'));
    document.getElementById('hc-next')?.addEventListener('click', () => socket.emit('host:nextRound'));
  }

  function renderPlayers() {
    if (!gameState) return;
    playersCount.textContent = gameState.players.length;
    if (!gameState.players.length) {
      playersList.innerHTML = `<p class="muted" style="font-size:0.9rem;">Aucun joueur connecté pour le moment.</p>`;
      return;
    }

    playersList.innerHTML = gameState.players
      .map(
        (p) => `
      <div class="player-row" style="opacity:${p.online ? 1 : 0.55};flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:1.25rem;">${esc(p.avatar)}</span>
          <strong>${esc(p.name)}</strong>
          <button class="btn btn-sm js-age" data-p="${esc(p.id)}" data-age="${p.ageGroup === 'kid' ? 'adult' : 'kid'}" title="Changer Enfant / Adulte" style="padding:3px 8px;font-size:0.76rem;">
            ${p.ageGroup === 'kid' ? '🧒 Enfant' : '🧑 Adulte'}
          </button>
          <span class="badge badge-gold">${p.score} pts</span>
        </div>
        <div class="row" style="gap:5px;">
          <button class="btn btn-sm btn-green js-pts" data-p="${esc(p.id)}" data-d="50">+50</button>
          <button class="btn btn-sm btn-red js-pts" data-p="${esc(p.id)}" data-d="-25">-25</button>
          <button class="btn btn-sm js-kick" data-p="${esc(p.id)}" title="Retirer">✕</button>
        </div>
      </div>`
      )
      .join('');

    bindPointButtons();
    playersList.querySelectorAll('.js-age').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('host:setPlayerAgeGroup', {
          playerId: btn.getAttribute('data-p'),
          ageGroup: btn.getAttribute('data-age'),
        });
      });
    });
    playersList.querySelectorAll('.js-kick').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('host:kickPlayer', { playerId: btn.getAttribute('data-p') });
      });
    });
  }

  function bindPointButtons() {
    document.querySelectorAll('.js-pts').forEach((btn) => {
      btn.addEventListener('click', () => {
        socket.emit('host:adjustScore', {
          playerId: btn.getAttribute('data-p'),
          delta: Number(btn.getAttribute('data-d')),
        });
      });
    });
  }

  // Actions globales
  document.querySelectorAll('[data-start]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-start');
      const rounds = Number(document.getElementById('rounds-input').value) || 8;
      socket.emit('host:startGame', { mode, rounds }, (resp) => {
        if (resp && !resp.ok) toast(resp.error || 'Impossible de lancer le jeu.', 4500);
      });
    });
  });

  document.getElementById('btn-back-lobby').addEventListener('click', () => socket.emit('host:lobby'));
  document.getElementById('btn-show-podium').addEventListener('click', () => socket.emit('host:podium'));
  document.getElementById('btn-reset-scores').addEventListener('click', () => {
    if (confirm('Remettre tous les scores à 0 ?')) socket.emit('host:resetScores');
  });

  document.getElementById('btn-copy-play').addEventListener('click', () => {
    if (!info?.joinUrl) return;
    navigator.clipboard?.writeText(info.joinUrl).then(() => toast('Lien téléphones copié !'));
  });

  document.getElementById('btn-copy-callback').addEventListener('click', () => {
    navigator.clipboard?.writeText(callbackDisplay.textContent).then(() => toast('URI de redirection copiée !'));
  });

  // Config Google OAuth
  gForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/google/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: gClientId.value.trim(),
        clientSecret: gClientSecret.value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Erreur d’enregistrement');
      return;
    }
    toast('✅ Identifiants Google enregistrés !');
    gClientSecret.value = '';
    loadGoogleStatus();
  });

  gDisconnectBtn.addEventListener('click', async () => {
    await fetch('/api/google/disconnect', { method: 'POST' });
    toast('Compte Google déconnecté.');
    loadGoogleStatus();
  });

  // Google Photos Picker API flow
  btnOpenPicker.addEventListener('click', async () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    btnOpenPicker.disabled = true;
    pickerProgress.style.display = 'none';
    pickerStatus.style.display = 'block';
    pickerStatus.textContent = '⏳ Création de la session Google Photos Picker…';

    try {
      const res = await fetch('/api/google/picker/session', { method: 'POST' });
      const session = await res.json();
      if (!res.ok) throw new Error(session.error || 'Impossible de créer la session Picker');

      pickerPopup = window.open(session.pickerUri, 'google_photos_picker', 'width=1050,height=760');
      pickerStatus.innerHTML = `🪟 Sélectionne tes photos dans la fenêtre Google Photos ouverte (ou <a href="${esc(session.pickerUri)}" target="_blank" style="color:var(--gold-bright);">rouvre le sélecteur ici</a>), puis clique sur <strong>Terminé</strong>.`;

      const intervalMs = 2500;
      pollTimer = setInterval(async () => {
        try {
          const check = await fetch(`/api/google/picker/session/${encodeURIComponent(session.id)}`);
          const st = await check.json();
          if (!check.ok) throw new Error(st.error || 'Erreur de suivi Picker');

          if (st.mediaItemsSet) {
            clearInterval(pollTimer);
            pollTimer = null;
            if (pickerPopup && !pickerPopup.closed) {
              try { pickerPopup.close(); } catch {}
            }
            pickerStatus.textContent = '✅ Sélection reçue ! Récupération rapide des photos…';
            pickerProgress.style.display = 'block';
            pickerProgressFill.style.width = '5%';

            const impRes = await fetch(`/api/google/picker/session/${encodeURIComponent(session.id)}/import`, {
              method: 'POST',
            });
            const imp = await impRes.json();
            if (!impRes.ok) throw new Error(imp.error || 'Erreur lors de l’import');

            let msg = `🎉 ${imp.importedCount} photo(s) ajoutée(s) depuis Google Photos !`;
            if (imp.skippedVideos > 0) msg += ` (${imp.skippedVideos} vidéo(s) ignorée(s))`;
            if (imp.errors?.length) msg += ` — ${imp.errors.length} erreur(s).`;
            pickerStatus.textContent = msg;
            pickerProgressFill.style.width = '100%';
            renderGallery(imp.photos || []);
            toast(`🎉 ${imp.importedCount} photo(s) prête(s) !`);
            btnOpenPicker.disabled = false;
          }
        } catch (err) {
          clearInterval(pollTimer);
          pollTimer = null;
          pickerStatus.textContent = `❌ ${err.message}`;
          btnOpenPicker.disabled = false;
        }
      }, intervalMs);
    } catch (err) {
      pickerStatus.textContent = `❌ ${err.message}`;
      btnOpenPicker.disabled = false;
    }
  });

  // Upload local fallback
  document.getElementById('local-upload-input').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => {
      fd.append('photos', f);
      fd.append('lastModified', String(f.lastModified || Date.now()));
    });
    const res = await fetch('/api/photos/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Erreur upload');
      return;
    }
    toast(`📁 ${data.added.length} photo(s) ajoutée(s) !`);
    renderGallery(data.photos || []);
    e.target.value = '';
  });

  document.getElementById('btn-load-demo').addEventListener('click', async () => {
    const res = await fetch('/api/photos/demo', { method: 'POST' });
    const data = await res.json();
    renderGallery(data.photos || []);
    toast(`🎁 Pack démo prêt (${data.added} ajoutée(s)) !`);
  });

  document.getElementById('btn-clear-photos').addEventListener('click', async () => {
    if (!confirm('Supprimer toutes les photos importées du jeu ?')) return;
    const res = await fetch('/api/photos/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    renderGallery(data.photos || []);
    toast('Galerie vidée.');
  });

  async function loadDeezerPlaylists() {
    const res = await fetch('/api/deezer/playlists');
    const data = await res.json();
    renderDeezerPlaylists(data.playlists || []);
  }

  function renderDeezerPlaylists(list) {
    const ownersCount = new Set(list.map((p) => p.ownerName)).size;
    dzCountPill.textContent = `${list.length} playlist(s) • ${ownersCount} personne(s)`;
    dzCountPill.className = ownersCount >= 2 ? 'badge badge-green' : ownersCount === 1 ? 'badge badge-gold' : 'badge badge-red';

    if (!list.length) {
      dzList.innerHTML = `<p class="muted" style="font-size:0.86rem;">Aucune playlist ajoutée. Ajoute au moins 1 playlist (depuis un téléphone ou ici) pour tester !</p>`;
      return;
    }

    dzList.innerHTML = list
      .map(
        (pl) => {
          const isSpotify = pl.source === 'spotify';
          const srcBadge = isSpotify
            ? `<span class="badge badge-green" style="padding:1px 6px;font-size:0.68rem;">Spotify</span>`
            : `<span class="badge" style="padding:1px 6px;font-size:0.68rem;">Deezer</span>`;
          const countText =
            isSpotify && pl.totalSourceTracks && pl.totalSourceTracks > pl.trackCount
              ? `${pl.trackCount} / ${pl.totalSourceTracks} titres trouvés`
              : `${pl.trackCount} titre(s) avec extrait 30 s`;
          return `
      <div class="player-row" data-dz-id="${esc(pl.id)}" style="flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
          ${pl.cover ? `<img src="${esc(pl.cover)}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover;" />` : `<span style="font-size:1.4rem;">🎧</span>`}
          <div style="min-width:0;flex:1;">
            <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px;">
              <span>${esc(pl.playlistTitle)}</span>${srcBadge}
            </div>
            <div class="muted" style="font-size:0.78rem;">${countText}</div>
          </div>
        </div>
        <div class="row" style="gap:6px;">
          <input type="text" class="js-dz-owner" value="${esc(pl.ownerName)}" maxlength="24" style="width:110px;padding:6px 8px;font-size:0.84rem;" />
          <button type="button" class="btn btn-sm btn-red js-dz-del" style="padding:5px 8px;">✕</button>
        </div>
      </div>`;
        }
      )
      .join('');

    dzList.querySelectorAll('[data-dz-id]').forEach((row) => {
      const id = row.getAttribute('data-dz-id');
      let t = null;
      row.querySelector('.js-dz-owner').addEventListener('input', (e) => {
        clearTimeout(t);
        t = setTimeout(async () => {
          const val = e.target.value.trim();
          if (!val) return;
          await fetch(`/api/deezer/playlists/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ownerName: val }),
          });
        }, 400);
      });
      row.querySelector('.js-dz-del').addEventListener('click', async () => {
        await fetch(`/api/deezer/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
        loadDeezerPlaylists();
      });
    });
  }

  dzForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ownerName = dzOwner.value.trim();
    const url = dzUrl.value.trim();
    if (!ownerName || !url) {
      toast('Indique un prénom et un lien Deezer.');
      return;
    }
    dzSubmit.disabled = true;
    dzStatus.style.display = 'block';
    dzStatus.textContent = /spotify/i.test(url)
      ? '⏳ Lecture Spotify & recherche des extraits audio…'
      : '⏳ Récupération de la playlist Deezer…';
    try {
      const res = await fetch('/api/deezer/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerName, url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur playlist');
      const foundInfo =
        data.playlist.source === 'spotify' && data.playlist.totalSourceTracks > data.playlist.trackCount
          ? `${data.playlist.trackCount} / ${data.playlist.totalSourceTracks} titres trouvés`
          : `${data.playlist.trackCount} titres`;
      dzStatus.textContent = `✅ Playlist « ${data.playlist.playlistTitle} » ajoutée pour ${data.playlist.ownerName} (${foundInfo}) !`;
      dzOwner.value = '';
      dzUrl.value = '';
      renderDeezerPlaylists(data.playlists || []);
      toast(`🎧 Playlist de ${data.playlist.ownerName} ajoutée !`);
    } catch (err) {
      dzStatus.textContent = `❌ ${err.message}`;
    } finally {
      dzSubmit.disabled = false;
    }
  });

  loadInfo();
  loadGoogleStatus();
  loadPhotos();
  loadDeezerPlaylists();
})();
