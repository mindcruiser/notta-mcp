const PROD_AUTH_URL      = 'https://app.notta.ai/auth-cli';
const PROD_OPENAPI_URL   = 'https://api.notta.io/public';

function getAuthUrl() {
  return process.env.NOTTA_AUTH_URL || PROD_AUTH_URL;
}

function getOpenApiBaseUrl() {
  return process.env.NOTTA_OPENAPI_URL || PROD_OPENAPI_URL;
}

module.exports = { getAuthUrl, getOpenApiBaseUrl };
