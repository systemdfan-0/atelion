#!/usr/bin/env node
/**
 * Atelion Local MCP Server (stdio JSON-RPC 2.0)
 * Exposes the user's ~/AtelionVault Markdown notes to Antigravity, Claude Code, Codex, and OpenCode.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

let vaultDir = path.join(os.homedir(), 'AtelionVault');
for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--vault' && process.argv[i + 1]) {
    vaultDir = path.resolve(process.argv[i + 1]);
    i++;
  }
}

function ensureVault() {
  if (!fs.existsSync(vaultDir)) {
    fs.mkdirSync(vaultDir, { recursive: true });
  }
}

function slugify(title) {
  return (
    String(title || 'note')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'note'
  );
}

function listMdFiles() {
  ensureVault();
  return fs
    .readdirSync(vaultDir)
    .filter((f) => f.endsWith('.md') && f !== 'AGENTS.md')
    .sort()
    .map((file) => {
      const full = path.join(vaultDir, file);
      const raw = fs.readFileSync(full, 'utf8');
      const titleMatch = raw.match(/^#\s+(.+)$/m);
      const tagsMatch = raw.match(/^tags:\s*\[([^\]]*)\]/m);
      return {
        file,
        title: titleMatch ? titleMatch[1].trim() : file.replace(/\.md$/, ''),
        tags: tagsMatch ? tagsMatch[1].split(',').map((t) => t.trim()).filter(Boolean) : [],
        bytes: Buffer.byteLength(raw, 'utf8'),
      };
    });
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const TOOLS = [
  {
    name: 'atelion_list_notes',
    description: 'List all Markdown notes synchronized in the local Atelion Vault.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'atelion_read_note',
    description: 'Read a note from the Atelion Vault by filename or partial title.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Filename (e.g. my-note.md) or title' },
      },
      required: ['query'],
    },
  },
  {
    name: 'atelion_search_notes',
    description: 'Full-text search across notes in the Atelion Vault.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords to search for' },
      },
      required: ['query'],
    },
  },
  {
    name: 'atelion_create_note',
    description: 'Create or overwrite a Markdown note in the Atelion Vault (automatically picked up by the app).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        content: { type: 'string', description: 'Markdown body content' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['title', 'content'],
    },
  },
];

function handleToolCall(name, args) {
  ensureVault();
  if (name === 'atelion_list_notes') {
    return { content: [{ type: 'text', text: JSON.stringify(listMdFiles(), null, 2) }] };
  }
  if (name === 'atelion_read_note') {
    const q = String(args?.query || '').toLowerCase();
    const files = listMdFiles();
    const hit =
      files.find((f) => f.file.toLowerCase() === q) ||
      files.find((f) => f.title.toLowerCase().includes(q) || f.file.toLowerCase().includes(q));
    if (!hit) {
      return { content: [{ type: 'text', text: `Note matching "${args?.query}" not found.` }], isError: true };
    }
    const body = fs.readFileSync(path.join(vaultDir, hit.file), 'utf8');
    return { content: [{ type: 'text', text: body }] };
  }
  if (name === 'atelion_search_notes') {
    const q = String(args?.query || '').toLowerCase();
    const hits = [];
    for (const f of listMdFiles()) {
      const raw = fs.readFileSync(path.join(vaultDir, f.file), 'utf8');
      if (raw.toLowerCase().includes(q)) {
        hits.push({ file: f.file, title: f.title, excerpt: raw.slice(0, 400) });
      }
    }
    return { content: [{ type: 'text', text: JSON.stringify(hits, null, 2) }] };
  }
  if (name === 'atelion_create_note') {
    const title = String(args?.title || 'Новая заметка').trim();
    const body = String(args?.content || '').trim();
    const tags = Array.isArray(args?.tags) ? args.tags : [];
    const fname = `${slugify(title)}.md`;
    const md = `---\ntitle: ${title}\ntags: [${tags.join(', ')}]\n---\n\n# ${title}\n\n${body}\n`;
    fs.writeFileSync(path.join(vaultDir, fname), md, 'utf8');
    return { content: [{ type: 'text', text: `Saved note to ${path.join(vaultDir, fname)}` }] };
  }
  return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  const lines = buffer.split('\n');
  buffer = lines.pop() || '';
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const { id, method, params } = req;
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'atelion-vault-mcp', version: '2.0.0' },
        },
      });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      send({ jsonrpc: '2.0', id, result: handleToolCall(params?.name, params?.arguments) });
    } else if (id !== undefined) {
      send({ jsonrpc: '2.0', id, result: {} });
    }
  }
});
