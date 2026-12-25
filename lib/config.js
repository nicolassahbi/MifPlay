const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn(`Impossible de lire ${filePath}:`, err.message);
  }
  return fallback;
}

function writeJson(filePath, data) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function getConfig() {
  ensureDir(DATA_DIR);
  const stored = readJson(CONFIG_FILE, {});
  return {
    googleClientId: process.env.GOOGLE_CLIENT_ID || stored.googleClientId || '',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || stored.googleClientSecret || '',
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || stored.googleRedirectUri || '',
    tokens: stored.tokens || null,
    updatedAt: stored.updatedAt || null,
  };
}

function saveConfig(patch) {
  ensureDir(DATA_DIR);
  const current = readJson(CONFIG_FILE, {});
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  writeJson(CONFIG_FILE, next);
  return getConfig();
}

function clearTokens() {
  return saveConfig({ tokens: null });
}

function getPublicGoogleStatus(port) {
  const cfg = getConfig();
  const redirectUri = cfg.googleRedirectUri || `http://localhost:${port}/api/auth/google/callback`;
  const hasCredentials = Boolean(cfg.googleClientId && cfg.googleClientSecret);
  const isConnected = Boolean(cfg.tokens && (cfg.tokens.access_token || cfg.tokens.refresh_token));
  const expiresAt = cfg.tokens?.expiry_date || null;
  return {
    hasCredentials,
    clientIdPreview: cfg.googleClientId
      ? `${cfg.googleClientId.slice(0, 14)}…${cfg.googleClientId.slice(-10)}`
      : '',
    redirectUri,
    isConnected,
    expiresAt,
  };
}

module.exports = {
  DATA_DIR,
  ensureDir,
  readJson,
  writeJson,
  getConfig,
  saveConfig,
  clearTokens,
  getPublicGoogleStatus,
};
