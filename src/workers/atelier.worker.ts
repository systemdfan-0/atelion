/* Pure TypeScript typed-array bilingual neural inference worker (Atelier-Bilingual-v3) */

interface TensorMeta {
  dtype: 'int8' | 'float32';
  shape: number[];
  scale: number;
  offset: number;
  length: number;
}

interface KnowledgeTopic {
  id: string;
  domain: string;
  title: string;
  titleEn?: string;
  aliases: string[];
  points: string[];
  pointsEn?: string[];
  conclusion: string;
  conclusionEn?: string;
}

interface AtelierManifest {
  modelName: string;
  version: string;
  featureDim: number;
  embedDim: number;
  intents: string[];
  domains: string[];
  tensors: Record<string, TensorMeta>;
  topics: KnowledgeTopic[];
}

interface QuantMatrix {
  data: Int8Array;
  scale: number;
  rows: number;
  cols: number;
}

interface LoadedModel {
  manifest: AtelierManifest;
  W1: QuantMatrix;
  b1: Float32Array;
  W2: Float32Array;
  b2: Float32Array;
  Wi: Float32Array;
  bi: Float32Array;
  Wd: Float32Array;
  bd: Float32Array;
  Ws1: Float32Array;
  bs1: Float32Array;
  Ws2: Float32Array;
  bs2: Float32Array;
  W_proj: QuantMatrix;
  topicEmbs: QuantMatrix;
}

let model: LoadedModel | null = null;

function fnv1a32(str: string): number {
  const bytes = new TextEncoder().encode(str);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function tokenizeSparse(text: string, featureDim: number): Array<[number, number]> {
  const clean = text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[^\p{L}\p{N}\s#+-]/gu, ' ');
  const words = clean.split(/\s+/).filter(Boolean);
  const map = new Map<number, number>();
  const add = (idx: number, val: number) => map.set(idx, (map.get(idx) ?? 0) + val);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    add(fnv1a32('w:' + w) % featureDim, 1.4);
    if (w.length >= 4) add(fnv1a32('s:' + w.slice(0, 5)) % featureDim, 0.85);
    if (i + 1 < words.length) add(fnv1a32('b:' + w + '_' + words[i + 1]) % featureDim, 1.15);
  }

  const padded = `^${clean}$`;
  for (const n of [3, 4]) {
    for (let i = 0; i <= padded.length - n; i++) {
      add(fnv1a32(`c${n}:${padded.slice(i, i + n)}`) % featureDim, 0.42);
    }
  }

  let sq = 0;
  for (const v of map.values()) sq += v * v;
  const norm = Math.sqrt(sq) || 1;
  return Array.from(map.entries()).map(([k, v]) => [k, v / norm]);
}

function gelu(x: number): number {
  return 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
}

function softmax(arr: Float32Array): Float32Array {
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > max) max = arr[i];
  const out = new Float32Array(arr.length);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const e = Math.exp(arr[i] - max);
    out[i] = e;
    sum += e;
  }
  for (let i = 0; i < arr.length; i++) out[i] /= sum || 1;
  return out;
}

function sigmoid(x: number): number {
  const c = Math.max(-25, Math.min(25, x));
  return 1 / (1 + Math.exp(-c));
}

function parseATLM(buffer: ArrayBuffer): LoadedModel {
  const view = new DataView(buffer);
  const magic =
    String.fromCharCode(view.getUint8(0)) +
    String.fromCharCode(view.getUint8(1)) +
    String.fromCharCode(view.getUint8(2)) +
    String.fromCharCode(view.getUint8(3));
  if (magic !== 'ATLM') throw new Error('Invalid ATLM model file');
  const version = view.getUint32(4, true);
  if (version !== 1) throw new Error(`Unsupported model version: ${version}`);

  const manifestLen = view.getUint32(8, true);
  const manifestBytes = new Uint8Array(buffer, 12, manifestLen);
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes).trim()) as AtelierManifest;
  const dataStart = 12 + manifestLen;

  const getF32 = (name: string): Float32Array => {
    const meta = manifest.tensors[name];
    return new Float32Array(buffer, dataStart + meta.offset, meta.shape.reduce((a, b) => a * b, 1));
  };

  const getQ8 = (name: string): QuantMatrix => {
    const meta = manifest.tensors[name];
    const count = meta.shape.reduce((a, b) => a * b, 1);
    return {
      data: new Int8Array(buffer, dataStart + meta.offset, count),
      scale: meta.scale,
      rows: meta.shape[0],
      cols: meta.shape[1],
    };
  };

  return {
    manifest,
    W1: getQ8('W1'),
    b1: getF32('b1'),
    W2: getF32('W2'),
    b2: getF32('b2'),
    Wi: getF32('Wi'),
    bi: getF32('bi'),
    Wd: getF32('Wd'),
    bd: getF32('bd'),
    Ws1: getF32('Ws1'),
    bs1: getF32('bs1'),
    Ws2: getF32('Ws2'),
    bs2: getF32('bs2'),
    W_proj: getQ8('W_proj'),
    topicEmbs: getQ8('topic_embs'),
  };
}

function runIntentAndDomain(
  m: LoadedModel,
  sparse: Array<[number, number]>
): { intent: string; intentConf: number; domain: string; topicIndex: number; topicSim: number } {
  const H1 = m.W1.cols;
  const H2 = m.b2.length;
  const h1 = new Float32Array(H1);
  for (let i = 0; i < H1; i++) h1[i] = m.b1[i];

  for (const [idx, val] of sparse) {
    const base = idx * H1;
    const vs = val * m.W1.scale;
    for (let j = 0; j < H1; j++) h1[j] += m.W1.data[base + j] * vs;
  }
  for (let i = 0; i < H1; i++) h1[i] = gelu(h1[i]);

  const h2 = new Float32Array(H2);
  for (let j = 0; j < H2; j++) {
    let acc = m.b2[j];
    for (let i = 0; i < H1; i++) acc += h1[i] * m.W2[i * H2 + j];
    h2[j] = gelu(acc);
  }

  const li = new Float32Array(m.bi.length);
  for (let j = 0; j < li.length; j++) {
    let acc = m.bi[j];
    for (let i = 0; i < H2; i++) acc += h2[i] * m.Wi[i * li.length + j];
    li[j] = acc;
  }
  const pi = softmax(li);

  const ld = new Float32Array(m.bd.length);
  for (let j = 0; j < ld.length; j++) {
    let acc = m.bd[j];
    for (let i = 0; i < H2; i++) acc += h2[i] * m.Wd[i * ld.length + j];
    ld[j] = acc;
  }
  const pd = softmax(ld);

  let bestI = 0;
  for (let i = 1; i < pi.length; i++) if (pi[i] > pi[bestI]) bestI = i;
  let bestD = 0;
  for (let i = 1; i < pd.length; i++) if (pd[i] > pd[bestD]) bestD = i;

  const ED = m.W_proj.cols;
  const emb = new Float32Array(ED);
  for (const [idx, val] of sparse) {
    const base = idx * ED;
    const vs = val * m.W_proj.scale;
    for (let j = 0; j < ED; j++) emb[j] += m.W_proj.data[base + j] * vs;
  }
  let sq = 0;
  for (let j = 0; j < ED; j++) sq += emb[j] * emb[j];
  const invNorm = 1 / (Math.sqrt(sq) || 1);
  for (let j = 0; j < ED; j++) emb[j] *= invNorm;

  let bestT = 0;
  let bestSim = -1;
  for (let t = 0; t < m.topicEmbs.rows; t++) {
    const base = t * ED;
    let dot = 0;
    for (let j = 0; j < ED; j++) dot += emb[j] * (m.topicEmbs.data[base + j] * m.topicEmbs.scale);
    if (dot > bestSim) {
      bestSim = dot;
      bestT = t;
    }
  }

  return {
    intent: m.manifest.intents[bestI],
    intentConf: pi[bestI],
    domain: m.manifest.domains[bestD],
    topicIndex: bestT,
    topicSim: bestSim,
  };
}

function scoreSentenceSalience(
  m: LoadedModel,
  sent: string,
  posRatio: number,
  titleWords: Set<string>
): number {
  const f = new Float32Array(144);
  const low = sent.toLowerCase().trim();
  const words = low.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const nw = words.length;

  f[0] = 1 - posRatio;
  f[1] = posRatio > 0.78 ? 1 : 0;
  f[2] = Math.min(1, nw / 24);
  f[3] = nw >= 5 && nw <= 26 ? 1 : 0;
  f[4] = sent.includes(':') || sent.includes('—') || sent.includes(' - ') ? 1 : 0;
  f[5] = ['это ', 'является', 'означает', 'is a ', 'refers to', 'means'].some((k) => low.includes(k)) ? 1 : 0;
  f[6] = ['важно', 'ключев', 'главн', 'итог', 'вывод', 'key ', 'main ', 'crucial', 'therefore'].some((k) => low.includes(k)) ? 1 : 0;
  f[7] = ['например', 'к примеру', 'for example', 'such as'].some((k) => low.includes(k)) ? 1 : 0;
  f[8] = /\d/.test(sent) ? 1 : 0;
  let ov = 0;
  for (const w of words) if (titleWords.has(w)) ov++;
  f[9] = Math.min(1, (ov / Math.max(1, titleWords.size)) * 2);
  f[10] = ['#', '-', '•', '*'].some((p) => sent.trim().startsWith(p)) ? 1 : 0;
  f[11] = sent.includes('?') || sent.includes('!') ? 1 : 0;
  f[12] = Math.min(1, sent.length / 140);
  f[13] = ['позволяет', 'обеспечивает', 'снижает', 'enables', 'prevents', 'reduces'].some((k) => low.includes(k)) ? 1 : 0;
  f[14] = ['привет', 'кстати', 'короче', 'хз', 'anyway', 'lol', 'btw'].some((k) => low.includes(k)) ? 1 : 0;
  f[15] = nw <= 2 ? 1 : 0;

  const invSqrt = 1 / Math.sqrt(Math.max(1, nw));
  for (const w of words) {
    const h = fnv1a32('sal:' + w.slice(0, 5)) % 128;
    f[16 + h] += invSqrt;
  }

  const H = m.bs1.length;
  const h = new Float32Array(H);
  for (let j = 0; j < H; j++) {
    let acc = m.bs1[j];
    for (let i = 0; i < 144; i++) acc += f[i] * m.Ws1[i * H + j];
    h[j] = gelu(acc);
  }
  let logit = m.bs2[0];
  for (let i = 0; i < H; i++) logit += h[i] * m.Ws2[i];
  return sigmoid(logit);
}

const DOMAIN_LABELS_RU: Record<string, string> = {
  cs_it: 'Информатика и технологии',
  math_phys: 'Математика и физика',
  bio_chem: 'Биология и химия',
  history_soc: 'История и общество',
  econ_law: 'Экономика и право',
  phil_lit: 'Философия и логика',
  psych_ped: 'Психология и обучение',
  design_art: 'Дизайн и искусство',
  project_startup: 'Проекты и доклады',
  med_health: 'Здоровье и сон',
  ecology_geo: 'Экология',
  general: 'База знаний',
};

const DOMAIN_LABELS_EN: Record<string, string> = {
  cs_it: 'Computer Science & Tech',
  math_phys: 'Mathematics & Physics',
  bio_chem: 'Biology & Chemistry',
  history_soc: 'History & Society',
  econ_law: 'Economics & Law',
  phil_lit: 'Philosophy & Logic',
  psych_ped: 'Learning & Psychology',
  design_art: 'Design & Art',
  project_startup: 'Projects & Reports',
  med_health: 'Health & Sleep',
  ecology_geo: 'Ecology',
  general: 'General Knowledge',
};

function detectPromptLang(prompt: string, uiLocale: 'ru' | 'en'): 'ru' | 'en' {
  const cyr = (prompt.match(/[а-яё]/gi) || []).length;
  const lat = (prompt.match(/[a-z]/gi) || []).length;
  if (cyr > lat) return 'ru';
  if (lat > cyr && lat >= 3) return 'en';
  return uiLocale;
}

function isPlaceholderTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  return (
    !t ||
    t === 'новая заметка' ||
    t === 'первая заметка' ||
    t === 'без названия' ||
    t === 'new note' ||
    t === 'first note' ||
    t === 'untitled'
  );
}

function cleanTopicFromPrompt(prompt: string): string {
  return prompt
    .replace(
      /^(сделай|напиши|составь|подготовь|разбери|объясни|распиши|оформи|сгенерируй|make|write|create|explain|outline|summarize)\s+(пожалуйста\s+|please\s+)?(краткий\s+|структурированный\s+|short\s+|structured\s+)?(конспект|выжимку|план|структуру\s+доклада|тезисы|шпаргалку|study\s+notes|summary|outline|notes)\s*(по\s+теме|про|о|об|для|on|about|of|for)?\s*/i,
      ''
    )
    .replace(/[«»"?.!]+$/g, '')
    .trim();
}

interface NoteBlockLite {
  type: string;
  text: string;
}

interface WorkerReply {
  text: string;
  capabilityLimited: boolean;
  suggestCloud?: boolean;
}

const HEADING_TYPES = new Set(['h1', 'h2', 'h3']);
const NON_PROSE_TYPES = new Set(['code', 'divider', 'table']);

function splitSentences(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => line.split(/(?<=[.!?…])\s+/))
    .map((x) => x.trim())
    .filter((x) => x.length >= 12);
}

/** Сколько «своего» текста в заметке: всё, кроме заголовков, кода и разделителей. */
function ownProseLength(blocks: NoteBlockLite[]): number {
  return blocks
    .filter((b) => !HEADING_TYPES.has(b.type) && !NON_PROSE_TYPES.has(b.type))
    .reduce((acc, b) => acc + b.text.trim().length, 0);
}

/**
 * Конспект строго из текста заметки: структура из заголовков h1–h3,
 * главные предложения отбираются оценкой значимости P(sentence) модели.
 * Ничего не добавляет от себя.
 */
function buildConspectFromNote(
  m: LoadedModel,
  lang: 'ru' | 'en',
  noteTitle: string,
  blocks: NoteBlockLite[]
): string {
  interface Sent {
    s: string;
    idx: number;
    section: number;
    score: number;
  }
  const headings: string[] = [];
  const sents: Sent[] = [];
  let section = -1;
  for (const b of blocks) {
    if (HEADING_TYPES.has(b.type)) {
      if (b.text.trim()) {
        headings.push(b.text.trim());
        section = headings.length - 1;
      }
      continue;
    }
    if (NON_PROSE_TYPES.has(b.type)) continue;
    for (const x of splitSentences(b.text)) {
      sents.push({ s: x, idx: sents.length, section, score: 0 });
    }
  }

  const titleWords = new Set(noteTitle.toLowerCase().split(/\s+/).filter(Boolean));
  const total = sents.length;
  for (const x of sents) {
    x.score = scoreSentenceSalience(m, x.s, x.idx / Math.max(1, total - 1), titleWords);
  }
  const keep = Math.min(total, Math.max(3, Math.min(10, Math.ceil(total * 0.45))));
  const chosen = new Set(
    [...sents].sort((a, b) => b.score - a.score).slice(0, keep).map((x) => x.idx)
  );

  const title = isPlaceholderTitle(noteTitle) ? (lang === 'en' ? 'Draft Note' : 'Черновик') : noteTitle;
  const out: string[] = [lang === 'en' ? `## Study Notes: ${title}` : `## Конспект: ${title}`, ''];

  const intro = sents.filter((x) => x.section === -1 && chosen.has(x.idx));
  if (intro.length > 0) {
    out.push(...intro.map((x) => `- ${x.s}`), '');
  }
  headings.forEach((h, hi) => {
    const inSection = sents.filter((x) => x.section === hi && chosen.has(x.idx));
    const hasBody = sents.some((x) => x.section === hi);
    if (inSection.length === 0 && hasBody) return;
    out.push(`### ${h}`);
    out.push(...inSection.map((x) => `- ${x.s}`), '');
  });
  if (sents.length === 0 && headings.length === 0) {
    return lang === 'en'
      ? 'The note has no sentences to build notes from yet.'
      : 'В заметке пока нет предложений, из которых можно собрать конспект.';
  }
  out.push(
    lang === 'en'
      ? '> Built only from the text of this note — nothing added.'
      : '> Собрано только из текста этой заметки — ничего не добавлено от себя.'
  );
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Тема, которую пользователь явно назвал в запросе («конспект про шину PCIe»).
 * Пусто, если запрос без темы или про саму заметку («конспект этой заметки»).
 */
function explicitTopicFromPrompt(prompt: string): string {
  const raw = prompt.trim();
  const cleaned = cleanTopicFromPrompt(raw);
  if (!cleaned || cleaned.length >= raw.replace(/[«»"?.!]+$/g, '').trim().length) return '';
  if (
    /^(?:по\s+)?(?:эт|текущ|мо|данн|сво)\S*\s+(?:заметк|запис|текст|лекци|черновик|конспект|страниц)/i.test(cleaned) ||
    /^(?:this|the|my|current)\s+(?:note|text|draft|lecture|page)/i.test(cleaned) ||
    /^(?:заметк|текст|note|text)\S*$/i.test(cleaned)
  ) {
    return '';
  }
  return cleaned;
}

const TOPIC_STOPWORDS = new Set([
  'тема', 'теме', 'тему', 'темы', 'про', 'для', 'как', 'что', 'это', 'или', 'the', 'and', 'for', 'about', 'with', 'how', 'what',
]);

/** Есть ли в заметке хоть что-то о названной теме (по основам слов). */
function topicMentionedInNote(topic: string, noteTitle: string, blocks: NoteBlockLite[]): boolean {
  const tokens = topic
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3 && !TOPIC_STOPWORDS.has(t));
  if (tokens.length === 0) return true;
  const words = new Set(
    [noteTitle, ...blocks.map((b) => b.text)]
      .join(' ')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3)
  );
  const stems = tokens.map((t) => (t.length <= 4 ? t.slice(0, 3) : t.slice(0, Math.max(4, t.length - 2))));
  let found = 0;
  for (const stem of stems) {
    for (const w of words) {
      if (w.startsWith(stem)) {
        found++;
        break;
      }
    }
  }
  return found / stems.length >= 0.5;
}

function topicMismatchReply(lang: 'ru' | 'en', topic: string, noteTitle: string): WorkerReply {
  const placeholder = isPlaceholderTitle(noteTitle);
  const whereEn = placeholder ? 'This note has' : `The note «${noteTitle}» has`;
  const whereRu = placeholder ? 'В этой заметке' : `В заметке «${noteTitle}»`;
  return {
    capabilityLimited: true,
    suggestCloud: true,
    text:
      lang === 'en'
        ? [
            '## The topic is not in this note',
            '',
            `${whereEn} nothing about «${topic}». Offline, I build study notes only from the note's own text and I don't know this topic, so I won't make it up.`,
            '',
            '**What you can do:**',
            '- open a note on this topic, or paste a lecture into one — I will build notes from it;',
            '- ask for «study notes of this note» to summarise the current text;',
            '- turn on the **cloud generator** in AI settings to write notes on any topic.',
          ].join('\n')
        : [
            '## Тема не совпадает с заметкой',
            '',
            `${whereRu} нет ничего про «${topic}». Офлайн я собираю конспект только из текста заметки, а эту тему не знаю — выдумывать не буду.`,
            '',
            '**Что можно сделать:**',
            '- открой заметку по этой теме или вставь в неё лекцию — соберу конспект из неё;',
            '- попроси «Сделай конспект этой заметки» — получится выжимка текущего текста;',
            '- включи **облачный генератор** в настройках ИИ, чтобы писать конспекты по любой теме.',
          ].join('\n'),
  };
}

function honestUnknownTopicReply(lang: 'ru' | 'en'): WorkerReply {
  return {
    capabilityLimited: true,
    suggestCloud: true,
    text:
      lang === 'en'
        ? [
            "The offline model doesn't know this topic, so I won't write study notes from scratch — and I won't pad the answer with filler.",
            '',
            '**Offline, I work with your own material:**',
            '- a summary of the current note',
            '- a structure built from your draft',
            '- terms and definitions from the note',
            '- links across your notes',
            '',
            'Paste a lecture or a draft into the note — or turn on the **cloud generator** in AI settings to write notes on any topic.',
          ].join('\n')
        : [
            'Эту тему офлайн-модель не знает, поэтому конспект с нуля не напишу — и лить воду не буду.',
            '',
            '**Офлайн я работаю с твоими материалами:**',
            '- выжимка текущей заметки',
            '- структура из твоего черновика',
            '- термины и определения из заметки',
            '- поиск связей по базе заметок',
            '',
            'Вставь в заметку лекцию или черновик — или включи **облачный генератор** в настройках ИИ, он напишет конспект по любой теме.',
          ].join('\n'),
  };
}

function buildResponse(
  m: LoadedModel,
  prompt: string,
  uiLocale: 'ru' | 'en',
  noteTitle: string,
  noteLines: string[],
  ragHits: { title: string; snippets: string[] }[],
  noteBlocks: NoteBlockLite[]
): WorkerReply {
  const lang = detectPromptLang(prompt, uiLocale);
  const sparse = tokenizeSparse(prompt, m.manifest.featureDim);
  const pred = runIntentAndDomain(m, sparse);

  // Honest capability limit notice
  if (pred.intent === 'unsupported_heavy' && pred.intentConf >= 0.45) {
    if (lang === 'en') {
      return {
        capabilityLimited: true,
        suggestCloud: true,
        text: [
          '### Atelier Model Power Limit',
          '',
          'I cannot reliably complete this request — **Atelier-Bilingual-v3** is a compact (~3.6 MB) neural model built to stay ultra-light on smartphones without overheating or crashing.',
          '',
          'I do not have enough parameters for writing full software from scratch, multi-step calculus proofs, image generation, or open-world roleplay.',
          '',
          '**What I am trained for:**',
          '- Structured **study notes** from a topic or idea',
          '- Concise **extractive summaries** of your draft notes',
          '- Turning rough thoughts into **report or project outlines**',
        ].join('\n'),
      };
    }
    return {
      capabilityLimited: true,
      suggestCloud: true,
      text: [
        '### Ограничение мощности модели Ательер',
        '',
        'Я не смогу качественно выполнить этот запрос — **Ательер (Atelier-Bilingual-v3)** обучена как сверхлёгкая локальная модель (~3.6 МБ), чтобы телефон не тормозил и не вылетал.',
        '',
        'У меня недостаточно параметров для полноценного программирования с нуля, сложных расчётов, генерации картинок или свободного болтливого чата.',
        '',
        '**Зато я хорошо делаю вот это:**',
        '- Структурированный **конспект** по теме или идее',
        '- Краткую **выжимку** из твоего черновика заметки',
        '- Чёткий **план доклада, курсовой или проекта**',
      ].join('\n'),
    };
  }

  if (pred.intent === 'greeting') {
    if (lang === 'en') {
      return {
        capabilityLimited: false,
        text: `Hi! I am **Atelier** (${m.manifest.modelName}). I work offline with your notes: paste a lecture or a draft and I will summarize it, structure it, or pull out terms.`,
      };
    }
    return {
      capabilityLimited: false,
      text: `Привет! Я **Ательер** (${m.manifest.modelName}). Работаю офлайн с твоими заметками: вставь лекцию или черновик — сделаю выжимку, соберу структуру или выпишу термины.`,
    };
  }

  if (pred.intent === 'summary') {
    const rawText = noteLines.join('\n').trim();
    if (rawText.length < 25) {
      return {
        capabilityLimited: false,
        text:
          lang === 'en'
            ? 'This note does not have enough text to summarize yet. Write a couple of paragraphs first, and I will extract the key points.'
            : 'В этой заметке пока мало текста для выжимки. Напиши пару абзацев или набросай мысли — и я выделю главное.',
      };
    }

    const sentences = noteLines
      .flatMap((line) => line.split(/(?<=[.!?])\s+/))
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);
    const titleWords = new Set(noteTitle.toLowerCase().split(/\s+/));
    const top = sentences
      .map((s, idx) => ({
        s,
        idx,
        score: scoreSentenceSalience(m, s, idx / Math.max(1, sentences.length - 1), titleWords),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(5, sentences.length))
      .sort((a, b) => a.idx - b.idx);

    const dom = (lang === 'en' ? DOMAIN_LABELS_EN : DOMAIN_LABELS_RU)[pred.domain] ?? '';
    return {
      capabilityLimited: false,
      text:
        lang === 'en'
          ? [
              `## Summary: ${isPlaceholderTitle(noteTitle) ? 'Draft Note' : noteTitle}`,
              '',
              ...top.map((x) => `- ${x.s}`),
              '',
              `> Domain: *${dom}*`,
            ].join('\n')
          : [
              `## Краткая выжимка: ${isPlaceholderTitle(noteTitle) ? 'Черновик' : noteTitle}`,
              '',
              ...top.map((x) => `- ${x.s}`),
              '',
              `> Область: *${dom}*`,
            ].join('\n'),
    };
  }

  if (pred.intent === 'note_qa' && ragHits.length > 0) {
    return {
      capabilityLimited: false,
      text:
        lang === 'en'
          ? [
              '## Related Notes in Your Corpus',
              '',
              ...ragHits.slice(0, 3).map((h) => `- **[[${h.title}]]** — ${h.snippets[0]?.slice(0, 140) || ''}`),
            ].join('\n')
          : [
              '## Связи по твоей базе заметок',
              '',
              ...ragHits.slice(0, 3).map((h) => `- **[[${h.title}]]** — ${h.snippets[0]?.slice(0, 140) || ''}`),
            ].join('\n'),
    };
  }

  const matchedTopic = m.manifest.topics[pred.topicIndex];
  const promptLower = prompt.toLowerCase();
  const aliasHit = matchedTopic.aliases.some((a) => promptLower.includes(a.toLowerCase()));
  const topicStrong = pred.topicSim >= 0.42 || aliasHit;

  const cleanedPromptTopic = cleanTopicFromPrompt(prompt);
  const effectiveSubject =
    (!isPlaceholderTitle(cleanedPromptTopic) ? cleanedPromptTopic : '') ||
    (!isPlaceholderTitle(noteTitle) ? noteTitle : '') ||
    noteLines.find((l) => l.trim().length > 4)?.slice(0, 48) ||
    '';

  if (pred.intent === 'idea_plan') {
    if (!effectiveSubject && !topicStrong) {
      return {
        capabilityLimited: false,
        text:
          lang === 'en'
            ? 'Tell me the subject or describe your rough idea in one sentence — I will build a clean report or project plan.'
            : 'Напиши тему или суть идеи в одном предложении — я соберу по ней чёткий план доклада или проекта.',
      };
    }
    const subj = effectiveSubject || (lang === 'en' ? matchedTopic.titleEn || matchedTopic.title : matchedTopic.title);
    const pts = lang === 'en' ? matchedTopic.pointsEn || matchedTopic.points : matchedTopic.points;
    if (lang === 'en') {
      return {
        capabilityLimited: false,
        text: [
          `## Outline & Report Plan: ${subj}`,
          '',
          '### 1. Core Thesis & Goal',
          `- Define the problem **«${subj}»** addresses in 1–2 sentences.`,
          `- Context domain: ${DOMAIN_LABELS_EN[pred.domain] ?? 'Project'}.`,
          '',
          '### 2. 4-Step Structure',
          '- **Hook & Problem:** why this topic matters right now.',
          '- **Mechanism:** how it works under the hood.',
          '- **Concrete Example:** practical walkthrough or demo.',
          '- **Takeaways & Limits:** clear conclusions and next steps.',
          ...(topicStrong ? ['', '### Reference Points', ...pts.map((p) => `- ${p}`)] : []),
        ].join('\n'),
      };
    }
    return {
      capabilityLimited: false,
      text: [
        `## План доклада / идеи: ${subj}`,
        '',
        '### 1. Суть и цель',
        `- Сформулируй главную ценность темы **«${subj}»** в 1–2 тезисах.`,
        `- Направление: ${DOMAIN_LABELS_RU[pred.domain] ?? 'Проект'}.`,
        '',
        '### 2. Логика изложения (4 шага)',
        '- **Введение:** какую проблему или вопрос это закрывает.',
        '- **Механика:** из каких частей состоит и за счёт чего работает.',
        '- **Практический пример:** понятный кейс или демонстрация.',
        '- **Итог и границы:** выводы и следующие шаги.',
        ...(topicStrong ? ['', '### Опорные тезисы', ...pts.map((p) => `- ${p}`)] : []),
      ].join('\n'),
    };
  }

  // Conspect
  const hasOwnText = ownProseLength(noteBlocks) >= 60;
  const askedTopic = explicitTopicFromPrompt(prompt);
  const offNoteTopic =
    hasOwnText && !!askedTopic && !topicMentionedInNote(askedTopic, noteTitle, noteBlocks);
  if (topicStrong && (!hasOwnText || offNoteTopic)) {
    const tTitle = lang === 'en' ? matchedTopic.titleEn || matchedTopic.title : matchedTopic.title;
    const tPts = lang === 'en' ? matchedTopic.pointsEn || matchedTopic.points : matchedTopic.points;
    const tConc = lang === 'en' ? matchedTopic.conclusionEn || matchedTopic.conclusion : matchedTopic.conclusion;
    return {
      capabilityLimited: false,
      text:
        lang === 'en'
          ? [
              `## Study Notes: ${tTitle}`,
              '',
              '### Key Concepts',
              ...tPts.map((p) => `- ${p}`),
              '',
              '### Core Takeaway',
              `> ${tConc}`,
            ].join('\n')
          : [
              `## Конспект: ${tTitle}`,
              '',
              '### Основные положения',
              ...tPts.map((p) => `- ${p}`),
              '',
              '### Главное для запоминания',
              `> ${tConc}`,
            ].join('\n'),
    };
  }

  // Тема не из manifest.topics: никаких шаблонов «Суть / Механизм / Практика».
  // Попросили конспект про другое — не выдаём конспект заметки, будто это ответ.
  if (offNoteTopic) {
    return topicMismatchReply(lang, askedTopic, noteTitle);
  }
  if (hasOwnText) {
    return { capabilityLimited: false, text: buildConspectFromNote(m, lang, noteTitle, noteBlocks) };
  }
  return honestUnknownTopicReply(lang);
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      model = parseATLM(msg.buffer as ArrayBuffer);
      self.postMessage({ type: 'ready', modelName: model.manifest.modelName });
    } catch (err) {
      self.postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  if (msg.type === 'unload') {
    model = null;
    self.postMessage({ type: 'unloaded' });
    return;
  }
  if (msg.type === 'generate') {
    if (!model) {
      self.postMessage({
        type: 'result',
        requestId: msg.requestId,
        capabilityLimited: true,
        text: msg.locale === 'en' ? 'Model is not loaded yet.' : 'Модель ещё не загружена.',
      });
      return;
    }
    const res = buildResponse(
      model,
      msg.prompt,
      msg.locale === 'en' ? 'en' : 'ru',
      msg.noteTitle,
      msg.noteLines,
      msg.ragHits,
      Array.isArray(msg.noteBlocks) ? msg.noteBlocks : []
    );
    self.postMessage({
      type: 'result',
      requestId: msg.requestId,
      text: res.text,
      capabilityLimited: res.capabilityLimited,
      suggestCloud: Boolean(res.suggestCloud),
    });
  }
};
