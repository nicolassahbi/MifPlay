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
    source: pl.source || (String(pl.id || '').startsWith('sp_') ? 'spotify' : 'deezer'),
    ownerName: pl.ownerName,
    ownerPlayerId: pl.ownerPlayerId || null,
    playlistTitle: pl.playlistTitle,
    cover: pl.cover || '',
    trackCount: Array.isArray(pl.tracks) ? pl.tracks.length : 0,
    totalSourceTracks: pl.totalSourceTracks || (Array.isArray(pl.tracks) ? pl.tracks.length : 0),
    importedAt: pl.importedAt || null,
  };
}

function cleanTrackText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function simplifySearchPart(value) {
  return cleanTrackText(value)
    .replace(/\s*\((?:feat\.?|ft\.?|with|remaster(?:ed)?|version|edit|radio edit|live|acoustic)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+-\s+(?:remaster(?:ed)?|\d{4}\s+remaster|radio edit|single version|bonus track).*$/gi, '')
    .trim();
}

function normalizeForCompare(value) {
  return cleanTrackText(value)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolvePlaylistSource(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) throw new Error('Colle un lien ou un ID de playlist Deezer ou Spotify.');

  // URI Spotify directe (spotify:playlist:ID)
  const spUriMatch = input.match(/^spotify:playlist:([a-zA-Z0-9]+)$/i);
  if (spUriMatch) return { source: 'spotify', playlistId: spUriMatch[1] };

  // URL Spotify directe (open.spotify.com/playlist/..., /intl-fr/playlist/..., /embed/playlist/...)
  const spUrlMatch = input.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?playlist\/([a-zA-Z0-9]+)/i);
  if (spUrlMatch) return { source: 'spotify', playlistId: spUrlMatch[1] };

  // Lien court spotify.link/... -> suivre la redirection
  if (/^https?:\/\/spotify\.link\//i.test(input)) {
    const res = await fetch(input, { redirect: 'follow' });
    const finalUrl = res.url || '';
    const redirectedMatch = finalUrl.match(/playlist\/([a-zA-Z0-9]+)/i);
    if (redirectedMatch) return { source: 'spotify', playlistId: redirectedMatch[1] };
    const html = await res.text().catch(() => '');
    const htmlMatch = html.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?playlist\/([a-zA-Z0-9]+)/i);
    if (htmlMatch) return { source: 'spotify', playlistId: htmlMatch[1] };
  }

  // ID numérique direct (Deezer)
  if (/^\d+$/.test(input)) return { source: 'deezer', playlistId: input };

  // URL Deezer contenant /playlist/{id}
  const dzMatch = input.match(/deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?playlist\/(\d+)/i) || input.match(/\/playlist\/(\d+)/i);
  if (dzMatch) return { source: 'deezer', playlistId: dzMatch[1] };

  // Lien court link.deezer.com/s/... -> suivre la redirection
  if (/^https?:\/\/link\.deezer\.com\//i.test(input)) {
    const res = await fetch(input, { redirect: 'follow' });
    const finalUrl = res.url || '';
    const redirectedMatch = finalUrl.match(/\/playlist\/(\d+)/i);
    if (redirectedMatch) return { source: 'deezer', playlistId: redirectedMatch[1] };
    const html = await res.text().catch(() => '');
    const htmlMatch = html.match(/playlist\/(\d+)/i);
    if (htmlMatch) return { source: 'deezer', playlistId: htmlMatch[1] };
  }

  throw new Error(
    'Lien non reconnu. Colle un lien public Deezer (deezer.com/…/playlist/…) ou Spotify (open.spotify.com/playlist/…).'
  );
}

async function resolvePlaylistId(rawInput) {
  const { playlistId } = await resolvePlaylistSource(rawInput);
  return playlistId;
}

async function fetchSpotifyEmbedPlaylist(playlistId) {
  const embedUrl = `https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}`;
  const res = await fetch(embedUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
    },
  });
  if (!res.ok) {
    throw new Error(
      'Playlist Spotify introuvable ou privée. Vérifie qu’elle est bien publique sur Spotify puis réessaie.'
    );
  }
  const html = await res.text();
  const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) {
    throw new Error(
      'Impossible de lire les données publiques de cette playlist Spotify (le format de page a peut-être changé).'
    );
  }

  let data;
  try {
    data = JSON.parse(match[1]);
  } catch {
    throw new Error('Réponse JSON Spotify invalide.');
  }

  const entity = data?.props?.pageProps?.state?.data?.entity;
  if (!entity) {
    throw new Error(
      'Playlist Spotify privée ou vide. Passe-la en mode Public sur Spotify puis réessaie.'
    );
  }

  const rawTracks = Array.isArray(entity.trackList) ? entity.trackList : [];
  if (rawTracks.length === 0) {
    throw new Error('Aucun titre trouvé dans cette playlist Spotify (vérifie qu’elle est publique).');
  }

  const tracks = rawTracks
    .map((t) => {
      const title = cleanTrackText(t.title || t.name);
      let artist = '';
      if (typeof t.subtitle === 'string' && t.subtitle.trim()) {
        artist = cleanTrackText(t.subtitle);
      } else if (Array.isArray(t.artists)) {
        artist = cleanTrackText(t.artists.map((a) => a?.name || '').filter(Boolean).join(', '));
      }
      return { title, artist };
    })
    .filter((t) => t.title);

  const cover =
    entity.coverArt?.sources?.[0]?.url ||
    entity.images?.[0]?.url ||
    '';

  return {
    playlistTitle: cleanTrackText(entity.name || entity.title || `Playlist Spotify ${playlistId}`),
    cover,
    tracks,
  };
}

function scoreDeezerCandidate(candidate, targetTitle, targetArtist) {
  const cTitle = normalizeForCompare(candidate.title_short || candidate.title);
  const cArtist = normalizeForCompare(candidate.artist?.name);
  const tTitle = normalizeForCompare(targetTitle);
  const tArtist = normalizeForCompare(targetArtist.split(',')[0]);

  let score = 0;
  if (cTitle === tTitle) score += 5;
  else if (cTitle.includes(tTitle) || tTitle.includes(cTitle)) score += 3;

  if (tArtist) {
    if (cArtist === tArtist) score += 5;
    else if (cArtist.includes(tArtist) || tArtist.includes(cArtist)) score += 3;
  }
  return score;
}

async function searchDeezerPreviewTrack(title, artist) {
  const primaryArtist = String(artist || '').split(',')[0].trim();
  const cleanTitle = simplifySearchPart(title);
  const cleanArtist = simplifySearchPart(primaryArtist);

  const queries = [];
  if (cleanTitle && cleanArtist) queries.push(`track:"${cleanTitle}" artist:"${cleanArtist}"`);
  if (cleanTitle && cleanArtist) queries.push(`${cleanTitle} ${cleanArtist}`);
  if (title && primaryArtist && `${title} ${primaryArtist}` !== `${cleanTitle} ${cleanArtist}`) {
    queries.push(`${title} ${primaryArtist}`);
  }
  if (!queries.length && cleanTitle) queries.push(cleanTitle);

  for (const q of queries) {
    try {
      const res = await fetch(`${DEEZER_API}/search?q=${encodeURIComponent(q)}&limit=5`);
      if (!res.ok) continue;
      const json = await res.json();
      const candidates = (json.data || []).filter((t) => t?.id && t?.preview);
      if (candidates.length === 0) continue;

      let best = candidates[0];
      let bestScore = scoreDeezerCandidate(best, cleanTitle || title, primaryArtist);
      for (let i = 1; i < candidates.length; i += 1) {
        const s = scoreDeezerCandidate(candidates[i], cleanTitle || title, primaryArtist);
        if (s > bestScore) {
          best = candidates[i];
          bestScore = s;
        }
      }
      // Évite les faux positifs totalement hors sujet si l'artiste était renseigné
      if (primaryArtist && bestScore < 3 && q.startsWith('track:')) continue;
      return {
        id: String(best.id),
        title: String(best.title_short || best.title || title),
        artist: String(best.artist?.name || primaryArtist || 'Artiste inconnu'),
        album: String(best.album?.title || ''),
        cover: String(best.album?.cover_big || best.album?.cover_medium || ''),
      };
    } catch {
      // Essai suivant
    }
  }
  return null;
}

async function fetchAndSaveSpotifyPlaylist({ ownerName, ownerPlayerId, playlistId }) {
  const sp = await fetchSpotifyEmbedPlaylist(playlistId);
  const matched = [];
  const seenIds = new Set();
  const batchSize = 5;

  for (let i = 0; i < sp.tracks.length; i += batchSize) {
    const batch = sp.tracks.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map((t) => searchDeezerPreviewTrack(t.title, t.artist))
    );
    for (const found of results) {
      if (!found || seenIds.has(found.id)) continue;
      seenIds.add(found.id);
      matched.push(found);
    }
  }

  if (matched.length === 0) {
    throw new Error(
      'Les titres de cette playlist Spotify n’ont pas pu être associés à des extraits audio Deezer.'
    );
  }

  let existing = loadPlaylists();
  const id = `sp_${playlistId}`;
  const record = {
    id,
    playlistId,
    source: 'spotify',
    ownerName,
    ownerPlayerId,
    playlistTitle: sp.playlistTitle,
    cover: sp.cover || matched[0]?.cover || '',
    tracks: matched,
    totalSourceTracks: sp.tracks.length,
    importedAt: new Date().toISOString(),
  };

  if (ownerPlayerId) {
    existing = existing.filter((p) => p.ownerPlayerId !== ownerPlayerId);
  }
  const idx = existing.findIndex((p) => p.id === id);
  if (idx !== -1) existing[idx] = record;
  else existing.push(record);

  savePlaylists(existing);
  return toPublicPlaylist(record);
}

async function fetchAndSavePlaylist({ ownerName, ownerPlayerId = null, url }) {
  const cleanOwner = String(ownerName || '').trim().slice(0, 24);
  if (!cleanOwner) throw new Error('Indique le prénom de la personne (ex. Papa, Maman, Léo…).');
  const cleanPlayerId = ownerPlayerId ? String(ownerPlayerId).trim().slice(0, 40) : null;

  const { source, playlistId } = await resolvePlaylistSource(url);

  if (source === 'spotify') {
    return fetchAndSaveSpotifyPlaylist({
      ownerName: cleanOwner,
      ownerPlayerId: cleanPlayerId,
      playlistId,
    });
  }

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
    source: 'deezer',
    ownerName: cleanOwner,
    ownerPlayerId: cleanPlayerId,
    playlistTitle: String(meta.title || `Playlist ${playlistId}`),
    cover: String(meta.picture_big || meta.picture_medium || tracks[0]?.cover || ''),
    tracks,
    totalSourceTracks: tracks.length,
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
  resolvePlaylistSource,
  fetchAndSavePlaylist,
  updatePlaylistOwner,
  syncOwnerNameForPlayer,
  getPlaylistForPlayer,
  deletePlaylist,
  getFreshTrackPreviewUrl,
};
