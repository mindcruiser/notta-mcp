const { loadCredentials, updateCredentials } = require('./credentials');
const { getOpenApiBaseUrl } = require('../config/environments');

const REFRESH_TOKEN_PATH = '/auth/v0/token';

class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

class ApiError extends Error {
  constructor(message, errorCode) {
    super(message);
    this.name = 'ApiError';
    this.errorCode = errorCode;
  }
}

function getBaseUrl() {
  return getOpenApiBaseUrl();
}

async function refreshAuthToken(credentials) {
  const baseUrl = getBaseUrl();
  const refreshUrl = `${baseUrl}${REFRESH_TOKEN_PATH}`;
  const refreshBody = JSON.stringify({ client_id: credentials.client_id, refresh_token: credentials.refresh_token });
  const res = await fetch(refreshUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: refreshBody,
  });
  const json = await res.json();
  if (!res.ok || json.error_code !== 0) {
    throw new AuthError(
      `Token refresh failed: ${json.message || res.statusText}.\nPlease run "notta auth setup" again.`
    );
  }
  // Response field is access_token
  const newAuthToken = json.data.access_token;
  updateCredentials({ auth_token: newAuthToken });
  return newAuthToken;
}

async function doRequest(method, urlPath, fetchOptions, retrying = false) {
  let credentials;
  try {
    credentials = loadCredentials();
  } catch (err) {
    throw new AuthError(err.message);
  }

  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${urlPath}`;

  const headers = {
    Authorization: `Bearer ${credentials.auth_token}`,
    'Client-Id': credentials.client_id,
    ...fetchOptions.headers,
  };

  const res = await fetch(url, { method, ...fetchOptions, headers });
  const rawText = await res.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (_) {
    throw new ApiError(`Server returned non-JSON response: ${rawText.trim()}`, res.status);
  }

  // FastAPI validation error format (no error_code field)
  if (Array.isArray(json.detail)) {
    const msg = json.detail.map(e => `${e.loc.join('.')}: ${e.msg}`).join('; ');
    throw new ApiError(`Validation error: ${msg}`, 422);
  }

  // error_code 100001 means auth_token is invalid or expired
  if (json.error_code === 100001 && !retrying) {
    await refreshAuthToken(credentials);
    return doRequest(method, urlPath, fetchOptions, true);
  }

  if (json.error_code !== 0) {
    throw new ApiError(
      `[${json.error_code}] ${json.message || 'API request failed'} (url: ${urlPath})`,
      json.error_code
    );
  }

  return json.data;
}

async function get(urlPath, params = {}) {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null))
  ).toString();
  return doRequest('GET', qs ? `${urlPath}?${qs}` : urlPath, {});
}

async function post(urlPath, body) {
  return doRequest('POST', urlPath, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

module.exports = { get, post, AuthError, ApiError };
