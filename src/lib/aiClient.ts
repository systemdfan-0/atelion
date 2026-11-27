import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Locale, ModelDownloadState, NotePage } from '../types';
import { ATELIER_FALLBACK_URL, ATELIER_MODEL_URL } from './seedNotes';
import { searchKnowledgeBase } from './rag';
import { extractDefinitionsFromBlocks } from './terms';
import {
  createId,
  deleteModelBuffer,
  loadModelBuffer,
  saveModelBuffer,
} from './storage';

interface AndroidDownloadStatus {
  installed: boolean;
  sizeBytes: number;
  downloading: boolean;
  downloaded: number;
  total: number;
  progress: number;
  modelPath?: string;
}

interface AndroidChunkResult {
  data: string;
  bytesRead: number;
  total: number;
  eof: boolean;
}

interface AtelierDownloadNativePlugin {
  getStatus(): Promise<AndroidDownloadStatus>;
  readModelChunk(opts: { offset: number; length: number }): Promise<AndroidChunkResult>;
  startDownload(opts: { url: string }): Promise<void>;
  cancelDownload(): Promise<void>;
  deleteModel(): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listener: (ev: {
      state: string;
      downloaded: number;
      total: number;
      progress: number;
      error?: string;
    }) => void
  ): Promise<{ remove: () => void }>;
}

const AndroidDownload = Capacitor.isNativePlatform()
  ? registerPlugin<AtelierDownloadNativePlugin>('AtelierDownload')
  : null;

function getBackend(): 'android' | 'electron' | 'web' {
  if (Capacitor.isNativePlatform()) return 'android';
  if (typeof window !== 'undefined' && window.atelionDesktop) return 'electron';
  return 'web';
}

let state: ModelDownloadState = {
  status: 'not_installed',
  progress: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  sizeBytes: 0,
  loadedInMemory: false,
  platformBackend: getBackend(),
};

const listeners = new Set<(s: ModelDownloadState) => void>();
let worker: Worker | null = null;
let webAbort: AbortController | null = null;
let workerReadyPromise: Promise<void> | null = null;

function notify(patch: Partial<ModelDownloadState>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}

export function subscribeModelState(fn: (s: ModelDownloadState) => void): () => void {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

function getOrCreateWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/atelier.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return worker;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/** Read model cleanly from Android internal files via chunked JNI bridge (bypasses WebView fetch blocks) */
async function readAndroidModelBuffer(): Promise<ArrayBuffer | null> {
  if (!AndroidDownload) return null;
  const st = await AndroidDownload.getStatus();
  if (!st.installed || st.sizeBytes <= 0) return null;

  const full = new Uint8Array(st.sizeBytes);
  let offset = 0;
  const chunkLen = 524288; // 512 KB per bridge call
  while (offset < st.sizeBytes) {
    const res = await AndroidDownload.readModelChunk({ offset, length: chunkLen });
    if (res.data) {
      const part = decodeBase64ToBytes(res.data);
      full.set(part, offset);
      offset += part.byteLength;
    } else {
      break;
    }
    if (res.eof) break;
  }
  return full.buffer;
}

async function hydrateWorkerFromDisk(): Promise<void> {
  if (state.loadedInMemory) return;
  if (workerReadyPromise) return workerReadyPromise;

  workerReadyPromise = (async () => {
    const backend = getBackend();
    let buffer: ArrayBuffer | null = null;

    if (backend === 'electron') {
      const res = await fetch('atelion://app/_local_model/atelier-v3.bin');
      if (res.ok) buffer = await res.arrayBuffer();
    } else if (backend === 'android') {
      buffer = await readAndroidModelBuffer();
    } else {
      buffer = await loadModelBuffer();
    }

    if (!buffer || buffer.byteLength < 100000) {
      throw new Error('Файл модели повреждён или не найден');
    }

    await new Promise<void>((resolve, reject) => {
      const w = getOrCreateWorker();
      const onMsg = (e: MessageEvent) => {
        if (e.data?.type === 'ready') {
          w.removeEventListener('message', onMsg);
          notify({ loadedInMemory: true });
          resolve();
        } else if (e.data?.type === 'error') {
          w.removeEventListener('message', onMsg);
          reject(new Error(e.data.error));
        }
      };
      w.addEventListener('message', onMsg);
      w.postMessage({ type: 'init', buffer }, [buffer]);
    });
  })().finally(() => {
    workerReadyPromise = null;
  });

  return workerReadyPromise;
}

let bridgeInitialized = false;

export async function initModelBridge(): Promise<ModelDownloadState> {
  const backend = getBackend();
  notify({ platformBackend: backend });

  if (!bridgeInitialized) {
    bridgeInitialized = true;

    if (backend === 'electron' && window.atelionDesktop) {
      window.atelionDesktop.onModelProgress((ev) => {
        if (ev.state === 'downloading') {
          notify({
            status: 'downloading',
            progress: ev.progress,
            downloadedBytes: ev.downloaded,
            totalBytes: ev.total,
            error: undefined,
          });
        } else if (ev.state === 'ready') {
          notify({
            status: 'ready',
            progress: 100,
            sizeBytes: ev.sizeBytes,
            downloadedBytes: ev.sizeBytes,
            totalBytes: ev.sizeBytes,
            error: undefined,
          });
          hydrateWorkerFromDisk().catch((err) =>
            notify({ error: err instanceof Error ? err.message : String(err) })
          );
        } else if (ev.state === 'cancelled') {
          notify({ status: 'not_installed', progress: 0, downloadedBytes: 0, totalBytes: 0, error: undefined });
        } else if (ev.state === 'error') {
          notify({ status: 'error', error: ev.error || 'Download error' });
        }
      });
    } else if (backend === 'android' && AndroidDownload) {
      AndroidDownload.addListener('downloadProgress', (ev) => {
        if (ev.state === 'downloading') {
          notify({
            status: 'downloading',
            progress: ev.progress,
            downloadedBytes: ev.downloaded,
            totalBytes: ev.total,
            error: undefined,
          });
        } else if (ev.state === 'ready') {
          notify({
            status: 'ready',
            progress: 100,
            sizeBytes: ev.total || ev.downloaded,
            downloadedBytes: ev.downloaded,
            totalBytes: ev.total,
            error: undefined,
          });
          hydrateWorkerFromDisk().catch((err) =>
            notify({ error: err instanceof Error ? err.message : String(err) })
          );
        } else if (ev.state === 'cancelled') {
          notify({ status: 'not_installed', progress: 0, downloadedBytes: 0, totalBytes: 0, error: undefined });
        } else if (ev.state === 'error') {
          notify({ status: 'error', error: ev.error || 'Download error' });
        }
      });
    }
  }

  if (backend === 'electron' && window.atelionDesktop) {
    const st = await window.atelionDesktop.getModelStatus();
    notify({
      status: st.downloading ? 'downloading' : st.installed ? 'ready' : 'not_installed',
      progress: st.progress,
      downloadedBytes: st.downloaded,
      totalBytes: st.total,
      sizeBytes: st.sizeBytes,
      error: st.error || undefined,
    });
    if (st.installed) hydrateWorkerFromDisk().catch(() => undefined);
  } else if (backend === 'android' && AndroidDownload) {
    const st = await AndroidDownload.getStatus();
    notify({
      status: st.downloading ? 'downloading' : st.installed ? 'ready' : 'not_installed',
      progress: st.progress,
      downloadedBytes: st.downloaded,
      totalBytes: st.total,
      sizeBytes: st.sizeBytes,
    });
    if (st.installed) hydrateWorkerFromDisk().catch(() => undefined);
  } else {
    const buf = await loadModelBuffer();
    if (buf && buf.byteLength > 100000) {
      notify({
        status: 'ready',
        progress: 100,
        sizeBytes: buf.byteLength,
        downloadedBytes: buf.byteLength,
        totalBytes: buf.byteLength,
      });
      hydrateWorkerFromDisk().catch(() => undefined);
    }
  }

  return state;
}

export async function startModelDownload(): Promise<void> {
  if (state.status === 'downloading') return;
  const backend = getBackend();
  notify({ status: 'downloading', progress: 0, downloadedBytes: 0, totalBytes: 0, error: undefined });

  const localDevUrl =
    typeof window !== 'undefined' && window.location.hostname === 'localhost' && backend === 'web'
      ? './models/atelier-v3.bin'
      : ATELIER_MODEL_URL;

  if (backend === 'electron' && window.atelionDesktop) {
    await window.atelionDesktop.startModelDownload(ATELIER_MODEL_URL);
    return;
  }
  if (backend === 'android' && AndroidDownload) {
    await AndroidDownload.startDownload({ url: ATELIER_MODEL_URL });
    return;
  }

  webAbort = new AbortController();
  try {
    let res = await fetch(localDevUrl, { signal: webAbort.signal }).catch(() => null);
    if (!res || !res.ok) res = await fetch(ATELIER_FALLBACK_URL, { signal: webAbort.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body) {
      const buf = await res.arrayBuffer();
      await saveModelBuffer(buf);
      notify({ status: 'ready', progress: 100, sizeBytes: buf.byteLength, downloadedBytes: buf.byteLength, totalBytes: buf.byteLength });
      await hydrateWorkerFromDisk();
      return;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        const pct = total > 0 ? Math.min(99, Math.round((received * 100) / total)) : 0;
        notify({ status: 'downloading', progress: pct, downloadedBytes: received, totalBytes: total });
      }
    }

    const combined = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      combined.set(c, offset);
      offset += c.byteLength;
    }
    await saveModelBuffer(combined.buffer);
    notify({ status: 'ready', progress: 100, sizeBytes: received, downloadedBytes: received, totalBytes: received });
    await hydrateWorkerFromDisk();
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      notify({ status: 'not_installed', progress: 0, downloadedBytes: 0, totalBytes: 0, error: undefined });
    } else {
      notify({ status: 'error', error: err instanceof Error ? err.message : 'Download error' });
    }
  } finally {
    webAbort = null;
  }
}

export async function cancelModelDownload(): Promise<void> {
  const backend = getBackend();
  if (backend === 'electron' && window.atelionDesktop) {
    await window.atelionDesktop.cancelModelDownload();
  } else if (backend === 'android' && AndroidDownload) {
    await AndroidDownload.cancelDownload();
  } else if (webAbort) {
    webAbort.abort();
  }
  notify({ status: 'not_installed', progress: 0, downloadedBytes: 0, totalBytes: 0, error: undefined });
}

export async function removeInstalledModel(): Promise<void> {
  const backend = getBackend();
  if (worker) worker.postMessage({ type: 'unload' });
  if (backend === 'electron' && window.atelionDesktop) {
    await window.atelionDesktop.deleteModel();
  } else if (backend === 'android' && AndroidDownload) {
    await AndroidDownload.deleteModel();
  } else {
    await deleteModelBuffer();
  }
  notify({
    status: 'not_installed',
    progress: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    sizeBytes: 0,
    loadedInMemory: false,
    error: undefined,
  });
}

const TERMS_PROMPT_RE = /термин|определени|глоссари|terms\b|definitions?|glossary/i;

export function isTermsPrompt(prompt: string): boolean {
  return TERMS_PROMPT_RE.test(prompt);
}

/** Блоки заметки в виде «тип + текст» для воркера (заголовки нужны для структуры конспекта). */
export function noteBlocksForModel(note: NotePage): { type: string; text: string }[] {
  return note.blocks.map((b) => {
    if (b.type === 'table' && b.rows) {
      return { type: 'table', text: b.rows.map((r) => r.join(' | ')).join('\n') };
    }
    return { type: b.type, text: [b.content, b.details].filter(Boolean).join('\n') };
  });
}

/** Режим «Термины»: строки вида «X — это …», «X: …», «X является …». Работает без модели. */
export function buildTermsReply(note: NotePage, locale: Locale): { text: string; found: boolean } {
  const defs = extractDefinitionsFromBlocks(note.blocks);
  if (defs.length === 0) {
    return {
      found: false,
      text:
        locale === 'en'
          ? 'No definitions found in this note. I look for lines like «X — is …», «X: …» or «X is a …».'
          : 'В заметке не нашлось определений. Я ищу строки вида «X — это …», «X: …» или «X является …».',
    };
  }
  const head = locale === 'en' ? '## Terms & Definitions' : '## Термины и определения';
  return {
    found: true,
    text: [
      head,
      '',
      ...defs.map((d) =>
        d.connector ? `- **${d.term}** ${d.connector} ${d.definition}` : `- **${d.term}** — ${d.definition}`
      ),
    ].join('\n'),
  };
}

export async function askAtelier(opts: {
  prompt: string;
  locale: Locale;
  currentNote: NotePage;
  allNotes: NotePage[];
  mode?: 'auto' | 'terms';
}): Promise<{
  text: string;
  sources: { id: string; title: string; icon: string }[];
  capabilityLimited: boolean;
  suggestCloud?: boolean;
}> {
  if (opts.mode === 'terms' || isTermsPrompt(opts.prompt)) {
    const res = buildTermsReply(opts.currentNote, opts.locale);
    return { text: res.text, sources: [], capabilityLimited: !res.found };
  }

  if (state.status !== 'ready') {
    return {
      text:
        opts.locale === 'en'
          ? 'Atelier model is not installed yet. Tap «Install Atelier Model» above.'
          : 'Модель **Ательер** ещё не установлена. Нажми **«Установить модель Ательер»** выше.',
      sources: [],
      capabilityLimited: true,
    };
  }

  await hydrateWorkerFromDisk();

  const hits = searchKnowledgeBase(`${opts.prompt} ${opts.currentNote.title}`, opts.allNotes, 3);
  const noteLines = opts.currentNote.blocks
    .map((b) => [b.content, b.details].filter(Boolean).join(' — '))
    .filter(Boolean);

  const requestId = createId('req');
  const w = getOrCreateWorker();

  const workerResult = await new Promise<{
    text: string;
    capabilityLimited: boolean;
    suggestCloud: boolean;
  }>(
    (resolve, reject) => {
      const timer = setTimeout(() => {
        w.removeEventListener('message', onMsg);
        reject(new Error(opts.locale === 'en' ? 'Worker timeout' : 'Таймаут модели'));
      }, 15000);

      const onMsg = (e: MessageEvent) => {
        if (e.data?.type === 'result' && e.data?.requestId === requestId) {
          clearTimeout(timer);
          w.removeEventListener('message', onMsg);
          resolve({
            text: String(e.data.text || ''),
            capabilityLimited: Boolean(e.data.capabilityLimited),
            suggestCloud: Boolean(e.data.suggestCloud),
          });
        }
      };
      w.addEventListener('message', onMsg);
      w.postMessage({
        type: 'generate',
        requestId,
        locale: opts.locale,
        prompt: opts.prompt,
        noteTitle: opts.currentNote.title,
        noteLines,
        noteBlocks: noteBlocksForModel(opts.currentNote),
        ragHits: hits.map((h) => ({ title: h.note.title, snippets: h.snippets })),
      });
    }
  );

  return {
    text: workerResult.text,
    capabilityLimited: workerResult.capabilityLimited,
    suggestCloud: workerResult.suggestCloud,
    sources: hits.map((h) => ({ id: h.note.id, title: h.note.title, icon: h.note.icon })),
  };
}
