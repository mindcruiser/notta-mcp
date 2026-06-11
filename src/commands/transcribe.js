const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { get, post } = require('../lib/apiClient');
const { loadCredentials, updateCredentials } = require('../lib/credentials');

const SUPPORTED_EXTENSIONS = new Set([
  '.wav', '.mp3', '.m4a', '.caf', '.aiff', '.avi', '.rmvb',
  '.flv', '.mp4', '.mov', '.wmv', '.wma', '.webm', '.3gp', '.ogg', '.mts',
]);

function expandHome(inputPath) {
  if (inputPath === '~') return require('os').homedir();
  if (inputPath.startsWith(`~${path.sep}`)) {
    return path.join(require('os').homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function parseDirectoryList(value) {
  if (!value) return [];
  const raw = String(value).trim();
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter(Boolean);
    if (typeof parsed === 'string') return [parsed];
  } catch (_) {
    // Fall through to delimiter parsing.
  }

  return raw
    .split(new RegExp(`[${path.delimiter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},\\n]`))
    .map((item) => item.trim())
    .filter(Boolean);
}

function getConfiguredAllowedDirectories() {
  const fromEnv = parseDirectoryList(process.env.NOTTA_MCP_ALLOWED_DIRECTORIES);
  const fromArgs = process.argv.slice(2).filter(Boolean);
  const configured = [...fromEnv, ...fromArgs];

  if (configured.length > 0) {
    return configured.map((dir) => path.resolve(expandHome(dir)));
  }

  const home = require('os').homedir();
  return [
    path.join(home, 'Desktop'),
    path.join(home, 'Documents'),
    path.join(home, 'Downloads'),
  ];
}

function resolveAllowedDirectories() {
  return getConfiguredAllowedDirectories()
    .map((dir) => {
      try {
        return fs.realpathSync(dir);
      } catch (_) {
        return null;
      }
    })
    .filter(Boolean);
}

function isPathInsideDirectory(filePath, directoryPath) {
  const relative = path.relative(directoryPath, filePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertFileIsAllowed(filePath) {
  let resolvedFilePath;
  try {
    resolvedFilePath = fs.realpathSync(filePath);
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`File not found: ${filePath}`);
    throw err;
  }

  const allowedDirectories = resolveAllowedDirectories();
  if (allowedDirectories.length === 0) {
    throw new Error(
      'No valid allowed directories are configured. Reinstall the Notta extension and select at least one folder that contains media files to transcribe.'
    );
  }

  if (!allowedDirectories.some((dir) => isPathInsideDirectory(resolvedFilePath, dir))) {
    throw new Error(
      `File is outside the extension's allowed directories: ${filePath}\n` +
      `Allowed directories:\n${allowedDirectories.map((dir) => `- ${dir}`).join('\n')}`
    );
  }
}

async function validateMediaFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format: "${ext || '(no extension)'}"\n` +
      `Supported formats: ${[...SUPPORTED_EXTENSIONS].map(e => e.slice(1)).join(', ')}`
    );
  }

  const { size } = fs.statSync(filePath);
  if (size === 0) {
    throw new Error('File is empty (0 bytes).');
  }

  // Parse file headers to confirm an audio track exists
  const { parseFile } = await import('music-metadata');
  let metadata;
  try {
    metadata = await parseFile(filePath, { duration: false, skipCovers: true });
  } catch {
    throw new Error('Could not parse the file. It may be corrupted or not a valid audio/video file.');
  }
  const channels = metadata.format.numberOfChannels;
  if (!channels || channels < 1) {
    throw new Error('No audio track found in the file. Only files with at least one audio track can be transcribed.');
  }
}

async function getS3Credentials() {
  const creds = loadCredentials();

  // Check cached S3 credentials
  const s3 = creds.s3_credentials;
  if (s3 && s3.expiration) {
    const now = Math.floor(Date.now() / 1000);
    // Refresh if expiration is within 60 seconds
    if (now < s3.expiration - 60) {
      return s3;
    }
  }

  // Fetch fresh S3 credentials
  console.log('Fetching S3 upload credentials…');
  const data = await get('/transcription/v0/file/upload-credentials');
  updateCredentials({ s3_credentials: data });
  return data;
}

async function uploadToS3(filePath, s3Creds) {
  const { access_key_id, secret_access_key, session_token, region, bucket_name, s3_key_prefix } = s3Creds;
  const ext = path.extname(filePath);
  const randomName = crypto.randomBytes(16).toString('hex'); // 32 hex chars
  const prefix = s3_key_prefix.endsWith('/') ? s3_key_prefix : `${s3_key_prefix}/`;
  const s3Key = `${prefix}${randomName}${ext}`;

  const client = new S3Client({
    region,
    credentials: {
      accessKeyId: access_key_id,
      secretAccessKey: secret_access_key,
      sessionToken: session_token,
    },
  });

  const fileStream = fs.createReadStream(filePath);
  const fileSize = fs.statSync(filePath).size;

  console.log(`Uploading ${path.basename(filePath)} (${(fileSize / 1024 / 1024).toFixed(2)} MB) to S3…`);
  await client.send(new PutObjectCommand({
    Bucket: bucket_name,
    Key: s3Key,
    Body: fileStream,
    ContentLength: fileSize,
  }));

  const s3Url = `https://s3.${region}.amazonaws.com/${bucket_name}/${s3Key}`;
  return s3Url;
}

async function startTranscription(s3Url, language, filePath) {
  const baseName = path.basename(filePath, path.extname(filePath));
  const body = { s3_url: s3Url, record_name: baseName };
  if (language) body.language = language;

  const data = await post('/transcription/v0/file/records', body);
  return data.record_id;
}

async function transcribe(filePath, options = {}) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }
  assertFileIsAllowed(filePath);
  await validateMediaFile(filePath);

  const language = options.language || 'ja-JP';

  const s3Creds = await getS3Credentials();
  const s3Url = await uploadToS3(filePath, s3Creds);
  console.log('File uploaded.');

  console.log('Starting transcription…');
  const recordId = await startTranscription(s3Url, language, filePath);
  console.log(`Record ID: ${recordId}`);

  return { record_id: recordId };
}

module.exports = { transcribe };
