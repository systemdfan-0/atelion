/* Pure TypeScript typed-array neural inference worker for Atelier-Mini-v1 (0 WASM, <16 MB RAM) */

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
  aliases: string[];
  points: string[];
  conclusion: string;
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

  const add = (idx: number, val: number) => {
    map.set(idx, (map.get(idx) ?? 0) + val);
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    add(fnv1a32('w:' + w) % featureDim, 1.4);
    if (w.length >= 5) {
      add(fnv1a32('s:' + w.slice(0, 5)) % featureDim, 0.8);
    }
    if (i + 1 < words.length) {
      add(fnv1a32('b:' + w + '_' + words[i + 1]) % featureDim, 1.2);
    }
  }

  const padded = `^${clean}$`;
  for (const n of [3, 4]) {
    for (let i = 0; i <= padded.length - n; i++) {
      add(fnv1a32(`c${n}:${padded.slice(i, i + n)}`) % featureDim, 0.45);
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
  if (magic !== 'ATLM') {
    throw new Error('Неверный формат файла модели Ательер');
  }
  const version = view.getUint32(4, true);
  if (version !== 1) {
    throw new Error(`Неподдерживаемая версия модели: ${version}`);
  }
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

  // Sparse x W1 (int8)
  for (const [idx, val] of sparse) {
    const base = idx * H1;
    const vs = val * m.W1.scale;
    for (let j = 0; j < H1; j++) {
      h1[j] += m.W1.data[base + j] * vs;
    }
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

  // Semantic topic encoder (Head 3)
  const ED = m.W_proj.cols;
  const emb = new Float32Array(ED);
  for (const [idx, val] of sparse) {
    const base = idx * ED;
    const vs = val * m.W_proj.scale;
    for (let j = 0; j < ED; j++) {
      emb[j] += m.W_proj.data[base + j] * vs;
    }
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
    for (let j = 0; j < ED; j++) {
      dot += emb[j] * (m.topicEmbs.data[base + j] * m.topicEmbs.scale);
    }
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
  const words = low
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const nw = words.length;

  f[0] = 1 - posRatio;
  f[1] = posRatio > 0.78 ? 1 : 0;
  f[2] = Math.min(1, nw / 24);
  f[3] = nw >= 5 && nw <= 26 ? 1 : 0;
  f[4] = sent.includes(':') || sent.includes('—') || sent.includes(' - ') ? 1 : 0;
  f[5] = ['это ', 'является', 'означает', 'называется'].some((k) => low.includes(k)) ? 1 : 0;
  f[6] = ['важно', 'ключев', 'главн', 'основн', 'итог', 'вывод', 'поэтому'].some((k) =>
    low.includes(k)
  )
    ? 1
    : 0;
  f[7] = ['например', 'к примеру', 'допустим', 'скажем'].some((k) => low.includes(k)) ? 1 : 0;
  f[8] = /\d/.test(sent) ? 1 : 0;
  let ov = 0;
  for (const w of words) if (titleWords.has(w)) ov++;
  f[9] = Math.min(1, (ov / Math.max(1, titleWords.size)) * 2);
  f[10] = ['#', '-', '•', '*'].some((p) => sent.trim().startsWith(p)) ? 1 : 0;
  f[11] = sent.includes('?') || sent.includes('!') ? 1 : 0;
  f[12] = Math.min(1, sent.length / 140);
  f[13] = ['позволяет', 'обеспечивает', 'снижает', 'ускоряет', 'основан'].some((k) =>
    low.includes(k)
  )
    ? 1
    : 0;
  f[14] = ['привет', 'кстати', 'вообще', 'короче', 'наверное', 'хз'].some((k) =>
    low.includes(k)
  )
    ? 1
    : 0;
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

const DOMAIN_LABELS: Record<string, string> = {
  cs_it: 'Информатика и разработка',
  math_phys: 'Математика и физика',
  bio_chem: 'Биология и химия',
  history_soc: 'История и общество',
  econ_law: 'Экономика и право',
  phil_lit: 'Философия и литература',
  psych_ped: 'Психология и обучение',
  design_art: 'Дизайн и искусство',
  project_startup: 'Проекты и доклады',
  med_health: 'Медицина и здоровье',
  ecology_geo: 'Экология и география',
  general: 'Общая база знаний',
};

function cleanTopicFromPrompt(prompt: string): string {
  return prompt
    .replace(
      /^(сделай|напиши|составь|подготовь|разбери|объясни|распиши|оформи|сгенерируй)\s+(пожалуйста\s+)?(краткий\s+|структурированный\s+)?(конспект|выжимку|план|структуру\s+доклада|тезисы|шпаргалку|идею)\s*(по\s+теме|про|о|об|для|на\s+тему)?\s*/i,
      ''
    )
    .replace(/[«»"?.!]+$/g, '')
    .trim();
}

function buildResponse(
  m: LoadedModel,
  prompt: string,
  noteTitle: string,
  noteLines: string[],
  ragHits: { title: string; snippets: string[] }[]
): { text: string; capabilityLimited: boolean } {
  const sparse = tokenizeSparse(prompt, m.manifest.featureDim);
  const pred = runIntentAndDomain(m, sparse);

  // Guardrail for tasks beyond lightweight smartphone note model compute
  if (pred.intent === 'unsupported_heavy' && pred.intentConf >= 0.45) {
    return {
      capabilityLimited: true,
      text: [
        '### Ограничение мощности модели Ательер',
        '',
        'Я не смогу качественно выполнить этот запрос — **Ательер (Atelier-Mini-v1)** специально обучена как сверхлёгкая компактная модель (~4 МБ), чтобы не перегружать память смартфонов и не вылетать.',
        '',
        'У меня недостаточно параметров для сложного программирования с нуля, многошаговой высшей математики, генерации картинок или открытого ролевого чата.',
        '',
        '**Зато я отлично справлюсь с этим:**',
        '- Сделать структурированный **конспект** по теме или идее',
        '- Выжать **главные тезисы** из твоего черновика заметки',
        '- Разложить сырую мысль в **план доклада, курсовой или проекта**',
      ].join('\n'),
    };
  }

  if (pred.intent === 'greeting') {
    return {
      capabilityLimited: false,
      text: [
        `Привет! Я **Ательер** — твоя компактная локальная модель (${m.manifest.modelName}, ${m.manifest.topics.length} предметных ядра).`,
        '',
        'Напиши тему, вставь черновик лекции или опиши идею — соберу структурированный конспект или выжимку прямо в твои заметки.',
      ].join('\n'),
    };
  }

  if (pred.intent === 'summary') {
    const rawText = noteLines.join('\n').trim();
    if (rawText.length < 25) {
      return {
        capabilityLimited: false,
        text: `В заметке **«${noteTitle}»** пока почти нет текста для выжимки. Напиши пару абзацев или набросай мысли — и я выделю главное.`,
      };
    }

    const sentences = noteLines
      .flatMap((line) => line.split(/(?<=[.!?])\s+/))
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);

    const titleWords = new Set(noteTitle.toLowerCase().split(/\s+/));
    const scored = sentences.map((s, idx) => ({
      s,
      idx,
      score: scoreSentenceSalience(m, s, idx / Math.max(1, sentences.length - 1), titleWords),
    }));
    const top = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(5, scored.length))
      .sort((a, b) => a.idx - b.idx);

    return {
      capabilityLimited: false,
      text: [
        `## Краткая выжимка: ${noteTitle}`,
        '',
        ...top.map((item) => `- ${item.s}`),
        '',
        `> Определено нейросетью Ательер (область: *${DOMAIN_LABELS[pred.domain] ?? 'Общая'}*).`,
      ].join('\n'),
    };
  }

  // Note Q&A via local RAG
  if (pred.intent === 'note_qa' && ragHits.length > 0) {
    return {
      capabilityLimited: false,
      text: [
        '## Связи по твоим заметкам',
        '',
        ...ragHits.slice(0, 3).map((h) => {
          const snip = h.snippets[0] ? ` — ${h.snippets[0].slice(0, 140)}` : '';
          return `- **[[${h.title}]]**${snip}`;
        }),
      ].join('\n'),
    };
  }

  // Check if query strongly matches a trained Knowledge Topic (or fallback to structured synthesis of user's idea)
  const matchedTopic = m.manifest.topics[pred.topicIndex];
  const promptLower = prompt.toLowerCase();
  const aliasHit = matchedTopic.aliases.some((a) => promptLower.includes(a.toLowerCase()));
  const topicStrong = pred.topicSim >= 0.42 || aliasHit;

  if (pred.intent === 'idea_plan') {
    const subject = cleanTopicFromPrompt(prompt) || noteTitle || 'Новая идея';
    return {
      capabilityLimited: false,
      text: [
        `## Структура идеи / доклада: ${subject}`,
        '',
        '### 1. Суть и задача',
        `- **Главная цель:** сформулировать ценность темы «${subject}» в 1–2 понятных тезисах.`,
        `- **Контекст области:** ${DOMAIN_LABELS[pred.domain] ?? 'Проектная работа'}.`,
        '',
        '### 2. Логика изложения (4 шага)',
        '- **Введение:** почему это важно сейчас и какую проблему закрывает.',
        '- **Ключевая механика:** как это устроено внутри и за счёт чего работает.',
        '- **Практический пример:** демонстрация сценария использования на реальном кейсе.',
        '- **Вывод и ограничения:** честные границы подхода и следующие шаги.',
        ...(topicStrong
          ? ['', `### Опорные тезисы по теме «${matchedTopic.title}»`, ...matchedTopic.points.map((p) => `- ${p}`)]
          : []),
      ].join('\n'),
    };
  }

  // Conspect generation
  if (topicStrong) {
    return {
      capabilityLimited: false,
      text: [
        `## Конспект: ${matchedTopic.title}`,
        '',
        '### Основные положения',
        ...matchedTopic.points.map((p) => `- ${p}`),
        '',
        '### Главное для запоминания',
        `> ${matchedTopic.conclusion}`,
      ].join('\n'),
    };
  }

  // Arbitrary custom topic / user draft structuring
  const subject = cleanTopicFromPrompt(prompt) || noteTitle;
  const noteSnippets = noteLines.filter((l) => l.trim().length > 8).slice(0, 5);
  return {
    capabilityLimited: false,
    text: [
      `## Конспект: ${subject}`,
      '',
      `> Область знаний: **${DOMAIN_LABELS[pred.domain] ?? 'Общая'}**`,
      '',
      '### Ключевая структура',
      `- **Определение и предмет:** базовая суть понятия «${subject}» и границы применения.`,
      '- **Механизм и принципы:** из каких элементов состоит и как они взаимодействуют между собой.',
      '- **Практика:** где встречается в реальных задачах и на что обратить внимание.',
      ...(noteSnippets.length > 0
        ? ['', '### Тезисы из твоего текста', ...noteSnippets.map((s) => `- ${s.slice(0, 180)}`)]
        : [
            '',
            '*Подсказка: Ательер — компактная локальная модель без доступа к большим серверам. Если добавить свои черновые тезисы в заметку, я сожму и упорядочу их точнее.*',
          ]),
    ].join('\n'),
  };
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      model = parseATLM(msg.buffer as ArrayBuffer);
      self.postMessage({
        type: 'ready',
        modelName: model.manifest.modelName,
        topicCount: model.manifest.topics.length,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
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
        text: 'Модель Ательер ещё не загружена. Нажми «Установить модель» в верхней карточке.',
      });
      return;
    }
    const res = buildResponse(
      model,
      msg.prompt,
      msg.noteTitle,
      msg.noteLines,
      msg.ragHits
    );
    self.postMessage({
      type: 'result',
      requestId: msg.requestId,
      text: res.text,
      capabilityLimited: res.capabilityLimited,
    });
  }
};
