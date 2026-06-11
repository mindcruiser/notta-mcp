#!/usr/bin/env node

const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { z } = require('zod');
const { authSetup } = require('../src/commands/auth');
const { transcribe } = require('../src/commands/transcribe');
const { view } = require('../src/commands/view');
const { search } = require('../src/commands/search');
const { list } = require('../src/commands/list');
const { getStatus, waitForCompletion } = require('../src/commands/status');
const { getCredentialsPath } = require('../src/lib/credentials');
const { ID_PATTERN, ORDER_BY_VALUES } = require('../src/lib/validation');
const { version } = require('../package.json');
const fs = require('fs');

const identifierDescription = '1-128 characters: letters, numbers, underscores, or hyphens';
const recordIdSchema = z.string().regex(ID_PATTERN, `Record ID must be ${identifierDescription}`);
const groupIdSchema = z.string().regex(ID_PATTERN, `Folder ID must be ${identifierDescription}`);
const server = new McpServer({ name: 'notta-mcp', version });

const NO_CREDENTIALS_MESSAGE = `No credentials found. Please follow these steps to authenticate:

1. Ask Claude to run the "auth_setup" tool.
2. Complete the Notta authorization flow in the browser window that opens.

After completing authorization, retry your request.`;

function checkCredentials() {
  const credPath = getCredentialsPath();
  if (!fs.existsSync(credPath)) {
    return { content: [{ type: 'text', text: NO_CREDENTIALS_MESSAGE }], isError: true };
  }
  return null;
}

// ── auth_setup ────────────────────────────────────────
server.registerTool(
  'auth_setup',
  {
    title: 'Authorize Notta',
    description: 'Start the Notta OAuth flow. Opens the authorization page in the browser and saves credentials locally for this desktop extension.',
    inputSchema: z.object({
      port: z.number().int().optional().describe('Local callback server port (default: 9999)'),
    }),
    annotations: {
      title: 'Authorize Notta',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async ({ port } = {}) => {
    try {
      const message = await authSetup({ port });
      return { content: [{ type: 'text', text: message }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

// ── transcribe ────────────────────────────────────────
server.registerTool(
  'transcribe',
  {
    title: 'Transcribe Media File',
    description: 'Upload an allowed local audio/video file to Notta and start transcription. Returns record_id. Use the status tool to check progress.',
    inputSchema: z.object({
      file:     z.string().describe('Absolute path to a local audio/video file inside one of the allowed directories configured during extension installation'),
      language: z.string().optional().describe('Language code, e.g. ja-JP, en-US (default: ja-JP)'),
    }),
    annotations: {
      title: 'Transcribe Media File',
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async ({ file, language }) => {
    const authError = checkCredentials();
    if (authError) return authError;
    try {
      const result = await transcribe(file, { language });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

// ── status ────────────────────────────────────────────
server.registerTool(
  'status',
  {
    title: 'Check Transcription Status',
    description: 'Check the transcription status for a given Notta record ID. Set wait=true to poll until completion.',
    inputSchema: z.object({
      record_id: recordIdSchema.describe('Record ID to check'),
      wait:      z.boolean().optional().describe('If true, poll until transcription completes'),
    }),
    annotations: {
      title: 'Check Transcription Status',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ record_id, wait }) => {
    const authError = checkCredentials();
    if (authError) return authError;
    try {
      const result = wait ? await waitForCompletion(record_id) : await getStatus(record_id);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

// ── view ──────────────────────────────────────────────
server.registerTool(
  'view',
  {
    title: 'View Transcription Result',
    description: 'View the transcription result for a given Notta record ID.',
    inputSchema: z.object({
      record_id: recordIdSchema.describe('Record ID to retrieve'),
    }),
    annotations: {
      title: 'View Transcription Result',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ record_id }) => {
    const authError = checkCredentials();
    if (authError) return authError;
    try {
      const result = await view(record_id);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

// ── search ────────────────────────────────────────────
server.registerTool(
  'search',
  {
    title: 'Search Notta Records',
    description: 'Search Notta records by keyword.',
    inputSchema: z.object({
      keyword:   z.string().describe('Search keyword'),
      page:      z.number().int().min(1).optional().describe('Page number (default: 1)'),
      page_size: z.number().int().min(1).max(199).optional().describe('Page size, max 199 (default: 100)'),
    }),
    annotations: {
      title: 'Search Notta Records',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ keyword, page, page_size }) => {
    const authError = checkCredentials();
    if (authError) return authError;
    try {
      const result = await search({ keyword, page, pageSize: page_size });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

// ── list ──────────────────────────────────────────────
server.registerTool(
  'list',
  {
    title: 'List Notta Records',
    description: 'List Notta records and folders. Each item has a type ("record" or "group") and an id. When type is "group", use id as group_id to list its contents. When type is "record", use id as record_id for view/status.',
    inputSchema: z.object({
      group_id:   groupIdSchema.optional().describe('Folder ID to list (default: 0 = root). Use id from a "group" item returned by a previous list call.'),
      page:       z.number().int().min(1).optional().describe('Page number (default: 1)'),
      page_size:  z.number().int().min(1).max(199).optional().describe('Page size, max 199 (default: 100)'),
      order_by:   z.enum(ORDER_BY_VALUES).optional().describe('Order by field (default: created)'),
      order_type: z.enum(['asc', 'desc']).optional().describe('Order direction (default: desc)'),
    }),
    annotations: {
      title: 'List Notta Records',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  },
  async ({ group_id, page, page_size, order_by, order_type } = {}) => {
    const authError = checkCredentials();
    if (authError) return authError;
    try {
      const result = await list({ groupId: group_id, page, pageSize: page_size, orderBy: order_by, orderType: order_type });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    } catch (err) {
      return { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true };
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
