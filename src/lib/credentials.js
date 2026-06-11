const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_CREDENTIALS_PATH = path.join(os.homedir(), '.config', 'notta_cli', 'credentials.json');
const CREDENTIALS_DIR_MODE = 0o700;
const CREDENTIALS_FILE_MODE = 0o600;
const PERSISTED_CREDENTIAL_FIELDS = ['auth_token', 'refresh_token', 'client_id'];

function getCredentialsPath() {
  return process.env.NOTTA_CLI_CREDENTIALS_FILE || DEFAULT_CREDENTIALS_PATH;
}

function chmodIfPossible(targetPath, mode) {
  if (process.platform === 'win32') return;
  try {
    fs.chmodSync(targetPath, mode);
  } catch (_) {
    // Some filesystems do not support POSIX modes.
  }
}

function ensureCredentialsDirectory(filePath) {
  const dirPath = path.dirname(filePath);
  fs.mkdirSync(dirPath, { recursive: true, mode: CREDENTIALS_DIR_MODE });
  chmodIfPossible(dirPath, CREDENTIALS_DIR_MODE);
}

function sanitizeCredentials(credentials = {}) {
  return PERSISTED_CREDENTIAL_FIELDS.reduce((result, field) => {
    if (credentials[field]) result[field] = credentials[field];
    return result;
  }, {});
}

function loadCredentials() {
  const filePath = getCredentialsPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `No credentials found at ${filePath}.\nPlease run "notta auth setup" first.`
    );
  }
  try {
    chmodIfPossible(filePath, CREDENTIALS_FILE_MODE);
    const creds = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!creds.auth_token || !creds.refresh_token || !creds.client_id) {
      throw new Error(
        'Credentials file is incomplete or corrupted.\nPlease run "notta auth setup" again.'
      );
    }
    return sanitizeCredentials(creds);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(`No credentials found. Please run "notta auth setup" first.`);
    }
    throw err;
  }
}

function saveCredentials(credentials) {
  const filePath = getCredentialsPath();
  ensureCredentialsDirectory(filePath);
  if (fs.existsSync(filePath)) chmodIfPossible(filePath, CREDENTIALS_FILE_MODE);
  const fd = fs.openSync(filePath, 'w', CREDENTIALS_FILE_MODE);
  try {
    fs.writeFileSync(fd, JSON.stringify(sanitizeCredentials(credentials), null, 2), 'utf-8');
  } finally {
    fs.closeSync(fd);
  }
  chmodIfPossible(filePath, CREDENTIALS_FILE_MODE);
}

function updateCredentials(patch) {
  let current = {};
  try { current = loadCredentials(); } catch (_) {}
  const updated = { ...current, ...patch };
  saveCredentials(updated);
  return updated;
}

module.exports = {
  CREDENTIALS_DIR_MODE,
  CREDENTIALS_FILE_MODE,
  getCredentialsPath,
  loadCredentials,
  saveCredentials,
  updateCredentials,
};
