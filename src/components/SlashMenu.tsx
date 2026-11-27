import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  List,
  Minus,
  Quote,
  Sparkles,
  ChevronRightSquare,
  Type,
  MessageSquareHeart,
  Table2,
} from 'lucide-react';
import type { BlockType, Locale } from '../types';
import { useStrings } from '../lib/i18n';

export interface SlashOption {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  blockType?: BlockType;
  aiAction?: 'outline' | 'summary';
  icon: React.ReactNode;
  /** Локализованные подписи (для новых пунктов меню). */
  i18n?: { label: 'slashTableLabel'; hint: 'slashTableHint' };
}

export const SLASH_OPTIONS: SlashOption[] = [
  {
    id: 'ai_outline',
    label: 'Ательер: Сделать конспект',
    hint: 'Сгенерировать структуру по теме или идее',
    keywords: 'ии конспект ательер ai outline структура',
    aiAction: 'outline',
    icon: <Sparkles size={16} />,
  },
  {
    id: 'ai_summary',
    label: 'Ательер: Краткая выжимка',
    hint: 'Выделить главные тезисы этой заметки',
    keywords: 'ии кратко выжимка ательер summary тезисы',
    aiAction: 'summary',
    icon: <Sparkles size={16} />,
  },
  {
    id: 'paragraph',
    label: 'Текст',
    hint: 'Обычный абзац',
    keywords: 'текст абзац paragraph text',
    blockType: 'paragraph',
    icon: <Type size={16} />,
  },
  {
    id: 'h1',
    label: 'Заголовок 1',
    hint: 'Крупный раздел (#)',
    keywords: 'заголовок h1 heading крупный',
    blockType: 'h1',
    icon: <Heading1 size={16} />,
  },
  {
    id: 'h2',
    label: 'Заголовок 2',
    hint: 'Средний подзаголовок (##)',
    keywords: 'заголовок h2 heading подзаголовок',
    blockType: 'h2',
    icon: <Heading2 size={16} />,
  },
  {
    id: 'h3',
    label: 'Заголовок 3',
    hint: 'Мелкий заголовок (###)',
    keywords: 'заголовок h3 heading',
    blockType: 'h3',
    icon: <Heading3 size={16} />,
  },
  {
    id: 'todo',
    label: 'Чеклист',
    hint: 'Задача с галочкой ([])',
    keywords: 'задача чеклист галочка todo list',
    blockType: 'todo',
    icon: <CheckSquare size={16} />,
  },
  {
    id: 'bullet',
    label: 'Список',
    hint: 'Маркированный пункт (-)',
    keywords: 'список пункт bullet list',
    blockType: 'bullet',
    icon: <List size={16} />,
  },
  {
    id: 'toggle',
    label: 'Спойлер / Раскрытие',
    hint: 'Скрытые детали для конспектов',
    keywords: 'спойлер раскрытие toggle details',
    blockType: 'toggle',
    icon: <ChevronRightSquare size={16} />,
  },
  {
    id: 'callout',
    label: 'Важная врезка',
    hint: 'Мягкая карточка с акцентом',
    keywords: 'врезка важно callout заметка',
    blockType: 'callout',
    icon: <MessageSquareHeart size={16} />,
  },
  {
    id: 'quote',
    label: 'Цитата',
    hint: 'Мысль с акцентной полосой (>)',
    keywords: 'цитата мысль quote',
    blockType: 'quote',
    icon: <Quote size={16} />,
  },
  {
    id: 'code',
    label: 'Блок кода',
    hint: 'Сниппет с копированием (```)',
    keywords: 'код сниппет code python js',
    blockType: 'code',
    icon: <Code2 size={16} />,
  },
  {
    id: 'divider',
    label: 'Разделитель',
    hint: 'Тонкая линия (---)',
    keywords: 'разделитель линия divider hr',
    blockType: 'divider',
    icon: <Minus size={16} />,
  },
  {
    id: 'table',
    label: 'Таблица',
    hint: 'Сетка 3×3, Tab — следующая ячейка',
    keywords: 'таблица table tbl сетка grid',
    blockType: 'table',
    icon: <Table2 size={16} />,
    i18n: { label: 'slashTableLabel', hint: 'slashTableHint' },
  },
];

interface SlashMenuProps {
  query: string;
  position: { top: number; left: number };
  onSelect: (opt: SlashOption) => void;
  onClose: () => void;
  locale?: Locale;
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  query,
  position,
  onSelect,
  onClose,
  locale = 'ru',
}) => {
  const strings = useStrings(locale);
  const [idx, setIdx] = useState(0);
  const q = query.trim().toLowerCase();
  const options = SLASH_OPTIONS.map((o) =>
    o.i18n ? { ...o, label: strings[o.i18n.label], hint: strings[o.i18n.hint] } : o
  );
  const filtered = q
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          o.hint.toLowerCase().includes(q) ||
          o.keywords.includes(q)
      )
    : options;

  useEffect(() => {
    setIdx(0);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (filtered.length === 0) {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIdx((i) => (i + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIdx((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onSelect(filtered[idx]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [filtered, idx, onSelect, onClose]);

  const clampedTop = Math.min(position.top, window.innerHeight - 340);
  const clampedLeft = Math.max(12, Math.min(position.left, window.innerWidth - 324));

  return (
    <div
      className="floating-menu"
      style={{ top: Math.max(12, clampedTop), left: clampedLeft }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div
        style={{
          padding: '4px 8px 6px',
          fontSize: 11,
          fontWeight: 700,
          color: 'var(--ink-muted)',
          textTransform: 'uppercase',
          letterSpacing: '0.07em',
        }}
      >
        Блоки и ИИ-инструменты
      </div>
      {filtered.length === 0 ? (
        <div style={{ padding: '10px', fontSize: 13, color: 'var(--ink-muted)' }}>
          Ничего не найдено…
        </div>
      ) : (
        filtered.map((opt, i) => (
          <button
            key={opt.id}
            type="button"
            className={`menu-item ${i === idx ? 'active' : ''}`}
            onClick={() => onSelect(opt)}
          >
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                display: 'grid',
                placeItems: 'center',
                background: opt.aiAction ? 'var(--accent-soft)' : 'var(--surface-hover)',
                color: opt.aiAction ? 'var(--accent)' : 'var(--ink-secondary)',
                flexShrink: 0,
              }}
            >
              {opt.icon}
            </span>
            <span style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, lineHeight: 1.25 }}>{opt.label}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{opt.hint}</div>
            </span>
          </button>
        ))
      )}
    </div>
  );
};
