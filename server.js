require('dotenv').config();

const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const multer = require('multer');

const { getConfig, saveConfig, clearTokens, getPublicGoogleStatus, ensureDir } = require('./lib/config');
const photos = require('./lib/photos');
const deezer = require('./lib/deezer');
const { GameEngine } = require('./lib/gameEngine');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server);

const UPLOAD_TMP = path.join(__dirname, 'cache', 'tmp');
ensureDir(UPLOAD_TMP);
const upload = multer({
  dest: UPLOAD_TMP,
  limits: { fileSize: 20 * 1024 * 1024, files: 40 },
  fileFilter: (_req, file, cb) => {
    if (/^image\//.test(file.mimetype || '')) cb(null, true);
    else cb(new Error('Seuls les fichiers image sont acceptés.'));
  },
});

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred = candidates.find((c) => /wi-?fi|wlan|ethernet/i.test(c.name) && !/^172\.(1[6-9]|2\d|3[01])\./.test(c.address));
  return (preferred || candidates[0] || { address: 'localhost' }).address;
}

const LAN_IP = process.env.LAN_IP || getLanIp();
const JOIN_URL = `http://${LAN_IP}:${PORT}/play`;
let cachedQr = null;
async function getQrDataUrl() {
  if (!cachedQr) {
    cachedQr = await QRCode.toDataURL(JOIN_URL, {
      margin: 1,
      width: 320,
      color: { dark: '#14261c', light: '#fff9ee' },
    });
  }
  return cachedQr;
}

const engine = new GameEngine(io, {
  getJoinUrl: () => JOIN_URL,
  getQrDataUrl,
});

// Suivi de l'état OAuth anti-CSRF
const pendingOAuthStates = new Set();

// --- Pages ---
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'tv.html')));
app.get('/play', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));
app.get('/host', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'host.html')));

// --- API Infos réseau & QR ---
app.get('/api/info', async (_req, res) => {
  res.json({
    port: PORT,
    lanIp: LAN_IP,
    joinUrl: JOIN_URL,
    hostUrl: `http://localhost:${PORT}/host`,
    tvUrl: `http://localhost:${PORT}/`,
    qrDataUrl: await getQrDataUrl(),
  });
});

// --- API Config Google Photos Picker ---
app.get('/api/google/status', (_req, res) => {
  res.json(getPublicGoogleStatus(PORT));
});

app.post('/api/google/config', (req, res) => {
  const clientId = String(req.body?.clientId || '').trim();
  const clientSecret = String(req.body?.clientSecret || '').trim();
  const redirectUri = String(req.body?.redirectUri || '').trim();

  if (!clientId || !clientSecret) {
    return res.status(400).json({ error: 'Renseigne à la fois le Client ID et le Client Secret.' });
  }

  saveConfig({
    googleClientId: clientId,
    googleClientSecret: clientSecret,
    googleRedirectUri: redirectUri || `http://localhost:${PORT}/api/auth/google/callback`,
  });

  res.json({ ok: true, status: getPublicGoogleStatus(PORT) });
});

app.post('/api/google/disconnect', (_req, res) => {
  clearTokens();
  res.json({ ok: true, status: getPublicGoogleStatus(PORT) });
});

app.get('/api/auth/google/start', (_req, res) => {
  const cfg = getConfig();
  if (!cfg.googleClientId || !cfg.googleClientSecret) {
    return res.redirect('/host?googleError=' + encodeURIComponent('Configure d’abord ton Client ID et Client Secret Google.'));
  }
  const redirectUri = cfg.googleRedirectUri || `http://localhost:${PORT}/api/auth/google/callback`;
  const state = crypto.randomBytes(16).toString('hex');
  pendingOAuthStates.add(state);
  setTimeout(() => pendingOAuthStates.delete(state), 10 * 60 * 1000);

  const authUrl = photos.buildAuthUrl({
    clientId: cfg.googleClientId,
    redirectUri,
    state,
  });
  res.redirect(authUrl);
});

app.get('/api/auth/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) {
    return res.redirect('/host?googleError=' + encodeURIComponent(String(error)));
  }
  if (!state || !pendingOAuthStates.has(String(state))) {
    return res.redirect('/host?googleError=' + encodeURIComponent('État OAuth invalide ou expiré. Réessaie.'));
  }
  pendingOAuthStates.delete(String(state));

  try {
    const cfg = getConfig();
    const redirectUri = cfg.googleRedirectUri || `http://localhost:${PORT}/api/auth/google/callback`;
    await photos.exchangeCodeForTokens({
      code: String(code),
      clientId: cfg.googleClientId,
      clientSecret: cfg.googleClientSecret,
      redirectUri,
    });
    res.redirect('/host?googleConnected=1');
  } catch (err) {
    res.redirect('/host?googleError=' + encodeURIComponent(err.message));
  }
});

// --- API Google Photos Picker Sessions ---
app.post('/api/google/picker/session', async (_req, res) => {
  try {
    const session = await photos.createPickerSession();
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/google/picker/session/:id', async (req, res) => {
  try {
    const session = await photos.getPickerSession(req.params.id);
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/google/picker/session/:id/import', async (req, res) => {
  try {
    const result = await photos.importFromPickerSession(req.params.id, (progress) => {
      io.to('host').emit('photos:progress', progress);
    });
    engine.broadcastState();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- API Gestion des photos ---
app.get('/api/photos', (_req, res) => {
  res.json({ photos: photos.loadPhotos().map(photos.toPublicPhoto) });
});

app.get('/api/photos/:id/image', (req, res) => {
  const file = photos.getPhotoFilePath(req.params.id);
  if (!file) return res.status(404).end();
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(file.filePath).pipe(res);
});

app.post('/api/photos/upload', upload.array('photos', 40), (req, res) => {
  try {
    const files = (req.files || []).map((f, i) => ({
      ...f,
      lastModified: Array.isArray(req.body?.lastModified) ? req.body.lastModified[i] : req.body?.lastModified,
    }));
    const added = photos.addLocalUploadedPhotos(files);
    engine.broadcastState();
    res.json({ added, photos: photos.loadPhotos().map(photos.toPublicPhoto) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/photos/demo', (_req, res) => {
  const result = photos.loadDemoPhotos();
  engine.broadcastState();
  res.json(result);
});

app.patch('/api/photos/:id', (req, res) => {
  const updated = photos.updatePhoto(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Photo introuvable.' });
  engine.broadcastState();
  res.json({ photo: updated });
});

app.delete('/api/photos/:id', (req, res) => {
  const ok = photos.deletePhoto(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Photo introuvable.' });
  engine.broadcastState();
  res.json({ ok: true });
});

app.post('/api/photos/clear', (req, res) => {
  const remaining = photos.clearAllPhotos({ onlyDemo: Boolean(req.body?.onlyDemo) });
  engine.broadcastState();
  res.json({ photos: remaining });
});

// --- API Playlists Deezer (publiques, sans clé API) ---
app.get('/api/deezer/playlists', (_req, res) => {
  res.json({ playlists: deezer.loadPlaylists().map(deezer.toPublicPlaylist) });
});

app.post('/api/deezer/playlists', async (req, res) => {
  try {
    const playlist = await deezer.fetchAndSavePlaylist({
      ownerName: req.body?.ownerName,
      ownerPlayerId: req.body?.ownerPlayerId || null,
      url: req.body?.url,
    });
    engine.broadcastState();
    res.json({ playlist, playlists: deezer.loadPlaylists().map(deezer.toPublicPlaylist) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/deezer/playlists/:id', (req, res) => {
  try {
    const updated = deezer.updatePlaylistOwner(req.params.id, req.body?.ownerName);
    if (!updated) return res.status(404).json({ error: 'Playlist introuvable.' });
    engine.broadcastState();
    res.json({ playlist: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/deezer/playlists/:id', (req, res) => {
  const ok = deezer.deletePlaylist(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Playlist introuvable.' });
  engine.broadcastState();
  res.json({ ok: true });
});

app.get('/api/deezer/preview/:trackId', async (req, res) => {
  try {
    const previewUrl = await deezer.getFreshTrackPreviewUrl(req.params.trackId);
    const headers = {};
    if (req.headers.range) headers.Range = req.headers.range;
    const upstream = await fetch(previewUrl, { headers });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(502).end();
    }
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'audio/mpeg');
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.status(404).json({ error: err.message });
  }
});

// --- Socket.IO ---
io.on('connection', (socket) => {
  socket.on('role:tv', () => {
    engine.registerTvSocket(socket);
  });

  socket.on('role:host', () => {
    socket.join('host');
    engine.broadcastState();
  });

  socket.on('player:join', (payload) => {
    engine.registerPlayer(socket, payload || {});
  });

  socket.on('player:buzz', () => {
    engine.handleBuzz(socket);
  });

  socket.on('player:answer', (payload) => {
    engine.handleAnswer(socket, payload?.choice);
  });

  // Commandes animateur (et raccourcis depuis TV si besoin)
  socket.on('host:startGame', (payload, cb) => {
    const result = engine.startGame(payload?.mode, { rounds: payload?.rounds });
    if (typeof cb === 'function') cb(result);
  });

  socket.on('host:nextRound', () => engine.startNextRound());
  socket.on('host:reveal', () => engine.revealRound());
  socket.on('host:toggleHint', () => engine.toggleHint());
  socket.on('host:zoomJudge', (payload) => engine.handleZoomJudge(payload?.verdict));
  socket.on('host:buzzerJudge', (payload) => engine.handleBuzzerJudge(payload?.verdict, payload?.playerId));
  socket.on('host:replayMelody', () => engine.replayMelody());
  socket.on('host:setPlayerAgeGroup', (payload) => engine.setPlayerAgeGroup(payload?.playerId, payload?.ageGroup));
  socket.on('host:resetBuzzers', (payload) => engine.resetBuzzers(payload || {}));
  socket.on('host:setBuzzerLocked', (payload) => engine.setBuzzerLocked(payload?.locked));
  socket.on('host:adjustScore', (payload) => engine.adjustScore(payload?.playerId, payload?.delta));
  socket.on('host:kickPlayer', (payload) => engine.kickPlayer(payload?.playerId));
  socket.on('host:resetScores', () => engine.resetScores());
  socket.on('host:lobby', () => engine.goToLobby());
  socket.on('host:podium', () => engine.showPodium());
  socket.on('host:sound', (payload) => engine.emitSound(payload?.type || 'fanfare'));

  socket.on('disconnect', () => {
    engine.handleDisconnect(socket);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('🎄 ================================================');
  console.log('   Soirée Jeux en Famille — Édition Noël');
  console.log('🎄 ================================================');
  console.log(`   📺 Écran TV (à caster)   : http://localhost:${PORT}/`);
  console.log(`   🎛️  Console Animateur     : http://localhost:${PORT}/host`);
  console.log(`   📱 Téléphones (Wi-Fi)    : ${JOIN_URL}`);
  console.log('==================================================');
  console.log('');
});
