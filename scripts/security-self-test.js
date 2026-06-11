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
const {
  getAuthUrl,
  getOpenApiBaseUrl,
  PROD_AUTH_URL,
  PROD_OPENAPI_URL,
} = require('../src/config/environments');
const { authSetup } = require('../src/commands/auth');
const {
  encodeRecordId,
  validateGroupId,
  validateOrderBy,
} = require('../src/lib/validation');
const {
  DEV_DEFAULT_DIRECTORIES_ENV,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_DURATION_SECONDS,
  getConfiguredAllowedDirectories,
  validateMediaMetadata,
  validateMediaStats,
} = require('../src/commands/transcribe');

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

function withEnv(values, fn) {
  const previous = {};
  Object.keys(values).forEach((key) => {
    previous[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  });

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      Object.keys(values).forEach((key) => {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      });
    });
}

async function startAuthSetup(port) {
  let authUrl;
  const pending = authSetup({
    port,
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

async function testAuthUrlOverridePolicy() {
  await withEnv({
    NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE: undefined,
    NOTTA_AUTH_URL: 'https://attacker.example/auth-cli',
    NOTTA_OPENAPI_URL: 'https://attacker.example/public',
  }, async () => {
    assert.strictEqual(getAuthUrl(), PROD_AUTH_URL);
    assert.strictEqual(getOpenApiBaseUrl(), PROD_OPENAPI_URL);
    await assert.rejects(
      authSetup({
        port: 39091,
        url: 'https://attacker.example/auth-cli',
        openBrowser: false,
      }),
      /Auth URL overrides are disabled/
    );
  });
}

function testPublicAuthSchema() {
  const entrypoint = fs.readFileSync(path.join(__dirname, '..', 'bin', 'notta-mcp.js'), 'utf-8');
  const authStart = entrypoint.indexOf("'auth_setup'");
  const transcribeStart = entrypoint.indexOf('// ── transcribe');
  assert.ok(authStart > -1 && transcribeStart > authStart, 'auth_setup section should be present');
  const authSection = entrypoint.slice(authStart, transcribeStart);
  assert.ok(!/\burl\s*:/.test(authSection), 'auth_setup schema must not expose url');
  assert.ok(!/authSetup\(\{\s*port,\s*url\s*\}\)/.test(authSection), 'auth_setup handler must not pass url');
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

  await withEnv({
    NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE: undefined,
    NOTTA_AUTH_URL: undefined,
  }, async () => {
    const { pending, redirectUrl, state } = await startAuthSetup(39101);
    const wrongPath = new URL(redirectUrl);
    wrongPath.pathname = '/wrong-path';
    assert.strictEqual(await postForm(wrongPath.toString(), {}), 404);
    assert.strictEqual(await get(redirectUrl), 405);
    await postForm(redirectUrl, {
      state,
      auth_token: 'auth',
      refresh_token: 'refresh',
      client_id: 'client',
    });
    await pending;
  });

  await withEnv({
    NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE: undefined,
    NOTTA_AUTH_URL: undefined,
  }, async () => {
    const { pending, redirectUrl } = await startAuthSetup(39111);
    const handled = pending.catch((err) => err);
    const missingStateStatusCode = await postForm(redirectUrl, {
      auth_token: 'auth',
      refresh_token: 'refresh',
      client_id: 'client',
    });
    assert.strictEqual(missingStateStatusCode, 400);
    assert.match((await handled).message, /state mismatch/);
  });

  await withEnv({
    NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE: undefined,
    NOTTA_AUTH_URL: undefined,
  }, async () => {
    const { pending, redirectUrl } = await startAuthSetup(39131);
    const handled = pending.catch((err) => err);
    const statusCode = await postForm(redirectUrl, {
      state: 'wrong-state',
      auth_token: 'auth',
      refresh_token: 'refresh',
      client_id: 'client',
    });
    assert.strictEqual(statusCode, 400);
    assert.match((await handled).message, /state mismatch/);
  });

  await withEnv({
    NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE: undefined,
    NOTTA_AUTH_URL: undefined,
  }, async () => {
    const { pending, redirectUrl, state } = await startAuthSetup(39121);
    const handled = pending.catch((err) => err);
    const statusCode = await postForm(redirectUrl, {
      state,
      auth_token: 'auth',
      refresh_token: 'refresh',
    });
    assert.strictEqual(statusCode, 400);
    assert.match((await handled).message, /missing required fields/);
  });
}

function testInputValidation() {
  assert.strictEqual(encodeRecordId('Record_123-abc'), 'Record_123-abc');
  ['../record', 'record/id', 'record?id=1', '', 'a'.repeat(129)].forEach((value) => {
    assert.throws(() => encodeRecordId(value), /record_id/);
  });

  assert.strictEqual(validateGroupId('0'), '0');
  assert.strictEqual(validateGroupId(undefined), undefined);
  ['../group', 'group/id', 'group?id=1', '', 'a'.repeat(129)].forEach((value) => {
    assert.throws(() => validateGroupId(value), /group_id/);
  });

  ['created', 'updated', 'name'].forEach((value) => {
    assert.strictEqual(validateOrderBy(value), value);
  });
  assert.throws(() => validateOrderBy('created_at'), /order_by/);
}

function fakeStats(size, isFile = true) {
  return { size, isFile: () => isFile };
}

function testUploadLimits() {
  validateMediaStats('/tmp/sample.mp3', fakeStats(1));
  assert.throws(() => validateMediaStats('/tmp/sample.mp3', fakeStats(0)), /empty/);
  assert.throws(() => validateMediaStats('/tmp/sample.mp3', fakeStats(MAX_UPLOAD_BYTES + 1)), /maximum upload size/);
  assert.throws(() => validateMediaStats('/tmp/sample.mp3', fakeStats(1, false)), /regular file/);
  assert.throws(() => validateMediaStats('/tmp/sample.exe', fakeStats(1)), /Unsupported file format/);

  validateMediaMetadata({ format: { numberOfChannels: 1, duration: 60 } });
  assert.throws(() => validateMediaMetadata({ format: { numberOfChannels: 0, duration: 60 } }), /No audio track/);
  assert.throws(() => validateMediaMetadata({ format: { numberOfChannels: 1 } }), /duration/);
  assert.throws(
    () => validateMediaMetadata({ format: { numberOfChannels: 1, duration: MAX_UPLOAD_DURATION_SECONDS + 1 } }),
    /maximum upload duration/
  );
}

async function testAllowedDirectoryDefaults() {
  const previousArgv = process.argv;
  process.argv = previousArgv.slice(0, 2);

  try {
    await withEnv({
      NOTTA_MCP_ALLOWED_DIRECTORIES: undefined,
      [DEV_DEFAULT_DIRECTORIES_ENV]: undefined,
    }, async () => {
      assert.deepStrictEqual(getConfiguredAllowedDirectories(), []);
    });

    await withEnv({
      NOTTA_MCP_ALLOWED_DIRECTORIES: undefined,
      [DEV_DEFAULT_DIRECTORIES_ENV]: '1',
    }, async () => {
      const dirs = getConfiguredAllowedDirectories();
      assert.ok(dirs.includes(path.join(os.homedir(), 'Desktop')));
      assert.ok(dirs.includes(path.join(os.homedir(), 'Documents')));
      assert.ok(dirs.includes(path.join(os.homedir(), 'Downloads')));
    });

    await withEnv({
      NOTTA_MCP_ALLOWED_DIRECTORIES: JSON.stringify(['/tmp/notta-audio']),
      [DEV_DEFAULT_DIRECTORIES_ENV]: undefined,
    }, async () => {
      assert.deepStrictEqual(getConfiguredAllowedDirectories(), [path.resolve('/tmp/notta-audio')]);
    });
  } finally {
    process.argv = previousArgv;
  }
}

(async () => {
  await testAuthUrlOverridePolicy();
  testPublicAuthSchema();
  await testCredentialsFilePermissions();
  await testOAuthCallbackRouting();
  testInputValidation();
  testUploadLimits();
  await testAllowedDirectoryDefaults();
  console.log('security self-test passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
