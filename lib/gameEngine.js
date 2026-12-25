const crypto = require('crypto');
const { loadPhotos, toPublicPhoto } = require('./photos');
const deezer = require('./deezer');
const { CHRISTMAS_TRIVIA } = require('./quizData');
const {
  MOST_LIKELY_QUESTIONS,
  TRUE_FALSE_QUESTIONS,
  MELODIES,
  JUSTE_PRIX_QUESTIONS,
  COUNT_EMOJIS,
} = require('./miniGamesData');

const PLAYER_COLORS = [
  '#e74c3c', // rouge Noël
  '#2ecc71', // vert sapin
  '#f1c40f', // or
  '#3498db', // bleu givre
  '#e67e22', // orange clémentine
  '#9b59b6', // prune
  '#1abc9c', // turquoise
  '#ff6b9d', // rose bonbon
  '#ffd166', // miel
  '#74c69d', // menthe
  '#f77f00', // ambre
  '#a8dadc', // glacier
];

const AVATARS = ['🎅', '🤶', '🧝', '🦌', '⛄', '🎄', '🎁', '🍪', '🧦', '⭐', '🐻', '🐧'];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateYearOptions(realYear) {
  const currentYear = new Date().getFullYear();
  const offsets = shuffle([-6, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
  const chosen = new Set([realYear]);
  for (const off of offsets) {
    if (chosen.size >= 4) break;
    const candidate = realYear + off;
    if (candidate >= 1980 && candidate <= currentYear) {
      chosen.add(candidate);
    }
  }
  let fallback = realYear - 1;
  while (chosen.size < 4) {
    if (fallback >= 1950 && !chosen.has(fallback)) chosen.add(fallback);
    fallback -= 1;
  }
  return Array.from(chosen).sort((a, b) => a - b);
}

function generateCountRound() {
  const targetEmoji = COUNT_EMOJIS[Math.floor(Math.random() * COUNT_EMOJIS.length)];
  const distractors = shuffle(COUNT_EMOJIS.filter((e) => e !== targetEmoji)).slice(0, 4);
  const targetCount = 4 + Math.floor(Math.random() * 8); // 4..11
  const items = [];

  for (let i = 0; i < targetCount; i += 1) {
    items.push({ emoji: targetEmoji, isTarget: true });
  }
  const extraTotal = 16 + Math.floor(Math.random() * 10); // 16..25 autres
  for (let i = 0; i < extraTotal; i += 1) {
    const e = distractors[i % distractors.length];
    items.push({ emoji: e, isTarget: false });
  }

  const placed = shuffle(items).map((item, idx) => {
    const col = idx % 8;
    const row = Math.floor(idx / 8);
    const totalRows = Math.ceil(items.length / 8);
    const x = 8 + (col + 0.5) * (84 / 8) + (Math.random() - 0.5) * 4.5;
    const y = 14 + (row + 0.5) * (72 / Math.max(1, totalRows)) + (Math.random() - 0.5) * 5;
    const size = 2.4 + Math.random() * 1.1;
    const rot = Math.round((Math.random() - 0.5) * 34);
    return {
      emoji: item.emoji,
      isTarget: item.isTarget,
      x: Number(Math.max(6, Math.min(94, x)).toFixed(1)),
      y: Number(Math.max(12, Math.min(88, y)).toFixed(1)),
      size: Number(size.toFixed(2)),
      rot,
    };
  });

  const optSet = new Set([targetCount]);
  const deltas = shuffle([-3, -2, -1, 1, 2, 3]);
  for (const d of deltas) {
    if (optSet.size >= 4) break;
    const v = targetCount + d;
    if (v >= 1) optSet.add(v);
  }
  const options = Array.from(optSet).sort((a, b) => a - b);

  return {
    targetEmoji,
    targetCount,
    items: placed,
    options: options.map(String),
    correctIndex: options.indexOf(targetCount),
  };
}

class GameEngine {
  constructor(io, { getJoinUrl, getQrDataUrl }) {
    this.io = io;
    this.getJoinUrl = getJoinUrl;
    this.getQrDataUrl = getQrDataUrl;

    this.players = new Map(); // playerId -> player
    this.socketToPlayer = new Map(); // socketId -> playerId
    this.tvSockets = []; // liste ordonnée des onglets TV ; le dernier est seul autorisé à jouer le son

    this.mode = 'lobby';
    // lobby | photo_zoom | photo_year | photo_order | trivia | buzzer | most_likely | true_false | melody | count_fast | juste_prix | podium
    this.phase = 'idle'; // idle | flash | playing | revealed
    this.roundIndex = 0;
    this.totalRounds = 0;
    this.deck = [];
    this.currentRound = null;

    // Buzzer state
    this.buzzes = []; // [{ playerId, name, avatar, color, timestamp, deltaMs }]
    this.buzzerLocked = false;
    this.buzzerOpenedAt = null;
    this.blockedPlayerIds = new Set();
    this.lastBuzzerResult = null;

    // Answers state
    this.answers = new Map(); // playerId -> { choice, value, answeredAt, correct, pointsAwarded }
    this.timerHandle = null;
    this.zoomHandle = null;
    this.revealProgress = 0;
    this.zoomPaused = false;
    this.questionStartedAt = null;
    this.questionEndsAt = null;
    this.questionDurationMs = 20000;
    this.graceTriggered = false;

    this.soundEventSeq = 0;
    this.lastEvent = null;
  }

  emitSound(type, detail = {}) {
    this.soundEventSeq += 1;
    this.lastEvent = { seq: this.soundEventSeq, type, ...detail, at: Date.now() };
    this.io.emit('game:sound', this.lastEvent);
  }

  registerTvSocket(socket) {
    this.tvSockets = this.tvSockets.filter((id) => id !== socket.id);
    // Coupe immédiatement le son sur les anciens onglets TV restés ouverts
    for (const prevId of this.tvSockets) {
      this.io.to(prevId).emit('tv:audioStandby');
    }
    this.tvSockets.push(socket.id);
    socket.join('tv');
    this.broadcastState();
  }

  getActiveTvSocketId() {
    return this.tvSockets.length > 0 ? this.tvSockets[this.tvSockets.length - 1] : null;
  }

  emitMelody(melody) {
    const activeId = this.getActiveTvSocketId();
    if (activeId) this.io.to(activeId).emit('game:melody', melody);
  }

  clearTimers() {
    if (this.timerHandle) {
      clearTimeout(this.timerHandle);
      this.timerHandle = null;
    }
    if (this.zoomHandle) {
      clearInterval(this.zoomHandle);
      this.zoomHandle = null;
    }
  }

  getSortedPlayers() {
    return Array.from(this.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        ageGroup: p.ageGroup || 'adult',
        score: p.score,
        online: p.online,
        joinedAt: p.joinedAt,
      }))
      .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  }

  buildMostLikelyTally() {
    const counts = new Map();
    for (const p of this.players.values()) {
      counts.set(p.id, 0);
    }
    for (const ans of this.answers.values()) {
      const votedId = String(ans.choice);
      counts.set(votedId, (counts.get(votedId) || 0) + 1);
    }
    const maxVotes = Math.max(0, ...counts.values());
    const rows = Array.from(this.players.values())
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        votes: counts.get(p.id) || 0,
        isWinner: maxVotes > 0 && (counts.get(p.id) || 0) === maxVotes,
      }))
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
    return { rows, maxVotes };
  }

  buildPublicRound(forPlayer = null) {
    if (!this.currentRound) return null;
    const revealed = this.phase === 'revealed';
    const r = this.currentRound;

    if (this.mode === 'photo_zoom') {
      return {
        type: 'photo_zoom',
        photoUrl: r.photo.url,
        hint: r.showHint ? r.photo.hint : '',
        hasHint: Boolean(r.photo.hint),
        revealProgress: revealed ? 1 : this.revealProgress,
        zoomPaused: this.zoomPaused,
        ...(revealed
          ? {
              answerCaption: r.photo.caption || r.photo.filename || 'Souvenir de famille',
              dateLabel: r.photo.dateLabel,
              year: r.photo.year,
            }
          : {}),
      };
    }

    if (this.mode === 'photo_year') {
      return {
        type: 'photo_year',
        photoUrl: r.photo.url,
        options: r.options,
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              correctIndex: r.correctIndex,
              correctYear: r.photo.year,
              dateLabel: r.photo.dateLabel,
              caption: r.photo.caption || '',
              stats: r.options.map((_, idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    if (this.mode === 'photo_order') {
      return {
        type: 'photo_order',
        photoA: { url: r.photoA.url, caption: revealed ? r.photoA.caption : '' },
        photoB: { url: r.photoB.url, caption: revealed ? r.photoB.caption : '' },
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              correctIndex: r.correctIndex,
              dateLabelA: r.photoA.dateLabel,
              dateLabelB: r.photoB.dateLabel,
              stats: [0, 1].map((idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    if (this.mode === 'trivia') {
      return {
        type: 'trivia',
        question: r.question,
        options: r.options,
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              correctIndex: r.correctIndex,
              funFact: r.funFact || '',
              stats: r.options.map((_, idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    if (this.mode === 'most_likely') {
      const candidates = this.getSortedPlayers().map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
      }));
      return {
        type: 'most_likely',
        question: r.question,
        candidates,
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed ? { tally: this.buildMostLikelyTally() } : {}),
      };
    }

    if (this.mode === 'true_false') {
      return {
        type: 'true_false',
        statement: r.statement,
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              correctIndex: r.correctIndex, // 1 = VRAI, 0 = FAUX
              isTrue: r.isTrue,
              explanation: r.explanation || '',
              stats: [0, 1].map((idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    if (this.mode === 'melody') {
      return {
        type: 'melody',
        melodyId: r.melody.id,
        ...(revealed ? { title: r.melody.title } : {}),
      };
    }

    if (this.mode === 'count_fast') {
      return {
        type: 'count_fast',
        targetEmoji: r.targetEmoji,
        options: r.options,
        items: this.phase === 'flash' || revealed ? r.items : [],
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              targetCount: r.targetCount,
              correctIndex: r.correctIndex,
              stats: r.options.map((_, idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
            }
          : {}),
      };
    }

    if (this.mode === 'juste_prix') {
      const isKid = forPlayer?.ageGroup === 'kid';
      const options = forPlayer ? (isKid ? r.kidOptions : r.adultOptions) : r.adultOptions;
      return {
        type: 'juste_prix',
        question: r.question,
        options,
        ageGroup: forPlayer ? forPlayer.ageGroup : 'adult',
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              answer: r.answer,
              correctIndex: options.indexOf(r.answer),
              funFact: r.funFact || '',
              adultStats: r.adultOptions.map((val) =>
                Array.from(this.answers.values()).filter((a) => a.value === val).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    if (this.mode === 'deezer_owner') {
      return {
        type: 'deezer_owner',
        trackId: r.track.id,
        previewUrl: `/api/deezer/preview/${encodeURIComponent(r.track.id)}`,
        options: r.owners,
        answeredCount: this.answers.size,
        totalPlayers: this.getOnlineCount(),
        ...(revealed
          ? {
              correctIndex: r.correctIndex,
              correctOwner: r.ownerName,
              title: r.track.title,
              artist: r.track.artist,
              album: r.track.album,
              cover: r.track.cover,
              playlistTitle: r.playlistTitle,
              stats: r.owners.map((_, idx) =>
                Array.from(this.answers.values()).filter((a) => a.choice === idx).length
              ),
              results: this.buildRoundResults(),
            }
          : {}),
      };
    }

    return null;
  }

  buildHostSecret() {
    if (!this.currentRound) return null;
    const r = this.currentRound;
    if (this.mode === 'photo_zoom') {
      return {
        caption: r.photo.caption || r.photo.filename || '',
        hint: r.photo.hint || '',
        dateLabel: r.photo.dateLabel,
        year: r.photo.year,
      };
    }
    if (this.mode === 'photo_year') {
      return {
        correctYear: r.photo.year,
        dateLabel: r.photo.dateLabel,
        correctIndex: r.correctIndex,
        caption: r.photo.caption || '',
      };
    }
    if (this.mode === 'photo_order') {
      return {
        correctLabel: r.correctIndex === 0 ? 'Photo A prise avant Photo B' : 'Photo B prise avant Photo A',
        dateLabelA: r.photoA.dateLabel,
        dateLabelB: r.photoB.dateLabel,
      };
    }
    if (this.mode === 'trivia') {
      return {
        correctOption: r.options[r.correctIndex],
        funFact: r.funFact || '',
      };
    }
    if (this.mode === 'most_likely') {
      return { question: r.question };
    }
    if (this.mode === 'true_false') {
      return {
        correctLabel: r.isTrue ? 'VRAI' : 'FAUX',
        explanation: r.explanation || '',
      };
    }
    if (this.mode === 'melody') {
      return { title: r.melody.title };
    }
    if (this.mode === 'count_fast') {
      return { targetEmoji: r.targetEmoji, targetCount: r.targetCount };
    }
    if (this.mode === 'juste_prix') {
      return { answer: r.answer, funFact: r.funFact || '' };
    }
    if (this.mode === 'deezer_owner') {
      return {
        ownerName: r.ownerName,
        title: r.track.title,
        artist: r.track.artist,
        playlistTitle: r.playlistTitle,
      };
    }
    return null;
  }

  buildRoundResults() {
    const out = [];
    for (const [playerId, ans] of this.answers.entries()) {
      const p = this.players.get(playerId);
      if (!p) continue;
      out.push({
        playerId,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        choice: ans.choice,
        value: ans.value || null,
        correct: ans.correct,
        pointsAwarded: ans.pointsAwarded,
      });
    }
    return out.sort((a, b) => b.pointsAwarded - a.pointsAwarded);
  }

  getOnlineCount() {
    let n = 0;
    for (const p of this.players.values()) {
      if (p.online) n += 1;
    }
    return Math.max(n, this.players.size > 0 ? 1 : 0);
  }

  buildBaseState() {
    const enabledPhotos = loadPhotos().filter((p) => p.enabled !== false);
    const datedPhotos = enabledPhotos.filter((p) => toPublicPhoto(p).year !== null);
    const deezerPlaylists = deezer.loadPlaylists();
    const deezerOwners = Array.from(new Set(deezerPlaylists.map((p) => p.ownerName)));

    return {
      mode: this.mode,
      phase: this.phase,
      roundIndex: this.roundIndex,
      totalRounds: this.totalRounds,
      players: this.getSortedPlayers(),
      round: this.buildPublicRound(null),
      buzzes: this.buzzes,
      buzzerLocked: this.buzzerLocked,
      blockedPlayerIds: Array.from(this.blockedPlayerIds),
      lastBuzzerResult:
        this.lastBuzzerResult && Date.now() - this.lastBuzzerResult.at < 5000
          ? this.lastBuzzerResult
          : null,
      questionEndsAt: this.questionEndsAt,
      questionDurationMs: this.questionDurationMs,
      joinUrl: this.getJoinUrl(),
      photoCounts: {
        total: enabledPhotos.length,
        dated: datedPhotos.length,
      },
      deezerCounts: {
        playlists: deezerPlaylists.length,
        owners: deezerOwners.length,
      },
      avatars: AVATARS,
    };
  }

  async broadcastState() {
    const base = this.buildBaseState();
    const qrDataUrl = await this.getQrDataUrl();
    const activeTvId = this.getActiveTvSocketId();

    for (const tvId of this.tvSockets) {
      this.io.to(tvId).emit('game:state', {
        ...base,
        qrDataUrl,
        audioEnabled: tvId === activeTvId,
      });
    }
    this.io.to('host').emit('game:state', {
      ...base,
      qrDataUrl,
      hostSecret: this.buildHostSecret(),
      answersCount: this.answers.size,
      answeredPlayerIds: Array.from(this.answers.keys()),
    });

    for (const [socketId, playerId] of this.socketToPlayer.entries()) {
      const player = this.players.get(playerId);
      if (!player) continue;
      const myAnswer = this.answers.get(playerId) || null;
      const buzzRank = this.buzzes.findIndex((b) => b.playerId === playerId);
      const rank = base.players.findIndex((p) => p.id === playerId) + 1;
      this.io.to(socketId).emit('player:state', {
        mode: this.mode,
        phase: this.phase,
        roundIndex: this.roundIndex,
        totalRounds: this.totalRounds,
        me: {
          id: player.id,
          name: player.name,
          avatar: player.avatar,
          color: player.color,
          ageGroup: player.ageGroup || 'adult',
          score: player.score,
          rank,
        },
        buzzerLocked: this.buzzerLocked,
        blocked: this.blockedPlayerIds.has(playerId),
        buzzRank: buzzRank === -1 ? null : buzzRank + 1,
        buzzWinner: this.buzzes[0] ? { name: this.buzzes[0].name, avatar: this.buzzes[0].avatar } : null,
        myAnswer: myAnswer
          ? {
              choice: myAnswer.choice,
              value: myAnswer.value || null,
              correct: this.phase === 'revealed' ? myAnswer.correct : null,
              pointsAwarded: this.phase === 'revealed' ? myAnswer.pointsAwarded : null,
            }
          : null,
        round: this.buildPublicRound(player),
        myDeezerPlaylist: deezer.getPlaylistForPlayer(player.id, player.name),
        deezerCounts: base.deezerCounts,
        questionEndsAt: this.questionEndsAt,
        totalPlayers: base.players.length,
      });
    }
  }

  registerPlayer(socket, { playerId, name, avatar, ageGroup }) {
    const cleanName = String(name || '').trim().slice(0, 20);
    if (!cleanName) {
      socket.emit('player:error', { message: 'Entre un prénom ou un nom d’équipe !' });
      return;
    }
    const cleanAvatar = AVATARS.includes(avatar) ? avatar : AVATARS[this.players.size % AVATARS.length];
    const cleanAge = ageGroup === 'kid' ? 'kid' : 'adult';
    let id = String(playerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    let player = id ? this.players.get(id) : null;

    if (player) {
      player.name = cleanName;
      player.avatar = cleanAvatar;
      player.ageGroup = cleanAge;
      player.online = true;
      player.socketId = socket.id;
    } else {
      id = id || `p_${crypto.randomBytes(5).toString('hex')}`;
      player = {
        id,
        name: cleanName,
        avatar: cleanAvatar,
        ageGroup: cleanAge,
        color: PLAYER_COLORS[this.players.size % PLAYER_COLORS.length],
        score: 0,
        online: true,
        socketId: socket.id,
        joinedAt: Date.now(),
      };
      this.players.set(id, player);
      this.emitSound('join', { name: cleanName });
    }

    this.socketToPlayer.set(socket.id, id);
    deezer.syncOwnerNameForPlayer(id, cleanName);
    socket.join('players');
    socket.emit('player:registered', { playerId: id, ageGroup: cleanAge });
    this.broadcastState();
  }

  setPlayerAgeGroup(playerId, ageGroup) {
    const player = this.players.get(playerId);
    if (!player) return;
    player.ageGroup = ageGroup === 'kid' ? 'kid' : 'adult';
    this.broadcastState();
  }

  handleDisconnect(socket) {
    const wasTv = this.tvSockets.includes(socket.id);
    if (wasTv) {
      this.tvSockets = this.tvSockets.filter((id) => id !== socket.id);
      this.broadcastState();
    }
    const playerId = this.socketToPlayer.get(socket.id);
    if (!playerId) return;
    this.socketToPlayer.delete(socket.id);
    const player = this.players.get(playerId);
    if (player && player.socketId === socket.id) {
      player.online = false;
      this.broadcastState();
    }
  }

  kickPlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    if (player.socketId) {
      this.io.to(player.socketId).emit('player:kicked');
      this.socketToPlayer.delete(player.socketId);
    }
    this.players.delete(playerId);
    this.buzzes = this.buzzes.filter((b) => b.playerId !== playerId);
    this.answers.delete(playerId);
    this.broadcastState();
  }

  resetScores() {
    for (const p of this.players.values()) {
      p.score = 0;
    }
    this.broadcastState();
  }

  adjustScore(playerId, delta) {
    const player = this.players.get(playerId);
    if (!player) return;
    const amount = Number(delta) || 0;
    player.score = Math.max(0, player.score + amount);
    if (amount > 0) this.emitSound('correct', { name: player.name, points: amount });
    else if (amount < 0) this.emitSound('wrong', { name: player.name });
    this.broadcastState();
  }

  goToLobby() {
    this.clearTimers();
    this.mode = 'lobby';
    this.phase = 'idle';
    this.roundIndex = 0;
    this.totalRounds = 0;
    this.deck = [];
    this.currentRound = null;
    this.buzzes = [];
    this.blockedPlayerIds.clear();
    this.lastBuzzerResult = null;
    this.answers.clear();
    this.questionEndsAt = null;
    this.buzzerLocked = false;
    this.io.to('tv').emit('game:melodyStop');
    this.broadcastState();
  }

  showPodium() {
    this.clearTimers();
    this.mode = 'podium';
    this.phase = 'revealed';
    this.questionEndsAt = null;
    this.io.to('tv').emit('game:melodyStop');
    this.emitSound('fanfare');
    this.broadcastState();
  }

  startBuzzerMode() {
    this.clearTimers();
    this.mode = 'buzzer';
    this.phase = 'playing';
    this.currentRound = null;
    this.roundIndex = 0;
    this.totalRounds = 0;
    this.buzzes = [];
    this.blockedPlayerIds.clear();
    this.lastBuzzerResult = null;
    this.answers.clear();
    this.buzzerLocked = false;
    this.buzzerOpenedAt = Date.now();
    this.questionEndsAt = null;
    this.io.to('tv').emit('game:melodyStop');
    this.emitSound('start');
    this.broadcastState();
  }

  resetBuzzers({ unlock = true, clearBlocked = true } = {}) {
    this.buzzes = [];
    this.lastBuzzerResult = null;
    if (clearBlocked) this.blockedPlayerIds.clear();
    this.buzzerLocked = !unlock;
    this.buzzerOpenedAt = Date.now();
    if (this.mode === 'photo_zoom' && this.phase === 'playing' && unlock) {
      this.zoomPaused = false;
      this.startZoomTicker();
    }
    this.broadcastState();
  }

  setBuzzerLocked(locked) {
    this.buzzerLocked = Boolean(locked);
    if (!this.buzzerLocked && !this.buzzerOpenedAt) {
      this.buzzerOpenedAt = Date.now();
    }
    this.broadcastState();
  }

  startGame(mode, options = {}) {
    const requestedRounds = Math.min(Math.max(Number(options.rounds) || 8, 1), 30);
    const enabledPhotos = loadPhotos()
      .filter((p) => p.enabled !== false)
      .map(toPublicPhoto);

    this.io.to('tv').emit('game:melodyStop');

    if (mode === 'buzzer') {
      this.startBuzzerMode();
      return { ok: true };
    }

    if (mode === 'photo_zoom') {
      if (enabledPhotos.length < 1) {
        return {
          ok: false,
          error: 'Importe d’abord au moins 1 photo (Google Photos Picker API, fichier local ou Pack Démo).',
        };
      }
      this.deck = shuffle(enabledPhotos).slice(0, requestedRounds);
      this.mode = 'photo_zoom';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'photo_year') {
      const dated = enabledPhotos.filter((p) => p.year !== null);
      if (dated.length < 1) {
        return {
          ok: false,
          error: 'Aucune photo avec date détectée. Importe des photos depuis Google Photos Picker API ou le Pack Démo.',
        };
      }
      this.deck = shuffle(dated).slice(0, requestedRounds);
      this.mode = 'photo_year';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'photo_order') {
      const dated = enabledPhotos.filter((p) => p.createTime);
      if (dated.length < 2) {
        return {
          ok: false,
          error: 'Il faut au moins 2 photos datées pour jouer à « Avant ou Après ? ».',
        };
      }
      const maxPairs = Math.min(requestedRounds, Math.max(1, Math.floor((dated.length * (dated.length - 1)) / 2)));
      const pairs = [];
      const usedKeys = new Set();
      let lastRoundIds = new Set();
      const usageCount = new Map(dated.map((p) => [p.id, 0]));

      for (let round = 0; round < maxPairs; round += 1) {
        const candidates = shuffle(dated).sort(
          (x, y) => (usageCount.get(x.id) || 0) - (usageCount.get(y.id) || 0)
        );
        let picked = null;

        for (let pass = 0; pass < 2 && !picked; pass += 1) {
          for (let i = 0; i < candidates.length && !picked; i += 1) {
            const a = candidates[i];
            if (pass === 0 && dated.length >= 4 && lastRoundIds.has(a.id)) continue;
            for (let j = i + 1; j < candidates.length; j += 1) {
              const b = candidates[j];
              if (pass === 0 && dated.length >= 4 && lastRoundIds.has(b.id)) continue;
              const key = [a.id, b.id].sort().join('|');
              if (usedKeys.has(key)) continue;
              const tA = new Date(a.createTime).getTime();
              const tB = new Date(b.createTime).getTime();
              if (Math.abs(tA - tB) < 60 * 1000) continue;

              const flip = Math.random() < 0.5;
              const photoA = flip ? b : a;
              const photoB = flip ? a : b;
              const timeA = new Date(photoA.createTime).getTime();
              const timeB = new Date(photoB.createTime).getTime();
              picked = { key, photoA, photoB, correctIndex: timeA < timeB ? 0 : 1 };
              break;
            }
          }
        }

        if (!picked) break;
        usedKeys.add(picked.key);
        usageCount.set(picked.photoA.id, (usageCount.get(picked.photoA.id) || 0) + 1);
        usageCount.set(picked.photoB.id, (usageCount.get(picked.photoB.id) || 0) + 1);
        lastRoundIds = new Set([picked.photoA.id, picked.photoB.id]);
        pairs.push({
          photoA: picked.photoA,
          photoB: picked.photoB,
          correctIndex: picked.correctIndex,
        });
      }

      if (pairs.length === 0) {
        return {
          ok: false,
          error: 'Toutes les photos sélectionnées ont la même date ! Choisis des photos de dates différentes.',
        };
      }
      this.deck = pairs;
      this.mode = 'photo_order';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'trivia') {
      this.deck = shuffle(CHRISTMAS_TRIVIA).slice(0, requestedRounds);
      this.mode = 'trivia';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'most_likely') {
      if (this.players.size < 2) {
        return {
          ok: false,
          error: 'Il faut au moins 2 joueurs connectés pour « Qui est le plus susceptible de… ? ».',
        };
      }
      this.deck = shuffle(MOST_LIKELY_QUESTIONS).slice(0, requestedRounds);
      this.mode = 'most_likely';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'true_false') {
      this.deck = shuffle(TRUE_FALSE_QUESTIONS).slice(0, requestedRounds);
      this.mode = 'true_false';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'melody') {
      this.deck = shuffle(MELODIES).slice(0, requestedRounds);
      this.mode = 'melody';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'count_fast') {
      this.deck = Array.from({ length: requestedRounds }, () => generateCountRound());
      this.mode = 'count_fast';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'juste_prix') {
      this.deck = shuffle(JUSTE_PRIX_QUESTIONS).slice(0, requestedRounds);
      this.mode = 'juste_prix';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    if (mode === 'deezer_owner') {
      const playlists = deezer.loadPlaylists().filter((pl) => Array.isArray(pl.tracks) && pl.tracks.length > 0);
      const rawOwners = Array.from(new Set(playlists.map((pl) => pl.ownerName)));
      if (rawOwners.length < 1) {
        return {
          ok: false,
          error: 'Ajoute au moins 1 playlist publique Deezer ou Spotify (depuis un téléphone ou /host).',
        };
      }

      // Mode test solo : si une seule playlist est présente, on ajoute un 2e choix factice
      const owners = rawOwners.length === 1 ? [...rawOwners, 'Autre (mode test)'] : rawOwners;

      // Répartition équilibrée entre tous les propriétaires (un morceau de chaque à tour de rôle)
      const byOwner = new Map(rawOwners.map((o) => [o, []]));
      for (const pl of playlists) {
        const list = byOwner.get(pl.ownerName);
        for (const t of pl.tracks) {
          list.push({ track: t, ownerName: pl.ownerName, playlistTitle: pl.playlistTitle });
        }
      }
      for (const o of rawOwners) {
        byOwner.set(o, shuffle(byOwner.get(o)));
      }

      const deck = [];
      const seenTrackIds = new Set();
      let addedInPass = true;
      while (deck.length < requestedRounds && addedInPass) {
        addedInPass = false;
        for (const o of shuffle(rawOwners)) {
          if (deck.length >= requestedRounds) break;
          const bucket = byOwner.get(o);
          while (bucket.length > 0) {
            const candidate = bucket.pop();
            if (seenTrackIds.has(candidate.track.id)) continue;
            seenTrackIds.add(candidate.track.id);
            deck.push({ ...candidate, owners });
            addedInPass = true;
            break;
          }
        }
      }

      if (deck.length === 0) {
        return { ok: false, error: 'Aucun titre exploitable trouvé dans les playlists Deezer.' };
      }

      this.deck = deck;
      this.mode = 'deezer_owner';
      this.totalRounds = this.deck.length;
      this.roundIndex = 0;
      this.startNextRound();
      return { ok: true };
    }

    return { ok: false, error: 'Mode de jeu inconnu.' };
  }

  startZoomTicker() {
    if (this.zoomHandle) clearInterval(this.zoomHandle);
    const stepMs = 250;
    const totalMs = 20000;
    this.zoomHandle = setInterval(() => {
      if (this.mode !== 'photo_zoom' || this.phase !== 'playing' || this.zoomPaused) return;
      this.revealProgress = Math.min(1, this.revealProgress + stepMs / totalMs);
      this.io.to('tv').emit('game:zoom', { revealProgress: this.revealProgress });
      this.io.to('host').emit('game:zoom', { revealProgress: this.revealProgress });
      if (this.revealProgress >= 1) {
        clearInterval(this.zoomHandle);
        this.zoomHandle = null;
      }
    }, stepMs);
  }

  startNextRound() {
    this.clearTimers();
    this.io.to('tv').emit('game:melodyStop');
    if (this.roundIndex >= this.deck.length) {
      this.showPodium();
      return;
    }

    const item = this.deck[this.roundIndex];
    this.roundIndex += 1;
    this.phase = 'playing';
    this.buzzes = [];
    this.blockedPlayerIds.clear();
    this.lastBuzzerResult = null;
    this.answers.clear();
    this.buzzerLocked = false;
    this.buzzerOpenedAt = Date.now();
    this.questionStartedAt = Date.now();
    this.questionEndsAt = null;
    this.revealProgress = 0;
    this.zoomPaused = false;
    this.graceTriggered = false;

    if (this.mode === 'photo_zoom') {
      this.currentRound = { photo: item, showHint: false };
      this.startZoomTicker();
      this.emitSound('start');
    } else if (this.mode === 'photo_year') {
      const options = generateYearOptions(item.year);
      this.currentRound = {
        photo: item,
        options: options.map(String),
        correctIndex: options.indexOf(item.year),
      };
      this.questionDurationMs = 18000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'photo_order') {
      this.currentRound = {
        photoA: item.photoA,
        photoB: item.photoB,
        correctIndex: item.correctIndex,
      };
      this.questionDurationMs = 15000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'trivia') {
      this.currentRound = {
        question: item.question,
        options: item.options,
        correctIndex: item.answerIndex,
        funFact: item.funFact,
      };
      this.questionDurationMs = 20000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'most_likely') {
      this.currentRound = { question: item };
      this.questionDurationMs = 20000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'true_false') {
      this.currentRound = {
        statement: item.statement,
        isTrue: item.isTrue,
        correctIndex: item.isTrue ? 1 : 0,
        explanation: item.explanation,
      };
      this.questionDurationMs = 14000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'melody') {
      this.currentRound = { melody: item };
      this.broadcastState();
      this.emitMelody(item);
      return;
    } else if (this.mode === 'count_fast') {
      this.currentRound = item;
      this.phase = 'flash';
      const flashMs = 6000;
      this.questionDurationMs = flashMs;
      this.questionEndsAt = Date.now() + flashMs;
      this.emitSound('start');
      this.timerHandle = setTimeout(() => {
        if (this.mode === 'count_fast' && this.phase === 'flash') {
          this.phase = 'playing';
          this.questionStartedAt = Date.now();
          this.questionDurationMs = 14000;
          this.scheduleAutoReveal();
          this.broadcastState();
        }
      }, flashMs);
    } else if (this.mode === 'juste_prix') {
      this.currentRound = {
        question: item.question,
        answer: item.answer,
        adultOptions: shuffle(item.adultOptions),
        kidOptions: shuffle(item.kidOptions),
        funFact: item.funFact,
      };
      this.questionDurationMs = 20000;
      this.scheduleAutoReveal();
      this.emitSound('start');
    } else if (this.mode === 'deezer_owner') {
      this.currentRound = {
        track: item.track,
        ownerName: item.ownerName,
        playlistTitle: item.playlistTitle,
        owners: item.owners,
        correctIndex: item.owners.indexOf(item.ownerName),
      };
      this.questionDurationMs = 28000;
      this.scheduleAutoReveal();
    }

    this.broadcastState();
  }

  replayMelody() {
    if (this.mode === 'melody' && this.currentRound?.melody) {
      this.emitMelody(this.currentRound.melody);
    }
  }

  scheduleAutoReveal() {
    this.questionEndsAt = Date.now() + this.questionDurationMs;
    this.timerHandle = setTimeout(() => {
      if (this.phase === 'playing') {
        this.revealRound();
      }
    }, this.questionDurationMs);
  }

  handleBuzz(socket) {
    const playerId = this.socketToPlayer.get(socket.id);
    if (!playerId) return;
    const player = this.players.get(playerId);
    if (!player) return;

    if (!['buzzer', 'photo_zoom', 'melody'].includes(this.mode)) return;
    if (this.phase !== 'playing') return;
    if (this.buzzerLocked) return;
    if (this.blockedPlayerIds.has(playerId)) return;
    if (this.buzzes.some((b) => b.playerId === playerId)) return;

    const now = Date.now();
    const first = this.buzzes.length === 0;
    this.buzzes.push({
      playerId,
      name: player.name,
      avatar: player.avatar,
      color: player.color,
      timestamp: now,
      deltaMs: this.buzzes.length === 0 ? 0 : now - this.buzzes[0].timestamp,
    });

    if (first) {
      this.lastBuzzerResult = null;
      if (this.mode === 'photo_zoom') {
        this.zoomPaused = true;
        this.buzzerLocked = true;
      } else if (this.mode === 'melody') {
        this.buzzerLocked = true;
        this.io.to('tv').emit('game:melodyStop');
      }
      this.emitSound('buzz', { name: player.name });
    }

    this.broadcastState();
  }

  handleBuzzerJudge(verdict, targetPlayerId = null) {
    if (this.mode !== 'buzzer') return;
    if (this.buzzes.length === 0) return;

    const targetIdx = targetPlayerId
      ? this.buzzes.findIndex((b) => b.playerId === targetPlayerId)
      : 0;
    if (targetIdx === -1) return;

    const active = this.buzzes[targetIdx];
    const player = this.players.get(active.playerId);

    if (verdict === 'correct') {
      const pts = 100;
      if (player) player.score += pts;
      this.lastBuzzerResult = {
        type: 'correct',
        name: active.name,
        avatar: active.avatar,
        points: pts,
        at: Date.now(),
      };
      this.buzzes = [];
      this.buzzerLocked = false;
      this.buzzerOpenedAt = Date.now();
      this.emitSound('correct', { name: active.name, points: pts });
      this.broadcastState();
      return;
    }

    if (verdict === 'cancel') {
      this.buzzes.splice(targetIdx, 1);
      if (this.buzzes.length > 0) {
        const baseTs = this.buzzes[0].timestamp;
        this.buzzes = this.buzzes.map((b, i) => ({
          ...b,
          deltaMs: i === 0 ? 0 : b.timestamp - baseTs,
        }));
      }
      this.lastBuzzerResult = {
        type: 'cancel',
        name: active.name,
        avatar: active.avatar,
        points: 0,
        at: Date.now(),
      };
      this.buzzerLocked = false;
      this.emitSound('click');
      this.broadcastState();
    }
  }

  handleZoomJudge(verdict) {
    if ((this.mode !== 'photo_zoom' && this.mode !== 'melody') || this.phase !== 'playing') return;
    const active = this.buzzes[0];
    if (!active) return;
    const player = this.players.get(active.playerId);

    if (verdict === 'correct') {
      const earlyBonus = this.mode === 'photo_zoom' ? Math.round((1 - this.revealProgress) * 60) : 20;
      const pts = 100 + earlyBonus;
      if (player) player.score += pts;
      this.emitSound('correct', { name: active.name, points: pts });
      this.revealRound();
      return;
    }

    if (verdict === 'wrong') {
      if (player) player.score = Math.max(0, player.score - 20);
      // Ne bloque plus le joueur : il peut re-buzzer plusieurs fois d'affilée sur la même manche
      this.buzzes = [];
      this.buzzerLocked = false;
      this.emitSound('wrong', { name: active.name });
      if (this.mode === 'photo_zoom') {
        this.zoomPaused = false;
        this.startZoomTicker();
      } else if (this.mode === 'melody') {
        this.replayMelody();
      }
      this.broadcastState();
    }
  }

  toggleHint() {
    if (this.mode !== 'photo_zoom' || !this.currentRound) return;
    this.currentRound.showHint = !this.currentRound.showHint;
    this.broadcastState();
  }

  handleAnswer(socket, choiceRaw) {
    const playerId = this.socketToPlayer.get(socket.id);
    if (!playerId) return;
    const player = this.players.get(playerId);
    if (!player) return;

    const answerable = ['photo_year', 'photo_order', 'trivia', 'most_likely', 'true_false', 'count_fast', 'juste_prix', 'deezer_owner'];
    if (!answerable.includes(this.mode)) return;
    if (this.phase !== 'playing') return;

    const prevAnswer = this.answers.get(playerId);
    const sameChoice =
      prevAnswer &&
      (this.mode === 'most_likely'
        ? String(prevAnswer.choice) === String(choiceRaw || '')
        : Number(prevAnswer.choice) === Number(choiceRaw));
    if (sameChoice) return;

    if (this.mode === 'most_likely') {
      const targetId = String(choiceRaw || '');
      if (!this.players.has(targetId)) return;
      this.answers.set(playerId, {
        choice: targetId,
        value: targetId,
        answeredAt: Date.now(),
        correct: false,
        pointsAwarded: 0,
      });
    } else if (this.mode === 'juste_prix') {
      const choice = Number(choiceRaw);
      const list = player.ageGroup === 'kid' ? this.currentRound.kidOptions : this.currentRound.adultOptions;
      if (!Number.isInteger(choice) || choice < 0 || choice >= list.length) return;
      this.answers.set(playerId, {
        choice,
        value: list[choice],
        answeredAt: Date.now(),
        correct: false,
        pointsAwarded: 0,
      });
    } else {
      const choice = Number(choiceRaw);
      const maxOptions =
        this.mode === 'photo_order' || this.mode === 'true_false'
          ? 2
          : this.mode === 'deezer_owner'
            ? this.currentRound.owners.length
            : 4;
      if (!Number.isInteger(choice) || choice < 0 || choice >= maxOptions) return;
      this.answers.set(playerId, {
        choice,
        value: null,
        answeredAt: Date.now(),
        correct: false,
        pointsAwarded: 0,
      });
    }

    this.emitSound('click');

    const onlinePlayers = Array.from(this.players.values()).filter((p) => p.online);
    const everyoneAnswered =
      onlinePlayers.length > 0 && onlinePlayers.every((p) => this.answers.has(p.id));

    if (everyoneAnswered && !this.graceTriggered) {
      this.graceTriggered = true;
      const graceMs = 3500;
      const now = Date.now();
      const remaining = this.questionEndsAt ? this.questionEndsAt - now : graceMs;
      if (remaining > graceMs) {
        if (this.timerHandle) clearTimeout(this.timerHandle);
        this.questionEndsAt = now + graceMs;
        this.timerHandle = setTimeout(() => {
          if (this.phase === 'playing') this.revealRound();
        }, graceMs);
      }
    }

    this.broadcastState();
  }

  revealRound() {
    if (this.phase === 'revealed') return;
    this.clearTimers();
    this.phase = 'revealed';
    this.questionEndsAt = null;
    this.buzzerLocked = true;
    this.io.to('tv').emit('game:melodyStop');

    if (this.mode === 'photo_zoom') {
      this.revealProgress = 1;
      this.zoomPaused = true;
      this.emitSound('reveal');
      this.broadcastState();
      return;
    }

    if (this.mode === 'melody') {
      this.emitSound('reveal');
      this.broadcastState();
      return;
    }

    if (this.mode === 'most_likely') {
      const { rows } = this.buildMostLikelyTally();
      const winnerIds = new Set(rows.filter((r) => r.isWinner).map((r) => r.id));
      for (const [playerId, ans] of this.answers.entries()) {
        if (winnerIds.has(String(ans.choice))) {
          ans.correct = true;
          ans.pointsAwarded = 100;
          const p = this.players.get(playerId);
          if (p) p.score += 100;
        }
      }
      this.emitSound('reveal');
      this.broadcastState();
      return;
    }

    if (['photo_year', 'photo_order', 'trivia', 'true_false', 'count_fast', 'juste_prix', 'deezer_owner'].includes(this.mode) && this.currentRound) {
      let someoneRight = false;
      for (const [playerId, ans] of this.answers.entries()) {
        const isCorrect =
          this.mode === 'juste_prix'
            ? ans.value === this.currentRound.answer
            : ans.choice === this.currentRound.correctIndex;
        ans.correct = isCorrect;
        if (isCorrect) {
          someoneRight = true;
          const elapsed = Math.max(0, ans.answeredAt - (this.questionStartedAt || ans.answeredAt));
          const ratio = Math.max(0, 1 - elapsed / this.questionDurationMs);
          const pts = 100 + Math.round(ratio * 50);
          ans.pointsAwarded = pts;
          const p = this.players.get(playerId);
          if (p) p.score += pts;
        }
      }
      this.emitSound(someoneRight ? 'correct' : 'reveal');
    }

    this.broadcastState();
  }
}

module.exports = { GameEngine, AVATARS };
