const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const stagingDir = path.join(rootDir, '.mcpb-build');
const outputFile = path.join(rootDir, 'notta_mcp.mcpb');

function copyRequiredFile(relativePath) {
  const source = path.join(rootDir, relativePath);
  const target = path.join(stagingDir, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.cpSync(source, target, { recursive: true });
}

function run(command, args, options = {}) {
  execFileSync(command, args, {
    cwd: options.cwd || rootDir,
    stdio: 'inherit',
    env: process.env,
  });
}

function mcpbExecutable() {
  const executable = process.platform === 'win32' ? 'mcpb.cmd' : 'mcpb';
  return path.join(rootDir, 'node_modules', '.bin', executable);
}

function main() {
  run(process.execPath, [path.join(rootDir, 'scripts', 'build.js')]);

  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  [
    'manifest.json',
    'package.json',
    'package-lock.json',
    'README.md',
    'License',
    '.mcpbignore',
    'dist',
  ].forEach(copyRequiredFile);

  run('npm', ['ci', '--omit=dev', '--ignore-scripts'], { cwd: stagingDir });
  run(mcpbExecutable(), ['pack', stagingDir, outputFile]);

  fs.rmSync(stagingDir, { recursive: true, force: true });
}

main();
