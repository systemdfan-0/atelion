import type { Block, Locale } from '../types';
import { normalizeTableRows } from './share';
import { extractDefinitionsFromBlocks, formatDefinitionSentence } from './terms';

export type SelfCheckSource = 'toggle' | 'definition' | 'table';

export interface SelfCheckCard {
  id: string;
  question: string;
  answer: string;
  source: SelfCheckSource;
  /** Подсказка-контекст, например заголовки столбцов таблицы. */
  context?: string;
}

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim();

/** «Фотосинтез» → «фотосинтез», но аббревиатуры (АТФ, PCIe) не трогаем. */
function lowerFirstWord(term: string): string {
  return /^\p{Lu}\p{Ll}/u.test(term) ? term[0].toLowerCase() + term.slice(1) : term;
}

function upperFirst(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function definitionQuestion(term: string, locale: Locale): string {
  const t = lowerFirstWord(term);
  return locale === 'en' ? `What is ${t}?` : `Что такое ${t}?`;
}

/**
 * Карточки для самопроверки из материала заметки (полностью офлайн):
 * - спойлер: заголовок → вопрос, details → ответ;
 * - определения «X — это …», «X: …», «X является …»: «Что такое X?» → ответ;
 * - таблица из двух столбцов: левая ячейка → вопрос, правая → ответ.
 */
export function buildSelfCheckCards(blocks: Block[], locale: Locale): SelfCheckCard[] {
  const cards: SelfCheckCard[] = [];
  const seen = new Set<string>();
  const push = (c: Omit<SelfCheckCard, 'id'>) => {
    const q = c.question.trim();
    const a = c.answer.trim();
    if (!q || !a) return;
    const key = norm(q);
    if (seen.has(key)) return;
    seen.add(key);
    cards.push({ ...c, question: q, answer: a, id: `sc_${cards.length}` });
  };

  for (const b of blocks) {
    if (b.type === 'toggle') {
      push({ question: b.content, answer: b.details ?? '', source: 'toggle' });
    }
  }

  // Определения ищем вне спойлеров и таблиц, чтобы не дублировать карточки.
  const proseBlocks = blocks.filter((b) => b.type !== 'toggle' && b.type !== 'table');
  for (const d of extractDefinitionsFromBlocks(proseBlocks)) {
    // «X является …» показываем фразой целиком: после связки другой падеж.
    const answer = d.connector ? formatDefinitionSentence(d) : upperFirst(d.definition);
    push({ question: definitionQuestion(d.term, locale), answer, source: 'definition' });
  }

  for (const b of blocks) {
    if (b.type !== 'table') continue;
    const rows = normalizeTableRows(b.rows);
    if (rows[0].length !== 2) continue;
    const [h1, h2] = rows[0];
    const context = h1.trim() && h2.trim() ? `${h1.trim()} → ${h2.trim()}` : undefined;
    for (const [left, right] of rows.slice(1)) {
      push({ question: left, answer: right, source: 'table', context });
    }
  }

  return cards;
}

export function hasSelfCheckMaterial(blocks: Block[], locale: Locale): boolean {
  return buildSelfCheckCards(blocks, locale).length > 0;
}
