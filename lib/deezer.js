const path = require('path');
const { DATA_DIR, ensureDir, readJson, writeJson } = require('./config');

const DEEZER_FILE = path.join(DATA_DIR, 'deezer_playlists.json');
const DEEZER_API = 'https://api.deezer.com';

function loadPlaylists() {
  ensureDir(DATA_DIR);
  const list = readJson(DEEZER_FILE, []);
  return Array.isArray(list) ? list : [];
}

function savePlaylists(list) {
  ensureDir(DATA_DIR);
  writeJson(DEEZER_FILE, list);
  return list;
}

function toPublicPlaylist(pl) {
  return {
    id: pl.id,
    playlistId: pl.playlistId,
    ownerName: pl.ownerName,
    ownerPlayerId: pl.ownerPlayerId || null,
    playlistTitle: pl.playlistTitle,
    cover: pl.cover || '',
    trackCount: Array.isArray(pl.tracks) ? pl.tracks.length : 0,
    importedAt: pl.importedAt || null,
  };
}

async function resolvePlaylistId(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) throw new Error('Colle un lien ou un ID de playlist Deezer.');

  // ID numérique direct
  if (/^\d+$/.test(input)) return input;

  // URL contenant /playlist/{id}
  const directMatch = input.match(/\/playlist\/(\d+)/i);
  if (directMatch) return directMatch[1];

  // Lien court link.deezer.com/s/... -> suivre la redirection
  if (/^https?:\/\/link\.deezer\.com\//i.test(input)) {
    const res = await fetch(input, { redirect: 'follow' });
    const finalUrl = res.url || '';
    const redirectedMatch = finalUrl.match(/\/playlist\/(\d+)/i);
    if (redirectedMatch) return redirectedMatch[1];
    const html = await res.text().catch(() => '');
    const htmlMatch = html.match(/playlist\/(\d+)/i);
    if (htmlMatch) return htmlMatch[1];
  }

  throw new Error(
    'Impossible de trouver l’ID de la playlist. Copie un lien Deezer du type https://www.deezer.com/fr/playlist/123456789 (ou un lien de partage).'
  );
}

async function fetchAndSavePlaylist({ ownerName, ownerPlayerId = null, url }) {
  const cleanOwner = String(ownerName || '').trim().slice(0, 24);
  if (!cleanOwner) throw new Error('Indique le prénom de la personne (ex. Papa, Maman, Léo…).');
  const cleanPlayerId = ownerPlayerId ? String(ownerPlayerId).trim().slice(0, 40) : null;

  const playlistId = await resolvePlaylistId(url);

  const metaRes = await fetch(`${DEEZER_API}/playlist/${encodeURIComponent(playlistId)}`);
  const meta = await metaRes.json();
  if (!metaRes.ok || meta.error) {
    throw new Error(
      meta.error?.message === 'no data'
        ? 'Playlist introuvable ou privée. Passe la playlist en mode Public sur Deezer puis réessaie.'
        : meta.error?.message || 'Erreur lors de la lecture de la playlist Deezer.'
    );
  }

  const tracks = [];
  let nextUrl = `${DEEZER_API}/playlist/${encodeURIComponent(playlistId)}/tracks?limit=100`;
  let pages = 0;

  while (nextUrl && pages < 5) {
    pages += 1;
    const tRes = await fetch(nextUrl);
    const tData = await tRes.json();
    if (!tRes.ok || tData.error) break;
    for (const t of tData.data || []) {
      if (!t?.id || !t?.preview) continue;
      tracks.push({
        id: String(t.id),
        title: String(t.title_short || t.title || 'Titre inconnu'),
        artist: String(t.artist?.name || 'Artiste inconnu'),
        album: String(t.album?.title || ''),
        cover: String(t.album?.cover_big || t.album?.cover_medium || meta.picture_big || ''),
      });
    }
    nextUrl = tData.next || null;
  }

  if (tracks.length === 0) {
    throw new Error(
      'Aucun extrait audio (30 s) disponible dans cette playlist. Vérifie qu’elle est bien publique et contient des titres.'
    );
  }

  let existing = loadPlaylists();
  const id = `dz_${playlistId}`;
  const record = {
    id,
    playlistId,
    ownerName: cleanOwner,
    ownerPlayerId: cleanPlayerId,
    playlistTitle: String(meta.title || `Playlist ${playlistId}`),
    cover: String(meta.picture_big || meta.picture_medium || tracks[0]?.cover || ''),
    tracks,
    importedAt: new Date().toISOString(),
  };

  // Si le même joueur remplace sa playlist depuis son téléphone, on enlève l'ancienne
  if (cleanPlayerId) {
    existing = existing.filter((p) => p.ownerPlayerId !== cleanPlayerId);
  }
  const idx = existing.findIndex((p) => p.id === id);
  if (idx !== -1) existing[idx] = record;
  else existing.push(record);

  savePlaylists(existing);
  return toPublicPlaylist(record);
}

function syncOwnerNameForPlayer(playerId, ownerName) {
  if (!playerId || !ownerName) return false;
  const list = loadPlaylists();
  let changed = false;
  for (const pl of list) {
    if (pl.ownerPlayerId === playerId && pl.ownerName !== ownerName) {
      pl.ownerName = ownerName;
      changed = true;
    }
  }
  if (changed) savePlaylists(list);
  return changed;
}

function getPlaylistForPlayer(playerId, ownerName) {
  const list = loadPlaylists();
  const byId = playerId ? list.find((p) => p.ownerPlayerId === playerId) : null;
  if (byId) return toPublicPlaylist(byId);
  if (ownerName) {
    const lower = String(ownerName).trim().toLowerCase();
    const byName = list.find((p) => String(p.ownerName || '').trim().toLowerCase() === lower);
    if (byName) return toPublicPlaylist(byName);
  }
  return null;
}

function updatePlaylistOwner(id, ownerName) {
  const cleanOwner = String(ownerName || '').trim().slice(0, 24);
  if (!cleanOwner) throw new Error('Le prénom ne peut pas être vide.');
  const list = loadPlaylists();
  const idx = list.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  list[idx].ownerName = cleanOwner;
  savePlaylists(list);
  return toPublicPlaylist(list[idx]);
}

function deletePlaylist(id) {
  const list = loadPlaylists();
  const next = list.filter((p) => p.id !== id);
  if (next.length === list.length) return false;
  savePlaylists(next);
  return true;
}

async function getFreshTrackPreviewUrl(trackId) {
  const cleanId = String(trackId || '').replace(/\D/g, '');
  if (!cleanId) throw new Error('ID de piste invalide');
  const res = await fetch(`${DEEZER_API}/track/${encodeURIComponent(cleanId)}`);
  const data = await res.json();
  if (!res.ok || data.error || !data.preview) {
    throw new Error('Extrait audio indisponible pour ce titre.');
  }
  return data.preview;
}

module.exports = {
  loadPlaylists,
  toPublicPlaylist,
  resolvePlaylistId,
  fetchAndSavePlaylist,
  updatePlaylistOwner,
  syncOwnerNameForPlayer,
  getPlaylistForPlayer,
  deletePlaylist,
  getFreshTrackPreviewUrl,
};
