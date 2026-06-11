const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const {
  CREDENTIALS_DIR_MODE,
  CREDENTIALS_FILE_MODE,
  loadCredentials,
  saveCredentials,
  updateCredentials,
} = require('../src/lib/credentials');
const { authSetup } = require('../src/commands/auth');

function mode(filePath) {
  return fs.statSync(filePath).mode & 0o777;
}

function postForm(url, body) {
  return new Promise((resolve, reject) => {
    const payload = new URLSearchParams(body).toString();
    const target = new URL(url);
    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload),
      },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    }).on('error', reject);
  });
}

async function startAuthSetup(port) {
  let authUrl;
  const pending = authSetup({
    port,
    url: 'https://app.notta.ai/auth-cli',
    openBrowser: false,
    onAuthUrl: (url) => { authUrl = url; },
  });

  for (let attempts = 0; attempts < 50 && !authUrl; attempts += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  assert.ok(authUrl, 'authSetup should expose auth URL to test hook');
  const redirectUrl = new URL(authUrl).searchParams.get('redirect_url');
  const state = new URL(authUrl).searchParams.get('state');
  assert.ok(redirectUrl, 'auth URL should include redirect_url');
  assert.ok(state, 'auth URL should include state');

  return { pending, redirectUrl, state };
}

async function testCredentialsFilePermissions() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'notta-credentials-'));
  const credentialsFile = path.join(tempRoot, 'nested', 'credentials.json');
  process.env.NOTTA_CLI_CREDENTIALS_FILE = credentialsFile;

  saveCredentials({
    auth_token: 'auth',
    refresh_token: 'refresh',
    client_id: 'client',
    s3_credentials: {
      secret_access_key: 'secret',
      session_token: 'session',
    },
  });

  if (process.platform !== 'win32') {
    assert.strictEqual(mode(path.dirname(credentialsFile)), CREDENTIALS_DIR_MODE);
    assert.strictEqual(mode(credentialsFile), CREDENTIALS_FILE_MODE);
  }

  const stored = JSON.parse(fs.readFileSync(credentialsFile, 'utf-8'));
  assert.deepStrictEqual(stored, {
    auth_token: 'auth',
    refresh_token: 'refresh',
    client_id: 'client',
  });

  updateCredentials({
    auth_token: 'auth2',
    s3_credentials: {
      secret_access_key: 'secret2',
      session_token: 'session2',
    },
  });

  const updated = fs.readFileSync(credentialsFile, 'utf-8');
  assert.ok(!updated.includes('secret_access_key'));
  assert.ok(!updated.includes('session_token'));
  assert.strictEqual(loadCredentials().auth_token, 'auth2');
}

async function testOAuthCallbackRouting() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'notta-auth-'));
  process.env.NOTTA_CLI_CREDENTIALS_FILE = path.join(tempRoot, 'credentials.json');

  {
    const { pending, redirectUrl } = await startAuthSetup(39101);
    const wrongPath = new URL(redirectUrl);
    wrongPath.pathname = '/wrong-path';
    assert.strictEqual(await postForm(wrongPath.toString(), {}), 404);
    assert.strictEqual(await get(redirectUrl), 405);
    await postForm(redirectUrl, {
      auth_token: 'auth',
      refresh_token: 'refresh',
      client_id: 'client',
    });
    await pending;
  }

  {
    const { pending, redirectUrl } = await startAuthSetup(39111);
    const handled = pending.catch((err) => err);
    const statusCode = await postForm(redirectUrl, {
      state: 'wrong-state',
      auth_token: 'auth',
      refresh_token: 'refresh',
      client_id: 'client',
    });
    assert.strictEqual(statusCode, 400);
    assert.match((await handled).message, /state mismatch/);
  }

  {
    const { pending, redirectUrl } = await startAuthSetup(39121);
    const handled = pending.catch((err) => err);
    const statusCode = await postForm(redirectUrl, {
      auth_token: 'auth',
      refresh_token: 'refresh',
    });
    assert.strictEqual(statusCode, 400);
    assert.match((await handled).message, /missing required fields/);
  }
}

(async () => {
  await testCredentialsFilePermissions();
  await testOAuthCallbackRouting();
  console.log('security self-test passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
