# Notta MCP Desktop Extension Release Notes

This repository contains the public source for the official Notta MCP desktop extension for Claude Desktop.

## Release Checklist

- Install dependencies with `npm ci`.
- Run the release gate with `npm run verify:release`.
- Confirm production dependency audit passes with 0 vulnerabilities.
- Build and package the extension with `npm run mcpb:pack`.
- Install the generated `.mcpb` in Claude Desktop and verify the available tools.

## Security Controls

- Users select allowed media folders during extension installation.
- Manual MCP configuration must pass at least one allowed folder; there are no default allowed folders in published builds.
- `transcribe` rejects files outside allowed folders, files larger than 2 GB, and files longer than 4 hours before upload.
- OAuth credentials are stored locally at `~/.config/notta_cli/credentials.json` with restricted directory and file permissions.
- Temporary S3 upload credentials are kept only in memory.
- Notta API calls use `https://api.notta.io/public`.

## Audit Gate

- Runtime release gate: `npm audit --package-lock-only --omit=dev --audit-level=high --registry=https://registry.npmjs.org` must pass with 0 vulnerabilities.
- Known dev-only exception: full `npm audit` may report a vulnerability chain through `@anthropic-ai/mcpb`. This chain is a packaging devDependency and is not included in the runtime MCPB because packaging installs production dependencies with `npm ci --omit=dev --ignore-scripts`.
- Track the upstream `@anthropic-ai/mcpb` chain and remove this exception once a fixed release is available.
