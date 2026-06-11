const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const SHEBANG = '#!/usr/bin/env node\n';

function prependShebang(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  if (!content.startsWith('#!')) {
    fs.writeFileSync(filePath, SHEBANG + content, 'utf-8');
  }
  fs.chmodSync(filePath, 0o755);
}

const external = [
  'open',
  'music-metadata',             // ESM-only package, must stay external
  '@aws-sdk/client-s3',
  '@aws-sdk/lib-storage',
  '@modelcontextprotocol/sdk',
  '@modelcontextprotocol/*',
];

async function build() {
  await esbuild.build({
    bundle: true,
    platform: 'node',
    target: 'node18',
    external,
    minify: true,
    sourcemap: false,
    entryPoints: [path.join(__dirname, '../bin/notta-mcp.js')],
    outfile: path.join(__dirname, '../dist/notta-mcp.js'),
  });

  prependShebang(path.join(__dirname, '../dist/notta-mcp.js'));
  console.log('[build] dist/notta-mcp.js built successfully.');
}

build().catch((err) => {
  console.error('[build] Failed:', err);
  process.exit(1);
});
