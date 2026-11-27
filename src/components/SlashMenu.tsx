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

const useStringsFor = useStrings;

export type SlashOptionId =
  | 'ai_outline'
  | 'ai_summary'
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'toggle'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider'
  | 'table';

export interface SlashOption {
  id: SlashOptionId;
  label: string;
  hint: string;
  keywords: string;
  blockType?: BlockType;
  aiAction?: 'outline' | 'summary';
  icon: React.ReactNode;
}

type SlashOptionDef = Omit<SlashOption, 'label' | 'hint'>;

/** Подписи берутся из i18n (slash_<id>_label / slash_<id>_hint); keywords — на обоих языках для поиска. */
const SLASH_OPTION_DEFS: SlashOptionDef[] = [
  {
    id: 'ai_outline',
    keywords: 'ии конспект ательер ai outline структура notes atelier',
    aiAction: 'outline',
    icon: <Sparkles size={16} />,
  },
  {
    id: 'ai_summary',
    keywords: 'ии кратко выжимка ательер summary тезисы atelier key points',
    aiAction: 'summary',
    icon: <Sparkles size={16} />,
  },
  {
    id: 'paragraph',
    keywords: 'текст абзац paragraph text',
    blockType: 'paragraph',
    icon: <Type size={16} />,
  },
  {
    id: 'h1',
    keywords: 'заголовок h1 heading крупный title',
    blockType: 'h1',
    icon: <Heading1 size={16} />,
  },
  {
    id: 'h2',
    keywords: 'заголовок h2 heading подзаголовок subheading',
    blockType: 'h2',
    icon: <Heading2 size={16} />,
  },
  {
    id: 'h3',
    keywords: 'заголовок h3 heading',
    blockType: 'h3',
    icon: <Heading3 size={16} />,
  },
  {
    id: 'todo',
    keywords: 'задача чеклист галочка todo list checklist task checkbox',
    blockType: 'todo',
    icon: <CheckSquare size={16} />,
  },
  {
    id: 'bullet',
    keywords: 'список пункт bullet list',
    blockType: 'bullet',
    icon: <List size={16} />,
  },
  {
    id: 'toggle',
    keywords: 'спойлер раскрытие toggle details spoiler',
    blockType: 'toggle',
    icon: <ChevronRightSquare size={16} />,
  },
  {
    id: 'callout',
    keywords: 'врезка важно callout заметка note highlight',
    blockType: 'callout',
    icon: <MessageSquareHeart size={16} />,
  },
  {
    id: 'quote',
    keywords: 'цитата мысль quote',
    blockType: 'quote',
    icon: <Quote size={16} />,
  },
  {
    id: 'code',
    keywords: 'код сниппет code python js snippet',
    blockType: 'code',
    icon: <Code2 size={16} />,
  },
  {
    id: 'divider',
    keywords: 'разделитель линия divider hr line',
    blockType: 'divider',
    icon: <Minus size={16} />,
  },
  {
    id: 'table',
    keywords: 'таблица table tbl сетка grid',
    blockType: 'table',
    icon: <Table2 size={16} />,
  },
];

export function getSlashOptions(locale: Locale): SlashOption[] {
  const s = useStringsFor(locale);
  return SLASH_OPTION_DEFS.map((d) => ({
    ...d,
    label: s[`slash_${d.id}_label`],
    hint: s[`slash_${d.id}_hint`],
  }));
}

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
  const options = getSlashOptions(locale);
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
      data-back-escape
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
        {strings.slashMenuTitle}
      </div>
      {filtered.length === 0 ? (
        <div style={{ padding: '10px', fontSize: 13, color: 'var(--ink-muted)' }}>
          {strings.slashNothingFound}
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
