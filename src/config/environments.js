const PROD_AUTH_URL = 'https://app.notta.ai/auth-cli';
const PROD_OPENAPI_URL = 'https://api.notta.io/public';
const DEV_URL_OVERRIDE_ENV = 'NOTTA_MCP_DEV_ALLOW_URL_OVERRIDE';

function isDevUrlOverrideAllowed() {
  return process.env[DEV_URL_OVERRIDE_ENV] === '1';
}

function getAuthUrl() {
  if (isDevUrlOverrideAllowed() && process.env.NOTTA_AUTH_URL) {
    return process.env.NOTTA_AUTH_URL;
  }
  return PROD_AUTH_URL;
}

function getOpenApiBaseUrl() {
  if (isDevUrlOverrideAllowed() && process.env.NOTTA_OPENAPI_URL) {
    return process.env.NOTTA_OPENAPI_URL;
  }
  return PROD_OPENAPI_URL;
}

module.exports = {
  DEV_URL_OVERRIDE_ENV,
  PROD_AUTH_URL,
  PROD_OPENAPI_URL,
  getAuthUrl,
  getOpenApiBaseUrl,
  isDevUrlOverrideAllowed,
};
