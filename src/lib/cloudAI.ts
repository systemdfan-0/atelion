/**
 * Облачный генератор (по желанию, выключен по умолчанию).
 *
 * Настройки и ключи хранятся ТОЛЬКО в localStorage под отдельным ключом —
 * не в IndexedDB-базе заметок. Поэтому они не попадают ни в резервную копию
 * (.atelion.json), ни в ссылки «Поделиться».
 */
import { Capacitor } from '@capacitor/core';
import type { Locale, NotePage } from '../types';
import { tableToMarkdownLines } from './share';

export type CloudProviderId = 'gemini' | 'openrouter' | 'groq' | 'ollama';
export type AIMode = 'offline' | 'cloud';

export interface CloudProviderInfo {
  id: CloudProviderId;
  label: string;
  defaultModel: string;
  needsKey: boolean;
  keyUrl?: string;
}

export const CLOUD_PROVIDERS: Record<CloudProviderId, CloudProviderInfo> = {
  gemini: {
    id: 'gemini',
    label: 'Gemini API',
    defaultModel: 'gemini-2.5-flash',
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    needsKey: true,
    keyUrl: 'https://openrouter.ai/keys',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    needsKey: true,
    keyUrl: 'https://console.groq.com/keys',
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama',
    defaultModel: 'llama3.2',
    needsKey: false,
  },
};

export const CLOUD_PROVIDER_ORDER: CloudProviderId[] = ['gemini', 'openrouter', 'groq', 'ollama'];
export const OLLAMA_DEFAULT_URL = 'http://localhost:11434';

export interface CloudSettings {
  mode: AIMode;
  provider: CloudProviderId;
  keys: Partial<Record<CloudProviderId, string>>;
  models: Partial<Record<CloudProviderId, string>>;
  ollamaUrl: string;
  /** Провайдеры, для которых пользователь уже подтвердил отправку текста заметки. */
  consented: CloudProviderId[];
}

const LS_KEY = 'atelion-cloud-ai-v1';

const DEFAULT_SETTINGS: CloudSettings = {
  mode: 'offline',
  provider: 'gemini',
  keys: {},
  models: {},
  ollamaUrl: OLLAMA_DEFAULT_URL,
  consented: [],
};

const listeners = new Set<(s: CloudSettings) => void>();
let cached: CloudSettings | null = null;

export function loadCloudSettings(): CloudSettings {
  if (cached) return cached;
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<CloudSettings>) : {};
    cached = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      provider:
        parsed.provider && CLOUD_PROVIDERS[parsed.provider] ? parsed.provider : DEFAULT_SETTINGS.provider,
      mode: parsed.mode === 'cloud' ? 'cloud' : 'offline',
      keys: { ...(parsed.keys ?? {}) },
      models: { ...(parsed.models ?? {}) },
      consented: Array.isArray(parsed.consented) ? parsed.consented : [],
    };
  } catch {
    cached = { ...DEFAULT_SETTINGS };
  }
  return cached;
}

export function updateCloudSettings(patch: Partial<CloudSettings>): CloudSettings {
  const next = { ...loadCloudSettings(), ...patch };
  cached = next;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  listeners.forEach((fn) => fn(next));
  return next;
}

export function subscribeCloudSettings(fn: (s: CloudSettings) => void): () => void {
  listeners.add(fn);
  fn(loadCloudSettings());
  return () => listeners.delete(fn);
}

export function getActiveModel(s: CloudSettings, provider = s.provider): string {
  return (s.models[provider] || '').trim() || CLOUD_PROVIDERS[provider].defaultModel;
}

export function isCloudConfigured(s: CloudSettings, provider = s.provider): boolean {
  if (!CLOUD_PROVIDERS[provider].needsKey) return true;
  return Boolean((s.keys[provider] || '').trim());
}

/* ------------------------- Ollama address check --------------------------- */

export type OllamaUrlStatus = 'ok' | 'invalid' | 'mixedContent' | 'phoneLocalhost';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Заранее проверяет адрес Ollama, чтобы не получать невнятную ошибку запроса.
 * - mixedContent: приложение открыто по защищённому протоколу (https на Android,
 *   atelion:// в Electron), а адрес http:// и не loopback — WebView заблокирует запрос.
 * - phoneLocalhost: на телефоне localhost — это сам телефон (сработает, только если
 *   Ollama запущена прямо на нём, например в Termux).
 */
export function checkOllamaUrl(raw: string): OllamaUrlStatus {
  let url: URL;
  try {
    url = new URL((raw || OLLAMA_DEFAULT_URL).trim());
  } catch {
    return 'invalid';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'invalid';
  const loopback = LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  const pageProtocol = typeof location !== 'undefined' ? location.protocol : 'http:';
  const pageIsSecure = pageProtocol !== 'http:' && pageProtocol !== 'file:';
  if (url.protocol === 'http:' && !loopback && pageIsSecure) return 'mixedContent';
  if (loopback && Capacitor.isNativePlatform()) return 'phoneLocalhost';
  return 'ok';
}

/* ----------------------------- Prompt building ---------------------------- */

export function buildSystemPrompt(locale: Locale): string {
  if (locale === 'en') {
    return [
      'You are Atelier, a study-notes assistant inside the Atelion notes app.',
      'Always answer in English.',
      'Output Markdown that maps directly to editor blocks and nothing else:',
      '"# ", "## ", "### " headings; "- " bullet lists; "- [ ] " checklists; "> " quotes;',
      'fenced ``` code blocks with a language; "---" dividers; tables as "| a | b |" rows with a "| --- | --- |" separator;',
      'plain paragraphs. Inline **bold**, *italic* and `code` are fine.',
      'Do not nest lists, do not use numbered lists, do not wrap the whole answer in a code block.',
      'Be accurate and concise; prefer structure over long paragraphs.',
    ].join(' ');
  }
  return [
    'Ты — Ательер, помощник для конспектов внутри приложения заметок Ателион.',
    'Всегда отвечай на русском языке.',
    'Выдавай только Markdown, который напрямую превращается в блоки редактора:',
    'заголовки "# ", "## ", "### "; маркированные списки "- "; чек-листы "- [ ] "; цитаты "> ";',
    'блоки кода в ``` с языком; разделители "---"; таблицы строками "| a | b |" с разделителем "| --- | --- |";',
    'обычные абзацы. Внутри строки можно **жирный**, *курсив* и `код`.',
    'Не делай вложенных и нумерованных списков, не оборачивай весь ответ в блок кода.',
    'Пиши точно и по делу, структура важнее длинных абзацев.',
  ].join(' ');
}

function noteToPlainMarkdown(note: NotePage): string {
  const lines: string[] = [];
  for (const b of note.blocks) {
    if (b.type === 'table') {
      lines.push(...tableToMarkdownLines(b.rows ?? []));
      continue;
    }
    if (!b.content && !b.details) continue;
    if (b.type === 'h1') lines.push(`# ${b.content}`);
    else if (b.type === 'h2') lines.push(`## ${b.content}`);
    else if (b.type === 'h3') lines.push(`### ${b.content}`);
    else if (b.type === 'bullet') lines.push(`- ${b.content}`);
    else if (b.type === 'todo') lines.push(`- [${b.checked ? 'x' : ' '}] ${b.content}`);
    else if (b.type === 'quote') lines.push(`> ${b.content}`);
    else if (b.type === 'code') lines.push('```' + (b.lang || ''), b.content, '```');
    else if (b.type === 'toggle') lines.push(`${b.content}: ${b.details ?? ''}`);
    else lines.push(b.content);
  }
  return lines.join('\n').trim();
}

const MAX_NOTE_CHARS = 24000;

export function buildUserMessage(prompt: string, note: NotePage, locale: Locale): string {
  const body = noteToPlainMarkdown(note).slice(0, MAX_NOTE_CHARS);
  if (!body) return prompt;
  const head =
    locale === 'en'
      ? `Current note «${note.title || 'Untitled'}» (use it as context if relevant):`
      : `Текущая заметка «${note.title || 'Без названия'}» (используй как контекст, если она по теме):`;
  return `${head}\n\n${body}\n\n---\n\n${prompt}`;
}

/* -------------------------------- Errors ---------------------------------- */

export type CloudErrorKind = 'network' | 'auth' | 'rate' | 'model' | 'cors' | 'server' | 'nokey' | 'other';

export class CloudAIError extends Error {
  kind: CloudErrorKind;
  constructor(kind: CloudErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export function describeCloudError(err: unknown, provider: CloudProviderId, locale: Locale): string {
  const en = locale === 'en';
  const name = CLOUD_PROVIDERS[provider].label;
  if (!(err instanceof CloudAIError)) {
    const raw = err instanceof Error ? err.message : String(err);
    return en ? `Cloud request failed: ${raw}` : `Облачный запрос не удался: ${raw}`;
  }
  switch (err.kind) {
    case 'nokey':
      return en
        ? `No API key for ${name}. Add it in Profile → AI.`
        : `Нет ключа для ${name}. Добавь его в Профиль → ИИ.`;
    case 'network':
      return en
        ? 'No internet connection. Check the network and try again.'
        : 'Нет подключения к интернету. Проверь сеть и попробуй ещё раз.';
    case 'cors':
      return provider === 'ollama'
        ? en
          ? 'Could not reach Ollama. Make sure it is running and started with OLLAMA_ORIGINS=* — otherwise the browser blocks the request.'
          : 'Не удалось достучаться до Ollama. Проверь, что она запущена с OLLAMA_ORIGINS=* — иначе браузер блокирует запрос.'
        : en
        ? `${name} did not respond or blocked the request from the app (network/CORS). Try again later or switch provider.`
        : `${name} не ответил или заблокировал запрос из приложения (сеть или CORS). Попробуй позже или выбери другого провайдера.`;
    case 'auth':
      return en
        ? `${name} rejected the API key. Check the key in Profile → AI.`
        : `${name} отклонил ключ. Проверь ключ в Профиль → ИИ.`;
    case 'rate':
      return en
        ? `${name} rate limit or quota reached. Wait a bit or switch the model/provider.`
        : `У ${name} исчерпан лимит запросов или квота. Подожди немного или смени модель/провайдера.`;
    case 'model':
      return en
        ? `${name} does not know this model. Check the model name in Profile → AI. ${err.message}`
        : `${name} не знает такую модель. Проверь имя модели в Профиль → ИИ. ${err.message}`;
    case 'server':
      return en
        ? `${name} is having trouble right now (server error). Try again in a minute.`
        : `У ${name} сейчас проблемы на сервере. Попробуй через минуту.`;
    default:
      return en ? `${name}: ${err.message}` : `${name}: ${err.message}`;
  }
}

async function errorFromResponse(res: Response): Promise<CloudAIError> {
  let detail = '';
  try {
    const txt = await res.text();
    try {
      const j = JSON.parse(txt);
      detail = j?.error?.message || j?.error || j?.message || txt;
    } catch {
      detail = txt;
    }
  } catch {
    // ignore
  }
  detail = String(detail).slice(0, 220);
  const low = detail.toLowerCase();
  if (res.status === 401 || res.status === 403 || /api key not valid|invalid api key|unauthori[sz]ed/.test(low)) {
    return new CloudAIError('auth', detail);
  }
  if (res.status === 429 || /quota|rate limit/.test(low)) return new CloudAIError('rate', detail);
  if (res.status === 404 || /model.*(not found|does not exist)|no endpoints found/.test(low)) {
    return new CloudAIError('model', detail);
  }
  if (res.status >= 500) return new CloudAIError('server', detail);
  return new CloudAIError('other', `HTTP ${res.status}${detail ? ` — ${detail}` : ''}`);
}

/* ------------------------------- Streaming -------------------------------- */

async function* readLines(res: Response, signal: AbortSignal): AsyncGenerator<string> {
  if (!res.body) {
    const txt = await res.text();
    for (const l of txt.split('\n')) yield l;
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  try {
    while (true) {
      if (signal.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf('\n')) !== -1) {
        yield buf.slice(0, nl).replace(/\r$/, '');
        buf = buf.slice(nl + 1);
      }
    }
    if (buf.trim()) yield buf;
  } finally {
    reader.releaseLock();
  }
}

export interface CloudStreamOptions {
  prompt: string;
  note: NotePage;
  locale: Locale;
  settings: CloudSettings;
  signal: AbortSignal;
  onDelta: (chunk: string) => void;
}

async function doFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new CloudAIError('network', 'offline');
    }
    throw new CloudAIError('cors', err instanceof Error ? err.message : String(err));
  }
}

/** Стримит ответ облачной модели. Возвращает полный текст. AbortError — при остановке. */
export async function streamCloudCompletion(opts: CloudStreamOptions): Promise<string> {
  const { settings, signal, onDelta } = opts;
  const provider = settings.provider;
  const model = getActiveModel(settings);
  const key = (settings.keys[provider] || '').trim();
  if (CLOUD_PROVIDERS[provider].needsKey && !key) throw new CloudAIError('nokey', 'no key');

  const system = buildSystemPrompt(opts.locale);
  const user = buildUserMessage(opts.prompt, opts.note, opts.locale);
  let full = '';
  const push = (t: string) => {
    if (!t) return;
    full += t;
    onDelta(t);
  };

  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:streamGenerateContent?alt=sse`;
    const res = await doFetch(url, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
      }),
    });
    if (!res.ok) throw await errorFromResponse(res);
    for await (const line of readLines(res, signal)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      try {
        const j = JSON.parse(data);
        if (j.error) throw new CloudAIError('other', j.error.message || 'error');
        const parts = j?.candidates?.[0]?.content?.parts ?? [];
        for (const p of parts) if (typeof p.text === 'string') push(p.text);
      } catch (e) {
        if (e instanceof CloudAIError) throw e;
      }
    }
    return full;
  }

  if (provider === 'ollama') {
    const base = (settings.ollamaUrl || OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
    const res = await doFetch(`${base}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) throw await errorFromResponse(res);
    for await (const line of readLines(res, signal)) {
      if (!line.trim()) continue;
      try {
        const j = JSON.parse(line);
        if (j.error) throw new CloudAIError('other', String(j.error));
        if (typeof j?.message?.content === 'string') push(j.message.content);
      } catch (e) {
        if (e instanceof CloudAIError) throw e;
      }
    }
    return full;
  }

  // OpenAI-совместимые: OpenRouter, Groq
  const url =
    provider === 'openrouter'
      ? 'https://openrouter.ai/api/v1/chat/completions'
      : 'https://api.groq.com/openai/v1/chat/completions';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (provider === 'openrouter') {
    headers['X-Title'] = 'Atelion';
  }
  const res = await doFetch(url, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model,
      stream: true,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) throw await errorFromResponse(res);
  for await (const line of readLines(res, signal)) {
    if (!line.startsWith('data:')) continue;
    const data = line.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    try {
      const j = JSON.parse(data);
      if (j.error) throw new CloudAIError('other', j.error.message || 'error');
      const delta = j?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') push(delta);
    } catch (e) {
      if (e instanceof CloudAIError) throw e;
    }
  }
  return full;
}
