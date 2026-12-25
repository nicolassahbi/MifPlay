const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR, ensureDir, readJson, writeJson, getConfig, saveConfig } = require('./config');

const PHOTOS_FILE = path.join(DATA_DIR, 'photos.json');
const CACHE_DIR = path.join(__dirname, '..', 'cache', 'photos');
const PICKER_API_BASE = 'https://photospicker.googleapis.com/v1';
const PICKER_SCOPE = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

ensureDir(CACHE_DIR);

function sanitizeId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function loadPhotos() {
  ensureDir(DATA_DIR);
  const list = readJson(PHOTOS_FILE, []);
  return Array.isArray(list) ? list : [];
}

function savePhotos(photos) {
  ensureDir(DATA_DIR);
  writeJson(PHOTOS_FILE, photos);
  return photos;
}

function parseDateMeta(isoString) {
  if (!isoString) return { year: null, dateLabel: 'Date inconnue' };
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return { year: null, dateLabel: 'Date inconnue' };
  const year = date.getUTCFullYear();
  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return { year, dateLabel };
}

function extFromMime(mimeType) {
  const map = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/heic': '.heic',
    'image/svg+xml': '.svg',
  };
  return map[String(mimeType || '').toLowerCase()] || '.jpg';
}

function toPublicPhoto(photo) {
  const { year, dateLabel } = parseDateMeta(photo.createTime);
  return {
    id: photo.id,
    source: photo.source,
    filename: photo.filename || '',
    createTime: photo.createTime || null,
    year,
    dateLabel,
    caption: photo.caption || '',
    hint: photo.hint || '',
    enabled: photo.enabled !== false,
    width: photo.width || null,
    height: photo.height || null,
    url: `/api/photos/${encodeURIComponent(photo.id)}/image`,
    isDemo: Boolean(photo.isDemo),
  };
}

function buildAuthUrl({ clientId, redirectUri, state }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: PICKER_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeCodeForTokens({ code, clientId, clientSecret, redirectUri }) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Échec de l’échange du code OAuth');
  }
  const tokens = {
    access_token: data.access_token,
    refresh_token: data.refresh_token || getConfig().tokens?.refresh_token || null,
    scope: data.scope || PICKER_SCOPE,
    token_type: data.token_type || 'Bearer',
    expiry_date: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
  };
  saveConfig({ tokens });
  return tokens;
}

async function getValidAccessToken() {
  const cfg = getConfig();
  const tokens = cfg.tokens;
  if (!tokens) {
    throw new Error('Compte Google non connecté. Connecte-toi d’abord depuis la console animateur.');
  }
  const stillValid = tokens.access_token && tokens.expiry_date && Date.now() < tokens.expiry_date;
  if (stillValid) return tokens.access_token;

  if (!tokens.refresh_token) {
    throw new Error('Session Google expirée. Reconnecte-toi avec Google.');
  }
  if (!cfg.googleClientId || !cfg.googleClientSecret) {
    throw new Error('Identifiants Google OAuth manquants.');
  }

  const body = new URLSearchParams({
    client_id: cfg.googleClientId,
    client_secret: cfg.googleClientSecret,
    refresh_token: tokens.refresh_token,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Impossible de rafraîchir le token Google.');
  }
  const refreshed = {
    ...tokens,
    access_token: data.access_token,
    expiry_date: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
  };
  saveConfig({ tokens: refreshed });
  return refreshed.access_token;
}

function appendAutoclose(pickerUri) {
  if (!pickerUri) return '';
  const qIndex = pickerUri.indexOf('?');
  const base = qIndex === -1 ? pickerUri : pickerUri.slice(0, qIndex);
  const query = qIndex === -1 ? '' : pickerUri.slice(qIndex);
  const withClose = base.endsWith('/autoclose') ? base : `${base.replace(/\/$/, '')}/autoclose`;
  return `${withClose}${query}`;
}

async function createPickerSession() {
  const accessToken = await getValidAccessToken();
  const res = await fetch(`${PICKER_API_BASE}/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || `Erreur Picker API (${res.status})`);
  }
  return {
    id: data.id,
    pickerUri: appendAutoclose(data.pickerUri),
    rawPickerUri: data.pickerUri,
    pollingConfig: data.pollingConfig || null,
    expireTime: data.expireTime || null,
    mediaItemsSet: Boolean(data.mediaItemsSet),
  };
}

async function getPickerSession(sessionId) {
  const accessToken = await getValidAccessToken();
  const res = await fetch(`${PICKER_API_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || `Erreur de suivi de session (${res.status})`);
  }
  return data;
}

async function deletePickerSession(sessionId) {
  try {
    const accessToken = await getValidAccessToken();
    await fetch(`${PICKER_API_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    // Nettoyage best-effort
  }
}

async function fetchAllSessionMediaItems(sessionId) {
  const accessToken = await getValidAccessToken();
  const items = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({
      sessionId,
      pageSize: '100',
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetch(`${PICKER_API_BASE}/mediaItems?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || `Impossible de lister les photos (${res.status})`);
    }
    if (Array.isArray(data.mediaItems)) {
      items.push(...data.mediaItems);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return items;
}

async function downloadAndCacheGooglePhoto(item, accessToken) {
  const mediaFile = item.mediaFile || {};
  if (!mediaFile.baseUrl) {
    throw new Error('baseUrl manquant pour un élément Google Photos');
  }

  const sizedUrl = `${mediaFile.baseUrl}=w1600-h1200`;
  const res = await fetch(sizedUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Téléchargement impossible (${res.status}) pour ${mediaFile.filename || item.id}`);
  }
  const contentType = res.headers.get('content-type') || mediaFile.mimeType || 'image/jpeg';
  const ext = extFromMime(contentType);
  const safeId = `gp_${sanitizeId(item.id)}`;
  const filePath = path.join(CACHE_DIR, `${safeId}${ext}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(filePath, buffer);

  return {
    id: safeId,
    googleId: item.id,
    source: 'google_picker',
    filename: mediaFile.filename || `${safeId}${ext}`,
    mimeType: contentType,
    localFile: path.basename(filePath),
    createTime: item.createTime || null,
    width: mediaFile.mediaFileMetadata?.width ? Number(mediaFile.mediaFileMetadata.width) : null,
    height: mediaFile.mediaFileMetadata?.height ? Number(mediaFile.mediaFileMetadata.height) : null,
    caption: '',
    hint: '',
    enabled: true,
    importedAt: new Date().toISOString(),
  };
}

async function importFromPickerSession(sessionId, onProgress) {
  const rawItems = await fetchAllSessionMediaItems(sessionId);
  const photoItems = rawItems.filter((item) => item.type === 'PHOTO');
  const skippedVideos = rawItems.length - photoItems.length;

  const accessToken = await getValidAccessToken();
  const existing = loadPhotos();
  const byGoogleId = new Map(existing.filter((p) => p.googleId).map((p) => [p.googleId, p]));

  const imported = [];
  const errors = [];

  for (let i = 0; i < photoItems.length; i += 1) {
    const item = photoItems[i];
    try {
      const record = await downloadAndCacheGooglePhoto(item, accessToken);
      const prev = byGoogleId.get(item.id);
      if (prev) {
        record.caption = prev.caption || '';
        record.hint = prev.hint || '';
        record.enabled = prev.enabled !== false;
        const idx = existing.findIndex((p) => p.id === prev.id);
        if (idx !== -1) existing[idx] = record;
      } else {
        existing.push(record);
      }
      imported.push(record);
    } catch (err) {
      errors.push(err.message);
    }
    if (onProgress) {
      onProgress({ current: i + 1, total: photoItems.length });
    }
  }

  savePhotos(existing);
  await deletePickerSession(sessionId);

  return {
    importedCount: imported.length,
    skippedVideos,
    errors,
    photos: existing.map(toPublicPhoto),
  };
}

function addLocalUploadedPhotos(files) {
  const existing = loadPhotos();
  const added = [];

  for (const file of files) {
    const id = `loc_${crypto.randomBytes(6).toString('hex')}`;
    const ext = path.extname(file.originalname || '') || extFromMime(file.mimetype);
    const localFile = `${id}${ext}`;
    const targetPath = path.join(CACHE_DIR, localFile);
    fs.renameSync(file.path, targetPath);

    const record = {
      id,
      source: 'local_upload',
      filename: file.originalname || localFile,
      mimeType: file.mimetype || 'image/jpeg',
      localFile,
      createTime: file.lastModified ? new Date(Number(file.lastModified)).toISOString() : new Date().toISOString(),
      caption: path.basename(file.originalname || '', ext).replace(/[_-]+/g, ' ').trim(),
      hint: '',
      enabled: true,
      importedAt: new Date().toISOString(),
    };
    existing.push(record);
    added.push(record);
  }

  savePhotos(existing);
  return added.map(toPublicPhoto);
}

function createDemoSvg({ bg1, bg2, emoji, title, subtitle, accent }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="45%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#g)"/>
  <rect width="1200" height="800" fill="url(#glow)"/>
  <circle cx="150" cy="140" r="8" fill="#ffffff" opacity="0.55"/>
  <circle cx="290" cy="80" r="5" fill="#ffffff" opacity="0.45"/>
  <circle cx="960" cy="120" r="7" fill="#ffffff" opacity="0.6"/>
  <circle cx="1070" cy="240" r="4" fill="#ffffff" opacity="0.4"/>
  <circle cx="220" cy="640" r="6" fill="#ffffff" opacity="0.35"/>
  <circle cx="1010" cy="670" r="9" fill="#ffffff" opacity="0.4"/>
  <rect x="64" y="64" width="1072" height="672" rx="44" fill="none" stroke="${accent}" stroke-width="5" stroke-opacity="0.55"/>
  <text x="600" y="385" font-size="220" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
  <text x="600" y="565" font-family="Segoe UI, Arial, sans-serif" font-size="56" font-weight="700" fill="#fff8e7" text-anchor="middle">${title}</text>
  <text x="600" y="625" font-family="Segoe UI, Arial, sans-serif" font-size="30" fill="#f2dfc1" opacity="0.9" text-anchor="middle">${subtitle}</text>
</svg>`;
}

function loadDemoPhotos() {
  const existing = loadPhotos();
  const demoDefs = [
    {
      id: 'demo_ski_2018',
      bg1: '#12314f',
      bg2: '#1f648e',
      accent: '#a9e2ff',
      emoji: '⛷️🏔️',
      title: 'Vacances au ski',
      subtitle: 'Souvenir de démonstration',
      createTime: '2018-02-17T14:20:00Z',
      caption: 'Descente en famille à la montagne',
      hint: 'Il faisait très froid et on avait les joues rouges !',
    },
    {
      id: 'demo_plage_2020',
      bg1: '#0e4c64',
      bg2: '#e69f48',
      accent: '#ffe38f',
      emoji: '🏖️☀️',
      title: 'Été au bord de la mer',
      subtitle: 'Souvenir de démonstration',
      createTime: '2020-07-24T17:45:00Z',
      caption: 'Château de sable et glaces au soleil',
      hint: 'Un grand moment avec les serviettes pleines de sable',
    },
    {
      id: 'demo_noel_2022',
      bg1: '#231015',
      bg2: '#7a1f2b',
      accent: '#f5c76b',
      emoji: '🎄🎁',
      title: 'Réveillon de Noël',
      subtitle: 'Souvenir de démonstration',
      createTime: '2022-12-25T09:10:00Z',
      caption: 'Ouverture des cadeaux sous le sapin',
      hint: 'Tout le monde était encore en pyjama !',
    },
    {
      id: 'demo_gateau_2023',
      bg1: '#3a1f3d',
      bg2: '#8c3b5e',
      accent: '#ffd0e0',
      emoji: '🎂🎉',
      title: 'Anniversaire surprise',
      subtitle: 'Souvenir de démonstration',
      createTime: '2023-05-13T16:30:00Z',
      caption: 'Les bougies soufflées tous ensemble',
      hint: 'Attention au glaçage au chocolat',
    },
    {
      id: 'demo_randonnee_2024',
      bg1: '#153b2c',
      bg2: '#2e6f4f',
      accent: '#b9f0c8',
      emoji: '🌲🥾',
      title: 'Grande balade en forêt',
      subtitle: 'Souvenir de démonstration',
      createTime: '2024-09-29T11:05:00Z',
      caption: 'Pique-nique au milieu des sapins',
      hint: 'On a même ramassé des châtaignes',
    },
    {
      id: 'demo_neige_2019',
      bg1: '#1a2744',
      bg2: '#4f6d9a',
      accent: '#d6e9ff',
      emoji: '⛄🧣',
      title: 'Bonhomme de neige géant',
      subtitle: 'Souvenir de démonstration',
      createTime: '2019-01-19T15:00:00Z',
      caption: 'Carotte pour le nez et vieille écharpe',
      hint: 'Les gants étaient complètement trempés',
    },
  ];

  const existingIds = new Set(existing.map((p) => p.id));
  let added = 0;

  for (const def of demoDefs) {
    const localFile = `${def.id}.svg`;
    const filePath = path.join(CACHE_DIR, localFile);
    fs.writeFileSync(filePath, createDemoSvg(def), 'utf8');

    if (!existingIds.has(def.id)) {
      existing.push({
        id: def.id,
        source: 'demo',
        filename: localFile,
        mimeType: 'image/svg+xml',
        localFile,
        createTime: def.createTime,
        caption: def.caption,
        hint: def.hint,
        enabled: true,
        isDemo: true,
        importedAt: new Date().toISOString(),
      });
      added += 1;
    }
  }

  savePhotos(existing);
  return { added, photos: existing.map(toPublicPhoto) };
}

function updatePhoto(id, patch) {
  const photos = loadPhotos();
  const idx = photos.findIndex((p) => p.id === id);
  if (idx === -1) return null;

  if (typeof patch.caption === 'string') photos[idx].caption = patch.caption.slice(0, 140);
  if (typeof patch.hint === 'string') photos[idx].hint = patch.hint.slice(0, 180);
  if (typeof patch.enabled === 'boolean') photos[idx].enabled = patch.enabled;
  if (typeof patch.createTime === 'string') {
    const d = new Date(patch.createTime);
    if (!Number.isNaN(d.getTime())) {
      photos[idx].createTime = d.toISOString();
    }
  }

  savePhotos(photos);
  return toPublicPhoto(photos[idx]);
}

function deletePhoto(id) {
  const photos = loadPhotos();
  const target = photos.find((p) => p.id === id);
  if (!target) return false;

  if (target.localFile) {
    const safeName = path.basename(target.localFile);
    const fullPath = path.join(CACHE_DIR, safeName);
    if (fs.existsSync(fullPath)) {
      try { fs.unlinkSync(fullPath); } catch {}
    }
  }
  savePhotos(photos.filter((p) => p.id !== id));
  return true;
}

function clearAllPhotos({ onlyDemo = false } = {}) {
  const photos = loadPhotos();
  const keep = [];
  for (const p of photos) {
    const shouldRemove = onlyDemo ? Boolean(p.isDemo) : true;
    if (shouldRemove) {
      if (p.localFile) {
        const fullPath = path.join(CACHE_DIR, path.basename(p.localFile));
        if (fs.existsSync(fullPath)) {
          try { fs.unlinkSync(fullPath); } catch {}
        }
      }
    } else {
      keep.push(p);
    }
  }
  savePhotos(keep);
  return keep.map(toPublicPhoto);
}

function getPhotoFilePath(id) {
  const photos = loadPhotos();
  const target = photos.find((p) => p.id === id);
  if (!target || !target.localFile) return null;
  const safeName = path.basename(target.localFile);
  const fullPath = path.join(CACHE_DIR, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return { filePath: fullPath, mimeType: target.mimeType || 'image/jpeg' };
}

module.exports = {
  CACHE_DIR,
  PICKER_SCOPE,
  loadPhotos,
  toPublicPhoto,
  parseDateMeta,
  buildAuthUrl,
  exchangeCodeForTokens,
  getValidAccessToken,
  createPickerSession,
  getPickerSession,
  deletePickerSession,
  importFromPickerSession,
  addLocalUploadedPhotos,
  loadDemoPhotos,
  updatePhoto,
  deletePhoto,
  clearAllPhotos,
  getPhotoFilePath,
};
