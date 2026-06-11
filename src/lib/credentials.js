const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_CREDENTIALS_PATH = path.join(os.homedir(), '.config', 'notta_cli', 'credentials.json');

function getCredentialsPath() {
  return process.env.NOTTA_CLI_CREDENTIALS_FILE || DEFAULT_CREDENTIALS_PATH;
}

function loadCredentials() {
  const filePath = getCredentialsPath();
  if (!fs.existsSync(filePath)) {
    throw new Error(
      `No credentials found at ${filePath}.\nPlease run "notta auth setup" first.`
    );
  }
  try {
    const creds = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (!creds.auth_token || !creds.refresh_token || !creds.client_id) {
      throw new Error(
        'Credentials file is incomplete or corrupted.\nPlease run "notta auth setup" again.'
      );
    }
    return creds;
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error(`No credentials found. Please run "notta auth setup" first.`);
    }
    throw err;
  }
}

function saveCredentials(credentials) {
  const filePath = getCredentialsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(credentials, null, 2), 'utf-8');
}

function updateCredentials(patch) {
  let current = {};
  try { current = loadCredentials(); } catch (_) {}
  const updated = { ...current, ...patch };
  saveCredentials(updated);
  return updated;
}

module.exports = { getCredentialsPath, loadCredentials, saveCredentials, updateCredentials };
