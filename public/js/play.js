(() => {
  const { esc, ensureAudio, playSound, initSnow, burstConfetti, toast } = window.NoelCommon;
  initSnow();

  const AVATARS = ['🎅', '🤶', '🧝', '🦌', '⛄', '🎄', '🎁', '🍪', '🧦', '⭐', '🐻', '🐧'];
  const STORAGE_KEY = 'noel_famille_player_v1';

  const socket = io();
  const header = document.getElementById('play-header');
  const main = document.getElementById('play-main');
  const meAvatar = document.getElementById('me-avatar');
  const meName = document.getElementById('me-name');
  const meRank = document.getElementById('me-rank');
  const meScore = document.getElementById('me-score');

  let saved = loadSaved();
  let selectedAvatar = saved?.avatar || AVATARS[0];
  let selectedAgeGroup = saved?.ageGroup || 'adult';
  let isJoined = false;
  let state = null;
  let podiumDone = false;

  function loadSaved() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch {
      return null;
    }
  }

  function persist(data) {
    saved = data;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {}
  }

  socket.on('connect', () => {
    if (saved?.playerId && saved?.name && saved?.ageGroup) {
      socket.emit('player:join', {
        playerId: saved.playerId,
        name: saved.name,
        avatar: saved.avatar || selectedAvatar,
        ageGroup: saved.ageGroup,
      });
    } else {
      renderJoinForm();
    }
  });

  socket.on('player:registered', ({ playerId, ageGroup }) => {
    isJoined = true;
    selectedAgeGroup = ageGroup || selectedAgeGroup;
    persist({
      playerId,
      name: saved?.name || '',
      avatar: selectedAvatar,
      ageGroup: selectedAgeGroup,
    });
  });

  socket.on('player:error', ({ message }) => {
    toast(message || 'Erreur de connexion');
  });

  socket.on('player:kicked', () => {
    isJoined = false;
    state = null;
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    saved = null;
    header.style.display = 'none';
    renderJoinForm();
    toast('Tu as été retiré de la partie.');
  });

  socket.on('player:state', (nextState) => {
    state = nextState;
    isJoined = true;
    header.style.display = 'flex';
    meAvatar.textContent = nextState.me.avatar;
    meName.textContent = nextState.me.name;
    meRank.textContent = `#${nextState.me.rank}`;
    meScore.textContent = `${nextState.me.score} pts`;
    renderGame();
  });

  function renderJoinForm() {
    header.style.display = 'none';
    main.innerHTML = `
      <section class="card panel pop-in" style="padding:24px;text-align:center;">
        <div style="font-size:3rem;">🎄</div>
        <h1 style="font-size:1.7rem;color:var(--gold-bright);">Noël en Famille</h1>
        <p class="muted">Rejoins la partie sur la télé !</p>

        <div class="field" style="text-align:left;margin-top:8px;">
          <label for="player-name-input">Ton prénom ou équipe</label>
          <input id="player-name-input" type="text" maxlength="20" placeholder="Ex : Mamie, Léo, Les Lutins…" value="${esc(saved?.name || '')}" autocomplete="off" />
        </div>

        <div class="field" style="text-align:left;">
          <label>Tu es…</label>
          <div class="age-toggle">
            <button type="button" class="age-btn ${selectedAgeGroup === 'kid' ? 'selected' : ''}" data-age="kid">🧒 Enfant</button>
            <button type="button" class="age-btn ${selectedAgeGroup === 'adult' ? 'selected' : ''}" data-age="adult">🧑 Adulte</button>
          </div>
          <div class="muted" style="font-size:0.78rem;">Utilisé pour adapter la difficulté dans « Le Juste Prix » (4 choix enfants / 6 choix adultes).</div>
        </div>

        <div class="field" style="text-align:left;">
          <label>Choisis ton avatar</label>
          <div class="avatar-grid">
            ${AVATARS.map(
              (av) => `<button type="button" class="avatar-btn ${av === selectedAvatar ? 'selected' : ''}" data-av="${esc(av)}">${esc(av)}</button>`
            ).join('')}
          </div>
        </div>

        <button id="btn-join" class="btn btn-gold" style="width:100%;font-size:1.15rem;padding:15px;margin-top:6px;">
          🎉 Rejoindre le jeu
        </button>
      </section>
    `;

    main.querySelectorAll('[data-age]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAgeGroup = btn.getAttribute('data-age');
        main.querySelectorAll('[data-age]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    main.querySelectorAll('[data-av]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedAvatar = btn.getAttribute('data-av');
        main.querySelectorAll('[data-av]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    const input = document.getElementById('player-name-input');
    const joinBtn = document.getElementById('btn-join');

    function submit() {
      ensureAudio();
      const name = input.value.trim();
      if (!name) {
        toast('Entre ton prénom !');
        input.focus();
        return;
      }
      persist({ playerId: saved?.playerId || '', name, avatar: selectedAvatar, ageGroup: selectedAgeGroup });
      socket.emit('player:join', {
        playerId: saved?.playerId || '',
        name,
        avatar: selectedAvatar,
        ageGroup: selectedAgeGroup,
      });
    }

    joinBtn.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
  }

  function renderBuzzerScreen(title, subtitle) {
    const buzzRank = state.buzzRank;
    const locked = state.buzzerLocked;
    const blocked = state.blocked;
    const won = buzzRank === 1;
    const disabled = locked || blocked || buzzRank !== null;

    let label = 'BUZZ !';
    let statusHtml = `<p class="muted" style="text-align:center;">${esc(subtitle)}</p>`;

    if (won) {
      label = '1er !';
      statusHtml = `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">🎉 C’EST TOI ! Réponds à voix haute !</div>`;
    } else if (buzzRank) {
      label = `#${buzzRank}`;
      statusHtml = `<div class="badge badge-gold" style="font-size:1rem;padding:9px 16px;margin:0 auto;">Tu as buzzé en #${buzzRank}</div>`;
    } else if (blocked) {
      label = '⏳';
      statusHtml = `<div class="badge badge-red" style="font-size:0.98rem;padding:9px 16px;margin:0 auto;">Déjà essayé sur cette photo</div>`;
    } else if (locked) {
      label = '🔒';
      const w = state.buzzWinner;
      statusHtml = w
        ? `<div class="badge badge-gold" style="font-size:0.98rem;padding:9px 16px;margin:0 auto;">${esc(w.avatar)} ${esc(w.name)} a la main !</div>`
        : `<div class="badge" style="font-size:0.98rem;padding:9px 16px;margin:0 auto;">Buzzer en pause</div>`;
    }

    main.innerHTML = `
      <div style="text-align:center;display:flex;flex-direction:column;gap:14px;">
        <h2 style="font-size:1.4rem;color:var(--gold-bright);">${esc(title)}</h2>
        ${statusHtml}
        <button id="big-buzz-btn" class="big-buzzer ${won ? 'won' : ''}" ${disabled ? 'disabled' : ''}>
          ${esc(label)}
        </button>
      </div>
    `;

    const btn = document.getElementById('big-buzz-btn');
    if (btn && !disabled) {
      const fire = (e) => {
        e.preventDefault();
        ensureAudio();
        playSound('buzz');
        navigator.vibrate?.([70, 30, 120]);
        socket.emit('player:buzz');
      };
      btn.addEventListener('pointerdown', fire);
    }
  }

  function renderOptionsScreen(title, options, labels = null) {
    const my = state.myAnswer;
    const revealed = state.phase === 'revealed';
    const r = state.round;

    let feedback = `<p class="muted" style="text-align:center;">Choisis ta réponse !</p>`;
    if (revealed && my) {
      feedback = my.correct
        ? `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">✅ Bravo ! +${my.pointsAwarded} pts</div>`
        : `<div class="badge badge-red" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">❌ Raté cette fois !</div>`;
    } else if (my) {
      feedback = `<div class="badge badge-gold" style="font-size:0.95rem;padding:9px 14px;margin:0 auto;">✓ Choix enregistré — touche un autre bouton pour changer</div>`;
    } else if (revealed) {
      feedback = `<div class="badge" style="font-size:1rem;padding:9px 16px;margin:0 auto;">Temps écoulé !</div>`;
    }

    main.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <h2 style="text-align:center;color:var(--gold-bright);font-size:1.25rem;">${esc(title)}</h2>
        ${feedback}
        <div class="play-options">
          ${options
            .map((opt, idx) => {
              const isSelected = my && my.choice === idx;
              const isCorrect = revealed && r?.correctIndex === idx;
              const dimmed = (revealed && !isCorrect) || (!revealed && my && !isSelected);
              const prefix = labels ? `${labels[idx]} ` : '';
              return `
                <button
                  type="button"
                  class="play-opt-btn opt-color-${idx % 4} ${isSelected ? 'selected' : ''} ${isCorrect ? 'correct' : ''} ${dimmed ? 'dimmed' : ''}"
                  data-choice="${idx}"
                  ${revealed ? 'disabled' : ''}
                >
                  ${esc(prefix)}${esc(opt)}
                </button>`;
            })
            .join('')}
        </div>
      </div>
    `;

    main.querySelectorAll('[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ensureAudio();
        playSound('click');
        navigator.vibrate?.(40);
        const choice = Number(btn.getAttribute('data-choice'));
        socket.emit('player:answer', { choice });
      });
    });
  }

  function renderGame() {
    if (!state) return;

    if (state.mode !== 'podium') podiumDone = false;

    if (state.mode === 'lobby') {
      const activeInput = document.getElementById('play-dz-url');
      if (activeInput && document.activeElement === activeInput) {
        return; // Ne pas interrompre la saisie du lien Deezer
      }
      const prevUrl = activeInput ? activeInput.value : '';
      const ageLabel = state.me.ageGroup === 'kid' ? '🧒 Enfant' : '🧑 Adulte';
      const pl = state.myDeezerPlaylist;
      const dzBlock = pl
        ? `
          <div style="border-top:1px solid rgba(255,255,255,0.14);padding-top:14px;display:flex;flex-direction:column;gap:8px;">
            <div style="font-weight:800;color:var(--gold-bright);">🎧 Ta playlist ${pl.source === 'spotify' ? 'Spotify' : 'Deezer'} est prête !</div>
            <div class="player-row" style="text-align:left;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                ${pl.cover ? `<img src="${esc(pl.cover)}" alt="" style="width:40px;height:40px;border-radius:8px;object-fit:cover;" />` : '<span>🎶</span>'}
                <div style="min-width:0;">
                  <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(pl.playlistTitle)}</div>
                  <div class="muted" style="font-size:0.78rem;">${pl.source === 'spotify' && pl.totalSourceTracks > pl.trackCount ? `${pl.trackCount} / ${pl.totalSourceTracks} titres trouvés` : `${pl.trackCount} titre(s)`}</div>
                </div>
              </div>
              <button type="button" id="btn-pl-remove" class="btn btn-sm btn-red" style="padding:6px 10px;">✕</button>
            </div>
          </div>`
        : `
          <div style="border-top:1px solid rgba(255,255,255,0.14);padding-top:14px;display:flex;flex-direction:column;gap:8px;text-align:left;">
            <div style="font-weight:800;color:var(--gold-bright);text-align:center;">🎧 Ajoute ta playlist Deezer ou Spotify (optionnel)</div>
            <div class="muted" style="font-size:0.78rem;text-align:center;">
              Pour le jeu <em>« À qui la chanson ? »</em> : passe ta playlist en <strong>publique</strong> → <em>Partager → Copier le lien</em>.
            </div>
            <input id="play-dz-url" type="text" placeholder="Colle ton lien Deezer ou Spotify ici…" autocomplete="off" value="${esc(prevUrl)}" />
            <button type="button" id="btn-pl-add" class="btn btn-gold btn-sm" style="width:100%;padding:11px;">+ Envoyer ma playlist</button>
            <div id="play-dz-status" class="muted" style="font-size:0.8rem;text-align:center;display:none;"></div>
          </div>`;

      main.innerHTML = `
        <section class="card panel pop-in" style="text-align:center;padding:24px 18px;">
          <div style="font-size:3rem;">${esc(state.me.avatar)}</div>
          <h2 style="font-size:1.45rem;color:var(--gold-bright);justify-content:center;">Bienvenue ${esc(state.me.name)} !</h2>
          <div class="badge badge-gold" style="margin:0 auto;">${ageLabel}</div>
          <p class="muted" style="font-size:0.92rem;">Regarde la télé : l’animateur va bientôt lancer le premier jeu. 🎄</p>
          ${dzBlock}
          <button id="btn-change-profile" class="btn btn-sm" style="margin:6px auto 0;">Modifier prénom / profil / avatar</button>
        </section>
      `;

      document.getElementById('btn-change-profile')?.addEventListener('click', () => {
        selectedAgeGroup = state.me.ageGroup || selectedAgeGroup;
        renderJoinForm();
      });

      document.getElementById('btn-pl-remove')?.addEventListener('click', async () => {
        if (!pl?.id) return;
        await fetch(`/api/deezer/playlists/${encodeURIComponent(pl.id)}`, { method: 'DELETE' });
        toast('Playlist retirée.');
      });

      document.getElementById('btn-pl-add')?.addEventListener('click', async () => {
        const urlInput = document.getElementById('play-dz-url');
        const statusEl = document.getElementById('play-dz-status');
        const btn = document.getElementById('btn-pl-add');
        const url = urlInput.value.trim();
        if (!url) {
          toast('Colle d’abord le lien de ta playlist Deezer ou Spotify !');
          return;
        }
        btn.disabled = true;
        statusEl.style.display = 'block';
        statusEl.textContent = /spotify/i.test(url)
          ? '⏳ Lecture Spotify & recherche des extraits audio…'
          : '⏳ Vérification de ta playlist…';
        try {
          const res = await fetch('/api/deezer/playlists', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ownerName: state.me.name,
              ownerPlayerId: state.me.id,
              url,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Playlist impossible à lire');
          toast(`🎧 « ${data.playlist.playlistTitle} » ajoutée !`);
        } catch (err) {
          statusEl.textContent = `❌ ${err.message}`;
          btn.disabled = false;
        }
      });
      return;
    }

    if (state.mode === 'buzzer') {
      renderBuzzerScreen('🚨 Buzzer Libre', 'Appuie le plus vite possible !');
      return;
    }

    if (state.mode === 'photo_zoom') {
      if (state.phase === 'revealed') {
        const r = state.round;
        main.innerHTML = `
          <section class="card panel pop-in" style="text-align:center;padding:24px;">
            <div style="font-size:2.4rem;">🎉</div>
            <h2 style="justify-content:center;color:var(--gold-bright);">${esc(r?.answerCaption || 'Souvenir révélé !')}</h2>
            <div class="badge badge-gold" style="margin:0 auto;">${esc(r?.dateLabel || '')}</div>
            <p class="muted">Prépare-toi pour la photo suivante…</p>
          </section>
        `;
      } else {
        renderBuzzerScreen('🔍 Zoom Mystère', 'Dès que tu reconnais la photo, buzze !');
      }
      return;
    }

    if (state.mode === 'photo_year') {
      renderOptionsScreen('📅 En quelle année ?', state.round?.options || []);
      return;
    }

    if (state.mode === 'photo_order') {
      renderOptionsScreen(
        '⏳ Laquelle a été prise EN PREMIER ?',
        ['Photo A', 'Photo B'],
        ['🅰️', '🅱️']
      );
      return;
    }

    if (state.mode === 'trivia') {
      renderOptionsScreen(
        state.round?.question || 'Quiz de Noël',
        state.round?.options || [],
        ['A.', 'B.', 'C.', 'D.']
      );
      return;
    }

    if (state.mode === 'most_likely') {
      const r = state.round;
      const my = state.myAnswer;
      const revealed = state.phase === 'revealed';
      const candidates = r?.candidates || [];

      let feedback = `<p class="muted" style="text-align:center;">Vote en secret pour une personne !</p>`;
      if (revealed && my) {
        feedback = my.correct
          ? `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">👑 Tu as voté avec la majorité ! +${my.pointsAwarded} pts</div>`
          : `<div class="badge" style="font-size:1rem;padding:9px 16px;margin:0 auto;">Regarde le résultat sur la télé !</div>`;
      } else if (my) {
        feedback = `<div class="badge badge-gold" style="font-size:0.95rem;padding:9px 14px;margin:0 auto;">✓ Vote enregistré — touche un autre nom pour changer</div>`;
      }

      main.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <h2 style="text-align:center;color:var(--gold-bright);font-size:1.2rem;">${esc(r?.question || '')}</h2>
          ${feedback}
          <div class="play-options-grid-2">
            ${candidates
              .map((c) => {
                const isSelected = my && String(my.choice) === c.id;
                const dimmed = (my && !isSelected) || (revealed && !isSelected);
                return `
                  <button
                    type="button"
                    class="play-opt-btn ${isSelected ? 'selected' : ''} ${dimmed ? 'dimmed' : ''}"
                    style="background:${esc(c.color)};"
                    data-vote="${esc(c.id)}"
                    ${revealed ? 'disabled' : ''}
                  >
                    <div style="font-size:1.7rem;">${esc(c.avatar)}</div>
                    <div>${esc(c.name)}</div>
                  </button>`;
              })
              .join('')}
          </div>
        </div>
      `;

      main.querySelectorAll('[data-vote]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ensureAudio();
          playSound('click');
          navigator.vibrate?.(40);
          socket.emit('player:answer', { choice: btn.getAttribute('data-vote') });
        });
      });
      return;
    }

    if (state.mode === 'true_false') {
      const r = state.round;
      const my = state.myAnswer;
      const revealed = state.phase === 'revealed';
      let feedback = `<p class="muted" style="text-align:center;">Vrai ou Faux ?</p>`;
      if (revealed && my) {
        feedback = my.correct
          ? `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">✅ Bravo ! +${my.pointsAwarded} pts</div>`
          : `<div class="badge badge-red" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">❌ Raté !</div>`;
      } else if (my) {
        feedback = `<div class="badge badge-gold" style="font-size:0.95rem;padding:9px 14px;margin:0 auto;">✓ Choix enregistré — touche l’autre bouton pour changer</div>`;
      }

      main.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <h2 style="text-align:center;color:var(--gold-bright);font-size:1.15rem;">${esc(r?.statement || '')}</h2>
          ${feedback}
          <div class="play-options" style="gap:14px;">
            <button type="button" class="play-opt-btn opt-color-3 ${my?.choice === 1 ? 'selected' : ''} ${(revealed && r?.correctIndex !== 1) || (my && my.choice !== 1) ? 'dimmed' : ''} ${revealed && r?.correctIndex === 1 ? 'correct' : ''}" data-tf="1" style="padding:32px;font-size:1.8rem;" ${revealed ? 'disabled' : ''}>✅ VRAI</button>
            <button type="button" class="play-opt-btn opt-color-0 ${my?.choice === 0 ? 'selected' : ''} ${(revealed && r?.correctIndex !== 0) || (my && my.choice !== 0) ? 'dimmed' : ''} ${revealed && r?.correctIndex === 0 ? 'correct' : ''}" data-tf="0" style="padding:32px;font-size:1.8rem;" ${revealed ? 'disabled' : ''}>❌ FAUX</button>
          </div>
        </div>
      `;
      main.querySelectorAll('[data-tf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ensureAudio();
          playSound('click');
          navigator.vibrate?.(40);
          socket.emit('player:answer', { choice: Number(btn.getAttribute('data-tf')) });
        });
      });
      return;
    }

    if (state.mode === 'melody') {
      if (state.phase === 'revealed') {
        main.innerHTML = `
          <section class="card panel pop-in" style="text-align:center;padding:24px;">
            <div style="font-size:2.6rem;">🎶</div>
            <h2 style="justify-content:center;color:var(--gold-bright);">${esc(state.round?.title || 'Mélodie révélée !')}</h2>
            <p class="muted">Prépare-toi pour la suivante…</p>
          </section>
        `;
      } else {
        renderBuzzerScreen('🎵 Devine la mélodie', 'Dès que tu reconnais l’air, buzze !');
      }
      return;
    }

    if (state.mode === 'count_fast') {
      if (state.phase === 'flash') {
        main.innerHTML = `
          <section class="card panel pop-in" style="text-align:center;padding:34px 20px;">
            <div style="font-size:4.2rem;">👀</div>
            <h2 style="justify-content:center;color:var(--gold-bright);font-size:1.5rem;">Regarde bien la télé !</h2>
            <p class="muted" style="font-size:1.1rem;">Observe toutes les formes… la question arrive !</p>
          </section>
        `;
        return;
      }
      renderOptionsScreen(
        `❓ Combien y avait-il de ${state.round?.targetEmoji || ''} ?`,
        state.round?.options || []
      );
      return;
    }

    if (state.mode === 'juste_prix') {
      const r = state.round;
      const my = state.myAnswer;
      const revealed = state.phase === 'revealed';
      const opts = r?.options || [];
      const diffBadge = state.me.ageGroup === 'kid' ? '🧒 Mode Enfant (4 choix)' : '🧑 Mode Adulte (6 choix)';

      let feedback = `<div class="badge badge-gold" style="margin:0 auto;">${diffBadge}</div>`;
      if (revealed && my) {
        feedback = my.correct
          ? `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">✅ Juste prix ! +${my.pointsAwarded} pts</div>`
          : `<div class="badge badge-red" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">❌ Réponse : ${esc(r?.answer || '')}</div>`;
      } else if (my) {
        feedback = `<div class="badge badge-gold" style="font-size:0.95rem;padding:9px 14px;margin:0 auto;">✓ Choix enregistré — touche une autre valeur pour changer</div>`;
      }

      main.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <h2 style="text-align:center;color:var(--gold-bright);font-size:1.12rem;">${esc(r?.question || '')}</h2>
          ${feedback}
          <div class="play-options-grid-2">
            ${opts
              .map((opt, idx) => {
                const isSelected = my && my.choice === idx;
                const isCorrect = revealed && opt === r?.answer;
                const dimmed = (revealed && !isCorrect) || (!revealed && my && !isSelected);
                return `
                  <button
                    type="button"
                    class="play-opt-btn opt-color-${idx % 6} ${isSelected ? 'selected' : ''} ${isCorrect ? 'correct' : ''} ${dimmed ? 'dimmed' : ''}"
                    data-jp="${idx}"
                    ${revealed ? 'disabled' : ''}
                  >
                    ${esc(opt)}
                  </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
      main.querySelectorAll('[data-jp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ensureAudio();
          playSound('click');
          navigator.vibrate?.(40);
          socket.emit('player:answer', { choice: Number(btn.getAttribute('data-jp')) });
        });
      });
      return;
    }

    if (state.mode === 'deezer_owner') {
      const r = state.round;
      const my = state.myAnswer;
      const revealed = state.phase === 'revealed';
      const opts = r?.options || [];

      let feedback = `<p class="muted" style="text-align:center;">Écoute l’extrait sur la télé : c’est la playlist de qui ?</p>`;
      if (revealed && my) {
        feedback = my.correct
          ? `<div class="badge badge-green" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">✅ Bravo ! +${my.pointsAwarded} pts</div>`
          : `<div class="badge badge-red" style="font-size:1.05rem;padding:10px 18px;margin:0 auto;">❌ C’était ${esc(r?.correctOwner || '')} !</div>`;
      } else if (my) {
        feedback = `<div class="badge badge-gold" style="font-size:0.95rem;padding:9px 14px;margin:0 auto;">✓ Vote enregistré — touche un autre nom pour changer</div>`;
      }

      main.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <h2 style="text-align:center;color:var(--gold-bright);font-size:1.25rem;">🎧 À qui appartient cette chanson ?</h2>
          ${feedback}
          ${revealed && r?.title ? `<div style="text-align:center;font-weight:700;">🎶 ${esc(r.title)} — <span class="muted">${esc(r.artist)}</span></div>` : ''}
          <div class="play-options-grid-2">
            ${opts
              .map((opt, idx) => {
                const isSelected = my && my.choice === idx;
                const isCorrect = revealed && idx === r?.correctIndex;
                const dimmed = (revealed && !isCorrect) || (!revealed && my && !isSelected);
                return `
                  <button
                    type="button"
                    class="play-opt-btn opt-color-${idx % 6} ${isSelected ? 'selected' : ''} ${isCorrect ? 'correct' : ''} ${dimmed ? 'dimmed' : ''}"
                    data-dz-opt="${idx}"
                    ${revealed ? 'disabled' : ''}
                  >
                    👤 ${esc(opt)}
                  </button>`;
              })
              .join('')}
          </div>
        </div>
      `;

      main.querySelectorAll('[data-dz-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ensureAudio();
          playSound('click');
          navigator.vibrate?.(40);
          socket.emit('player:answer', { choice: Number(btn.getAttribute('data-dz-opt')) });
        });
      });
      return;
    }

    if (state.mode === 'podium') {
      if (!podiumDone && state.me.rank <= 3) {
        podiumDone = true;
        burstConfetti();
      }
      const medal = state.me.rank === 1 ? '🥇' : state.me.rank === 2 ? '🥈' : state.me.rank === 3 ? '🥉' : '🎄';
      main.innerHTML = `
        <section class="card panel pop-in" style="text-align:center;padding:30px 20px;">
          <div style="font-size:4rem;">${medal}</div>
          <h2 style="font-size:1.7rem;color:var(--gold-bright);justify-content:center;">Bravo ${esc(state.me.name)} !</h2>
          <p style="font-size:1.25rem;font-weight:800;">Tu termines #${state.me.rank} sur ${state.totalPlayers}</p>
          <div class="badge badge-gold" style="font-size:1.2rem;padding:10px 20px;margin:0 auto;">${state.me.score} points</div>
          <p class="muted">Joyeux Noël à toute la famille ! ✨</p>
        </section>
      `;
    }
  }
})();
