import type { Locale, NotePage } from '../types';

export interface SearchHit {
  note: NotePage;
  score: number;
  snippets: string[];
}

export interface SemanticLink {
  note: NotePage;
  similarity: number;
}

const STOP_WORDS = new Set([
  'и', 'в', 'во', 'не', 'что', 'он', 'на', 'я', 'с', 'со', 'как', 'а', 'то', 'все',
  'она', 'так', 'его', 'но', 'да', 'ты', 'к', 'у', 'же', 'вы', 'за', 'бы', 'по',
  'только', 'ее', 'мне', 'было', 'вот', 'от', 'меня', 'еще', 'нет', 'о', 'из',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'have', 'not',
  'новая', 'заметка', 'note', 'new', 'untitled',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
    .map((w) => (w.length > 5 ? w.slice(0, w.length - 1) : w));
}

export function getNoteDisplayTitle(note: NotePage, locale: Locale = 'ru'): string {
  const raw = note.title.trim();
  const isDefault =
    !raw ||
    raw.toLowerCase() === 'новая заметка' ||
    raw.toLowerCase() === 'new note';
  if (!isDefault) return raw;

  const firstLine = note.blocks
    .map((b) => b.content.trim())
    .find((c) => c.length > 0);
  if (firstLine) {
    return firstLine.length > 36 ? `${firstLine.slice(0, 34)}…` : firstLine;
  }
  return raw || (locale === 'en' ? 'Untitled' : 'Без названия');
}

export function extractWikiLinks(note: NotePage): string[] {
  const links = new Set<string>();
  const regex = /\[\[([^\]]+)\]\]/g;
  for (const block of note.blocks) {
    const texts = [block.content, block.details ?? ''];
    for (const t of texts) {
      let m: RegExpExecArray | null;
      while ((m = regex.exec(t)) !== null) {
        const target = m[1].trim();
        if (target) links.add(target);
      }
    }
  }
  return Array.from(links);
}

export function searchKnowledgeBase(
  query: string,
  notes: NotePage[],
  topK = 3
): SearchHit[] {
  const activeNotes = notes.filter((n) => !n.trashed);
  const qTokens = tokenize(query);
  if (qTokens.length === 0) {
    return activeNotes.slice(0, topK).map((note) => ({
      note,
      score: 1,
      snippets: note.blocks.map((b) => b.content).filter(Boolean).slice(0, 2),
    }));
  }

  const hits: SearchHit[] = [];
  for (const note of activeNotes) {
    let score = 0;
    const titleTokens = new Set(tokenize(note.title));
    const tagTokens = new Set(note.tags.flatMap((t) => tokenize(t)));

    for (const qt of qTokens) {
      if (titleTokens.has(qt)) score += 4.5;
      if (tagTokens.has(qt)) score += 3.0;
      if (note.title.toLowerCase().includes(qt)) score += 2.0;
    }

    const blockScores: { text: string; s: number }[] = [];
    for (const b of note.blocks) {
      const fullText = [b.content, b.details].filter(Boolean).join(' — ');
      if (!fullText.trim()) continue;
      const bTokens = tokenize(fullText);
      let bs = 0;
      for (const qt of qTokens) {
        for (const bt of bTokens) {
          if (bt === qt) bs += 1.5;
          else if (bt.startsWith(qt) || qt.startsWith(bt)) bs += 0.8;
        }
      }
      if (bs > 0) {
        score += bs;
        blockScores.push({ text: fullText, s: bs });
      }
    }

    if (score > 0) {
      blockScores.sort((a, b) => b.s - a.s);
      hits.push({
        note,
        score,
        snippets:
          blockScores.length > 0
            ? blockScores.slice(0, 3).map((x) => x.text)
            : note.blocks.map((b) => b.content).filter(Boolean).slice(0, 2),
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, topK);
}

function buildTokenVector(note: NotePage): Map<string, number> {
  const vec = new Map<string, number>();
  const add = (toks: string[], w: number) => {
    for (const t of toks) {
      vec.set(t, (vec.get(t) ?? 0) + w);
    }
  };
  add(tokenize(note.title), 2.5);
  add(note.tags.flatMap((t) => tokenize(t)), 2.0);
  if (note.aiLayer?.content) add(tokenize(note.aiLayer.content), 0.7);
  for (const b of note.blocks) {
    add(tokenize(b.content), 1.0);
    if (b.details) add(tokenize(b.details), 0.6);
  }
  return vec;
}

function cosineMap(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, va] of a) {
    na += va * va;
    const vb = b.get(k);
    if (vb) dot += va * vb;
  }
  for (const vb of b.values()) nb += vb * vb;
  return dot / (Math.sqrt(na * nb) || 1);
}

/** MindCorpus-style automatic semantic connections across notes without requiring manual tags */
export function computeSemanticRelatedNotes(
  target: NotePage,
  allNotes: NotePage[],
  topK = 3
): SemanticLink[] {
  const tVec = buildTokenVector(target);
  if (tVec.size < 2) return [];

  const results: SemanticLink[] = [];
  for (const other of allNotes) {
    if (other.id === target.id || other.trashed) continue;
    const sim = cosineMap(tVec, buildTokenVector(other));
    if (sim >= 0.14) {
      results.push({ note: other, similarity: Math.min(0.99, sim) });
    }
  }
  results.sort((a, b) => b.similarity - a.similarity);
  return results.slice(0, topK);
}
