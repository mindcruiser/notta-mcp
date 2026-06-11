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
- OAuth credentials are stored locally at `~/.config/notta_cli/credentials.json`.
- Audio/video files are uploaded to Notta-provided S3 credentials and then submitted to Notta for transcription.
- Notta API calls use `https://api.notta.io/public`.
- Privacy policy: https://www.notta.ai/en/privacy

## Tool annotations

- `auth_setup`: writes local credentials, opens browser, not read-only.
- `transcribe`: uploads a media file and creates a Notta transcription record, not read-only and not destructive.
- `status`, `view`, `search`, `list`: read-only Notta record operations.

## Reviewer test flow

1. Install dependencies: `npm ci`.
2. Build: `npm run build`.
3. Package: `npm run mcpb:pack`.
4. Install the generated `.mcpb` in Claude Desktop.
5. During installation, select folders containing test media files.
6. Ask Claude to run `auth_setup`, then authorize a reviewer Notta account.
7. Run `transcribe` on a media file inside an allowed folder.
8. Use `status`, `view`, `search`, and `list` to verify record access.

## Submission assets still needed outside this repo

- Final Notta logo/icon asset for the directory listing, if the submission form requires one.
- Reviewer Notta account with sample records and permission to create a file transcription.
- Product/support contact for directory review follow-up.
