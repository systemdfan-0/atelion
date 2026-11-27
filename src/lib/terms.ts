import type { Block } from '../types';

export interface TermDefinition {
  term: string;
  definition: string;
  /**
   * Глагольная связка из исходной фразы («является», «представляет собой», «is a» …).
   * Определение после неё стоит в другом падеже («является универсальным носителем»),
   * поэтому показывать его надо целиком: «X является …».
   */
  connector?: string;
}

/** Определение одной фразой: «X — Y» или «X является Y». */
export function formatDefinitionSentence(d: TermDefinition): string {
  return d.connector ? `${d.term} ${d.connector} ${d.definition}` : `${d.term} — ${d.definition}`;
}

function cleanMarkup(raw: string): string {
  return raw
    .replace(/^\*\*([^*]+)\*\*$/, '$1')
    .replace(/^__([^_]+)__$/, '$1')
    .replace(/^\*([^*]+)\*$/, '$1')
    .replace(/^`([^`]+)`$/, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^[«"']|[»"']$/g, '')
    .trim();
}

export function extractDefinitionsFromLine(rawLine: string): TermDefinition | null {
  const stripped = rawLine
    .trim()
    .replace(/^(?:[-*•>]\s+|\d+[.)]\s+|\[[ xX]\]\s+)+/, '')
    .trim();
  if (stripped.length < 7) return null;
  if (/^https?:\/\//i.test(stripped)) return null;

  // 1. "X — это Y" / "X - это Y"
  const dashEto = stripped.match(/^(.{2,68}?)\s*(?:—|–|-)\s*это\s+(.{4,})$/i);
  if (dashEto) {
    const term = cleanMarkup(dashEto[1]);
    const definition = dashEto[2].trim();
    if (term && definition && term.split(/\s+/).length <= 7) {
      return { term, definition };
    }
  }

  // 2. "X является Y" / "X представляет собой Y" / "X означает Y"
  const verbRu = stripped.match(
    /^(.{2,60}?)\s+(является|представляет\s+собой|означает|называется)\s+(.{4,})$/i
  );
  if (verbRu) {
    const term = cleanMarkup(verbRu[1]);
    const definition = verbRu[3].trim();
    if (term && definition && term.split(/\s+/).length <= 6) {
      return { term, definition, connector: verbRu[2].replace(/\s+/g, ' ').toLowerCase() };
    }
  }

  // 3. English: "X is a/an Y" / "X refers to Y" / "X means Y"
  const verbEn = stripped.match(
    /^(.{2,60}?)\s+(is\s+an?|refers\s+to|means|denotes)\s+(.{4,})$/i
  );
  if (verbEn) {
    const term = cleanMarkup(verbEn[1]);
    const definition = verbEn[3].trim();
    if (term && definition && term.split(/\s+/).length <= 6) {
      return { term, definition, connector: verbEn[2].replace(/\s+/g, ' ').toLowerCase() };
    }
  }

  // 4. "**Term** — definition" (explicit bold term with em-dash)
  const boldDash = stripped.match(/^\*\*([^*]{2,60})\*\*\s*(?:—|–|-)\s*(.{4,})$/);
  if (boldDash) {
    const term = cleanMarkup(boldDash[1]);
    const definition = boldDash[2].trim();
    if (term && definition) {
      return { term, definition };
    }
  }

  // 5. "X: Y" (concise term before colon, avoiding timestamps & URLs)
  const colonMatch = stripped.match(/^([^:.\n!?]{2,56}):\s+(.{5,})$/);
  if (colonMatch) {
    const rawTerm = colonMatch[1].trim();
    if (!/^\d+$/.test(rawTerm)) {
      const term = cleanMarkup(rawTerm);
      const definition = colonMatch[2].trim();
      if (term && definition && term.split(/\s+/).length <= 6) {
        return { term, definition };
      }
    }
  }

  return null;
}

export function extractDefinitionsFromBlocks(blocks: Block[]): TermDefinition[] {
  const seen = new Set<string>();
  const results: TermDefinition[] = [];

  for (const b of blocks) {
    if (b.type === 'code' || b.type === 'divider' || b.type === 'h1' || b.type === 'h2' || b.type === 'h3') {
      continue;
    }
    const chunks = [b.content, b.details].filter((c): c is string => Boolean(c && c.trim()));
    for (const chunk of chunks) {
      for (const line of chunk.split('\n')) {
        const parsed = extractDefinitionsFromLine(line);
        if (!parsed) continue;
        const key = parsed.term.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(parsed);
      }
    }
  }

  return results;
}
