# Notta Desktop Extension Submission Notes

This branch prepares the Notta MCP server for Claude Desktop Extension / MCPB submission.

## Bundle type

- Type: Desktop Extension / MCPB
- Transport: local stdio
- Runtime: Node.js 18+
- Entry point: `dist/notta-mcp.js`

## Data and permissions

- Users select allowed media folders during extension installation.
- `transcribe` validates that the requested local file is inside an allowed folder before reading it.
- Manual MCP configuration must pass at least one allowed folder; there are no default allowed folders in published builds.
- `transcribe` rejects files larger than 2 GB or longer than 4 hours before upload.
- OAuth credentials are stored locally at `~/.config/notta_cli/credentials.json` with restricted directory/file permissions.
- Audio/video files are uploaded using Notta-provided S3 credentials and then submitted to Notta for transcription. Temporary S3 credentials are kept only in memory.
- Notta API calls use `https://api.notta.io/public`.
- Privacy policy: https://www.notta.ai/en/privacy

## Tool annotations

- `auth_setup`: writes local credentials, opens browser, not read-only.
- `transcribe`: uploads a media file and creates a Notta transcription record, not read-only and not destructive.
- `status`, `view`, `search`, `list`: read-only Notta record operations.

## Reviewer test flow

1. Install dependencies: `npm ci`.
2. Run the submission gate: `npm run verify:submission`.
3. Install the generated `.mcpb` in Claude Desktop.
4. During installation, select folders containing test media files.
5. Ask Claude to run `auth_setup`, then authorize a reviewer Notta account.
6. Run `transcribe` on a media file inside an allowed folder.
7. Use `status`, `view`, `search`, and `list` to verify record access.

## Audit gate

- Runtime release gate: `npm audit --package-lock-only --omit=dev --audit-level=high --registry=https://registry.npmjs.org` must pass with 0 vulnerabilities.
- Known dev-only exception: full `npm audit` may report `@anthropic-ai/mcpb -> @inquirer/prompts -> @inquirer/editor -> external-editor -> tmp`. This chain is a packaging devDependency and is not included in the runtime MCPB because packaging installs production dependencies with `npm ci --omit=dev --ignore-scripts`.
- Track the upstream `@anthropic-ai/mcpb` chain and remove this exception once a fixed release is available.

## Submission assets still needed outside this repo

- Final Notta logo/icon asset for the directory listing, if the submission form requires one.
- Reviewer Notta account with sample records and permission to create a file transcription.
- Product/support contact for directory review follow-up.
