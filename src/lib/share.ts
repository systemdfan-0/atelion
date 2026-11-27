import type { Block, NotePage, ThemeId } from '../types';
import { PUBLIC_READER_BASE } from './seedNotes';
import { createId } from './storage';

interface ReadOnlyPayloadV2 {
  v: 2;
  author?: string;
  themeId?: ThemeId;
  note: {
    title: string;
    icon: string;
    tags: string[];
    blocks: Block[];
  };
}

interface LegacyPayloadV1 {
  v: 1;
  themeId?: ThemeId;
  note: {
    title: string;
    icon: string;
    tags: string[];
    blocks: Block[];
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function encodeNoteToReadUrl(
  note: NotePage,
  authorName: string,
  themeId: ThemeId
): Promise<string> {
  const payload: ReadOnlyPayloadV2 = {
    v: 2,
    author: authorName.trim() || undefined,
    themeId,
    note: {
      title: note.title,
      icon: note.icon,
      tags: note.tags,
      blocks: note.blocks,
    },
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressDeflateRaw(jsonBytes);
  const prefix = compressed ? 'z.' : 'r.';
  const encoded = prefix + bytesToBase64Url(compressed ?? jsonBytes);

  const isWebDeploy =
    typeof window !== 'undefined' &&
    window.location.hostname.includes('github.io');

  const base = isWebDeploy
    ? `${window.location.origin}${window.location.pathname}`
    : PUBLIC_READER_BASE;

  return `${base}#read=${encoded}`;
}

export async function decodeReadNoteFromHash(
  hash: string
): Promise<{ note: NotePage; authorName?: string; themeId?: ThemeId } | null> {
  const clean = hash.trim();
  if (!clean) return null;

  let rawToken = '';
  const readIdx = clean.indexOf('#read=');
  const shareIdx = clean.indexOf('#share=');
  if (readIdx !== -1) {
    rawToken = clean.slice(readIdx + '#read='.length).trim();
  } else if (shareIdx !== -1) {
    rawToken = clean.slice(shareIdx + '#share='.length).trim();
  } else {
    return null;
  }
  if (!rawToken) return null;

  try {
    let jsonText = '';
    if (rawToken.startsWith('z.')) {
      const bytes = base64UrlToBytes(rawToken.slice(2));
      const decompressed = await decompressDeflateRaw(bytes);
      if (!decompressed) return null;
      jsonText = new TextDecoder().decode(decompressed);
    } else if (rawToken.startsWith('r.')) {
      const bytes = base64UrlToBytes(rawToken.slice(2));
      jsonText = new TextDecoder().decode(bytes);
    } else {
      const bytes = base64UrlToBytes(rawToken);
      jsonText = new TextDecoder().decode(bytes);
    }

    const parsed = JSON.parse(jsonText) as ReadOnlyPayloadV2 | LegacyPayloadV1;
    if (!parsed || !parsed.note) return null;

    const now = Date.now();
    const note: NotePage = {
      id: createId('note'),
      title: parsed.note.title || 'Опубликованная заметка',
      icon: parsed.note.icon || '📜',
      parentId: null,
      tags: Array.isArray(parsed.note.tags) ? parsed.note.tags : [],
      pinned: false,
      coverArt: parsed.themeId ?? 'picasso',
      blocks: Array.isArray(parsed.note.blocks)
        ? parsed.note.blocks.map((b) => ({ ...b, id: createId('blk') }))
        : [{ id: createId('blk'), type: 'paragraph', content: '' }],
      createdAt: now,
      updatedAt: now,
    };
    const authorName = parsed.v === 2 ? parsed.author : undefined;
    return { note, authorName, themeId: parsed.themeId };
  } catch {
    return null;
  }
}

/* ------------------------------ Tables ------------------------------------ */

export const DEFAULT_TABLE_SIZE = 3;

export function createEmptyTableRows(rows = DEFAULT_TABLE_SIZE, cols = DEFAULT_TABLE_SIZE): string[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''));
}

/** Приводит rows к прямоугольной форме (хотя бы 1×1). */
export function normalizeTableRows(rows: unknown): string[][] {
  const list = Array.isArray(rows) ? rows : [];
  const clean = list
    .filter((r): r is unknown[] => Array.isArray(r))
    .map((r) => r.map((c) => (typeof c === 'string' ? c : c == null ? '' : String(c))));
  if (clean.length === 0) return createEmptyTableRows();
  const width = Math.max(1, ...clean.map((r) => r.length));
  return clean.map((r) => [...r, ...Array.from({ length: width - r.length }, () => '')]);
}

function escapeTableCell(cell: string): string {
  return cell.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim();
}

export function tableToMarkdownLines(rows: string[][]): string[] {
  const norm = normalizeTableRows(rows);
  const line = (r: string[]) => `| ${r.map((c) => escapeTableCell(c) || ' ').join(' | ')} |`;
  return [line(norm[0]), `| ${norm[0].map(() => '---').join(' | ')} |`, ...norm.slice(1).map(line)];
}

function splitTableRow(line: string): string[] {
  let body = line.trim();
  if (body.startsWith('|')) body = body.slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && body[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells.map((c) => c.trim().replace(/<br\s*\/?>/gi, '\n'));
}

const TABLE_SEPARATOR_RE = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

export function isTableSeparatorLine(line: string): boolean {
  const t = line.trim();
  // Требуем «|», чтобы обычный разделитель --- не превращал абзац выше в таблицу.
  return t.includes('|') && TABLE_SEPARATOR_RE.test(t);
}

/** Пытается прочитать GFM-таблицу, начиная с lines[start]. */
export function tryParseMarkdownTable(
  lines: string[],
  start: number
): { rows: string[][]; next: number } | null {
  const head = lines[start]?.trim() ?? '';
  const sep = lines[start + 1]?.trim() ?? '';
  if (!head.includes('|') || !isTableSeparatorLine(sep)) return null;
  const rows: string[][] = [splitTableRow(head)];
  let i = start + 2;
  while (i < lines.length) {
    const l = lines[i].trim();
    if (!l || !l.includes('|')) break;
    rows.push(splitTableRow(l));
    i++;
  }
  return { rows: normalizeTableRows(rows), next: i };
}

export function parseMarkdownToBlocks(
  markdown: string,
  fallbackTitle = 'Заметка'
): { title: string; blocks: Block[] } {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let title = fallbackTitle;
  const blocks: Block[] = [];
  let inCode = false;
  let codeLang = 'text';
  let codeLines: string[] = [];

  let foundFirstH1 = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.trim().startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeLang = raw.trim().slice(3).trim() || 'text';
        codeLines = [];
      } else {
        blocks.push({
          id: createId('blk'),
          type: 'code',
          lang: codeLang,
          content: codeLines.join('\n'),
        });
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(raw);
      continue;
    }

    const line = raw.trim();
    if (!line) continue;

    const table = tryParseMarkdownTable(lines, i);
    if (table) {
      blocks.push({ id: createId('blk'), type: 'table', content: '', rows: table.rows });
      i = table.next - 1;
      continue;
    }

    if (line.startsWith('# ') && !foundFirstH1) {
      foundFirstH1 = true;
      const h1Text = line.slice(2).trim().replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}]\s+/u, '');
      if (h1Text) title = h1Text;
      if (blocks.length > 0) {
        blocks.push({ id: createId('blk'), type: 'h1', content: line.slice(2).trim() });
      }
    } else if (line.startsWith('# ')) {
      blocks.push({ id: createId('blk'), type: 'h1', content: line.slice(2).trim() });
    } else if (line.startsWith('## ')) {
      blocks.push({ id: createId('blk'), type: 'h2', content: line.slice(3).trim() });
    } else if (line.startsWith('### ')) {
      blocks.push({ id: createId('blk'), type: 'h3', content: line.slice(4).trim() });
    } else if (/^- \[x\] /i.test(line)) {
      blocks.push({ id: createId('blk'), type: 'todo', checked: true, content: line.slice(6).trim() });
    } else if (/^- \[ \] /.test(line)) {
      blocks.push({ id: createId('blk'), type: 'todo', checked: false, content: line.slice(6).trim() });
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      blocks.push({ id: createId('blk'), type: 'bullet', content: line.slice(2).trim() });
    } else if (line.startsWith('> ')) {
      blocks.push({ id: createId('blk'), type: 'quote', content: line.slice(2).trim() });
    } else if (line === '---') {
      blocks.push({ id: createId('blk'), type: 'divider', content: '' });
    } else {
      blocks.push({ id: createId('blk'), type: 'paragraph', content: line });
    }
  }

  if (inCode && codeLines.length > 0) {
    blocks.push({
      id: createId('blk'),
      type: 'code',
      lang: codeLang,
      content: codeLines.join('\n'),
    });
  }

  if (blocks.length === 0) {
    blocks.push({ id: createId('blk'), type: 'paragraph', content: '' });
  }
  return { title, blocks };
}
