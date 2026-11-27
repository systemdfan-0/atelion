import type { NotePage } from '../types';

export interface SearchHit {
  note: NotePage;
  score: number;
  snippets: string[];
}

const STOP_WORDS = new Set([
  'и', 'в', 'во', 'не', 'что', 'он', 'на', 'я', 'с', 'со', 'как', 'а', 'то', 'все',
  'она', 'так', 'его', 'но', 'да', 'ты', 'к', 'у', 'же', 'вы', 'за', 'бы', 'по',
  'только', 'ее', 'мне', 'было', 'вот', 'от', 'меня', 'еще', 'нет', 'о', 'из',
  'ему', 'теперь', 'когда', 'даже', 'ну', 'вдруг', 'ли', 'если', 'уже', 'или',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was',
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
  const qTokens = tokenize(query);
  if (qTokens.length === 0) {
    return notes.slice(0, topK).map((note) => ({
      note,
      score: 1,
      snippets: note.blocks
        .map((b) => b.content)
        .filter(Boolean)
        .slice(0, 2),
    }));
  }

  const hits: SearchHit[] = [];

  for (const note of notes) {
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
            : note.blocks
                .map((b) => b.content)
                .filter(Boolean)
                .slice(0, 2),
      });
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, topK);
}
