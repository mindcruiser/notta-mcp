const http = require('http');
const crypto = require('crypto');
const {
  DEV_URL_OVERRIDE_ENV,
  getAuthUrl,
  isDevUrlOverrideAllowed,
} = require('../config/environments');
const { saveCredentials, getCredentialsPath } = require('../lib/credentials');

const DEFAULT_PORT = 9999;
const CALLBACK_HOST = '127.0.0.1';
const MAX_CALLBACK_BODY_BYTES = 1024 * 1024;
const AUTH_TIMEOUT_MS = 5 * 60 * 1000;
const ALLOWED_AUTH_ORIGIN = 'https://app.notta.ai';
const ALLOWED_AUTH_PATHNAME = '/auth-cli';

function findAvailablePort(startPort) {
  return new Promise((resolve, reject) => {
    const net = require('net');
    const server = net.createServer();
    server.listen(startPort, CALLBACK_HOST, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', () => {
      if (startPort >= 65535) return reject(new Error('No available port found'));
      resolve(findAvailablePort(startPort + 1));
    });
  });
}
const REQUIRED_CALLBACK_FIELDS = ['auth_token', 'refresh_token', 'client_id'];

function createCallbackState() {
  return crypto.randomBytes(32).toString('base64url');
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
      if (Buffer.byteLength(raw) > MAX_CALLBACK_BODY_BYTES) {
        req.destroy(new Error('Authorization callback payload is too large'));
      }
    });
    req.on('end', () => {
      try {
        const contentType = req.headers['content-type'] || '';
        resolve(
          contentType.includes('application/json')
            ? JSON.parse(raw)
            : Object.fromEntries(new URLSearchParams(raw))
        );
      } catch (err) {
        reject(new Error(`Failed to parse request body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

function buildCredentials(params) {
  const missing = REQUIRED_CALLBACK_FIELDS.filter((f) => !params[f]);
  if (missing.length > 0) {
    throw new Error(`Authorization callback is missing required fields: ${missing.join(', ')}`);
  }
  return {
    auth_token:    params.auth_token,
    refresh_token: params.refresh_token,
    client_id:     params.client_id,
  };
}

function validateCallbackState(params, expectedState) {
  if (!params.state || params.state !== expectedState) {
    throw new Error('Authorization callback state mismatch.');
  }
}

function resolveAuthUrl(options = {}) {
  if (options.url && !isDevUrlOverrideAllowed()) {
    throw new Error(
      `Auth URL overrides are disabled for published builds. Set ${DEV_URL_OVERRIDE_ENV}=1 only for local development.`
    );
  }
  return options.url || getAuthUrl();
}

function validateAuthUrl(authUrl) {
  const url = new URL(authUrl);
  if (
    !isDevUrlOverrideAllowed() &&
    (url.origin !== ALLOWED_AUTH_ORIGIN || url.pathname !== ALLOWED_AUTH_PATHNAME)
  ) {
    throw new Error('Unsupported Notta authorization URL.');
  }
  return url;
}

function buildAuthUrl(authUrl, redirectUrl, state) {
  const url = validateAuthUrl(authUrl);
  url.searchParams.set('redirect_url', redirectUrl);
  url.searchParams.set('state', state);
  return url.toString();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function respondHtml(res, statusCode, title, body) {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body);
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background: #f5f5f5; }
    .card { background: white; border-radius: 12px; padding: 48px 64px; text-align: center; box-shadow: 0 4px 24px rgba(0,0,0,.1); }
    h1 { margin: 0 0 12px; font-size: 24px; }
    p  { margin: 0; color: #666; }
  </style>
</head>
<body><div class="card"><h1>${safeTitle}</h1><p>${safeBody}</p></div></body>
</html>`;
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

async function authSetup(options = {}) {
  const preferredPort = parseInt(options.port, 10) || DEFAULT_PORT;
  const port = await findAvailablePort(preferredPort);
  const authUrl = resolveAuthUrl(options);
  const credentialsPath = getCredentialsPath();
  const state = createCallbackState();
  const callbackPath = `/callback/${state}`;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId;

    function finish(err, message) {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      const complete = () => {
        if (err) reject(err);
        else resolve(message);
      };
      if (server.listening) server.close(complete);
      else complete();
    }

    const server = http.createServer(async (req, res) => {
      const requestUrl = new URL(req.url || '/', `http://${CALLBACK_HOST}:${port}`);

      if (requestUrl.pathname !== callbackPath) {
        res.writeHead(404);
        res.end();
        return;
      }

      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' });
        res.end();
        return;
      }

      try {
        const params = {
          ...Object.fromEntries(requestUrl.searchParams),
          ...await parseBody(req),
        };

        validateCallbackState(params, state);

        if (params.error) {
          const errMsg = params.error;
          respondHtml(res, 400, 'Authorization failed', errMsg);
          finish(new Error(errMsg));
          return;
        }

        const credentials = buildCredentials(params);
        saveCredentials(credentials);

        respondHtml(res, 200, 'Authorization successful!', 'Credentials saved. You can close this tab and return to the terminal.');

        const message = `Authorization successful! Credentials saved to ${credentialsPath}`;
        console.log(`\n✓ ${message}`);

        setTimeout(() => finish(null, message), 500);
      } catch (err) {
        respondHtml(res, 400, 'Authorization failed', err.message);
        finish(err);
      }
    });

    server.on('error', finish);

    server.listen(port, CALLBACK_HOST, async () => {
      timeoutId = setTimeout(() => {
        finish(new Error('Authorization timed out. Please run auth_setup again.'));
      }, AUTH_TIMEOUT_MS);
      let fullAuthUrl;
      try {
        const redirectUrl = `http://${CALLBACK_HOST}:${port}${callbackPath}`;
        fullAuthUrl = buildAuthUrl(authUrl, redirectUrl, state);
      } catch (err) {
        finish(err);
        return;
      }

      if (typeof options.onAuthUrl === 'function') {
        options.onAuthUrl(fullAuthUrl);
      }

      console.log('Opening browser for authorization… (waiting for callback)');

      try {
        if (options.openBrowser === false) {
          console.log(`Please visit: ${fullAuthUrl}`);
        } else {
          const { default: open } = await import('open');
          await open(fullAuthUrl);
        }
      } catch (_) {
        console.log(`Could not open browser automatically.\nPlease visit: ${fullAuthUrl}`);
      }
    });
  });
}

module.exports = { authSetup, buildAuthUrl };
