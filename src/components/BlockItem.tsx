import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Block, BlockType } from '../types';

const CALLOUT_ICONS = ['✨', '💡', '🔥', '🧭', '📌', '⚠️'];

const PLACEHOLDERS: Record<BlockType, string> = {
  paragraph: 'Пиши текст или нажми / для команд, [[ для связи…',
  h1: 'Крупный заголовок…',
  h2: 'Подзаголовок раздела…',
  h3: 'Заголовок 3…',
  todo: 'Пункт задачи…',
  bullet: 'Элемент списка…',
  toggle: 'Заголовок спойлера…',
  callout: 'Важная мысль или заметка…',
  quote: 'Цитата или тезис…',
  code: 'Код…',
  divider: '',
};

interface BlockItemProps {
  block: Block;
  isFocused: boolean;
  onFocus: (id: string) => void;
  onBlur: () => void;
  onChange: (id: string, patch: Partial<Block>) => void;
  onEnterAfter: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSlash: (id: string, rect: DOMRect, query: string) => void;
  onCloseSlash: () => void;
  onOpenWiki: (id: string, rect: DOMRect, query: string) => void;
  onCloseWiki: () => void;
  onOpenWikiNote: (title: string) => void;
  onAddBelow: (id: string, rect: DOMRect) => void;
}

function autoResizeTextarea(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.max(28, el.scrollHeight)}px`;
}

function renderInlineRich(
  text: string,
  onOpenWikiNote: (title: string) => void
): React.ReactNode[] {
  const tokenRegex =
    /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|==[^=]+==)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('[[') && part.endsWith(']]')) {
      const target = part.slice(2, -2).trim();
      return (
        <button
          key={idx}
          type="button"
          className="wiki-link-pill"
          onClick={(e) => {
            e.stopPropagation();
            onOpenWikiNote(target);
          }}
        >
          {target}
        </button>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
      return (
        <mark key={idx} className="inline-mark">
          {part.slice(2, -2)}
        </mark>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const BlockItem: React.FC<BlockItemProps> = React.memo(
  ({
    block,
    isFocused,
    onFocus,
    onBlur,
    onChange,
    onEnterAfter,
    onDelete,
    onOpenSlash,
    onCloseSlash,
    onOpenWiki,
    onCloseWiki,
    onOpenWikiNote,
    onAddBelow,
  }) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const detailsRef = useRef<HTMLTextAreaElement | null>(null);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
      if (isFocused && textareaRef.current) {
        textareaRef.current.focus();
        autoResizeTextarea(textareaRef.current);
      }
    }, [isFocused]);

    useEffect(() => {
      autoResizeTextarea(textareaRef.current);
      autoResizeTextarea(detailsRef.current);
    }, [block.content, block.details, block.type, block.open]);

    const handleContentChange = (val: string, el: HTMLTextAreaElement) => {
      autoResizeTextarea(el);

      // Live Markdown shortcuts on paragraph blocks
      if (block.type === 'paragraph') {
        if (val === '# ') {
          onChange(block.id, { type: 'h1', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '## ') {
          onChange(block.id, { type: 'h2', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '### ') {
          onChange(block.id, { type: 'h3', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '- ' || val === '* ') {
          onChange(block.id, { type: 'bullet', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '[] ' || val === '[ ] ') {
          onChange(block.id, { type: 'todo', checked: false, content: '' });
          onCloseSlash();
          return;
        }
        if (val === '> ') {
          onChange(block.id, { type: 'quote', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '```') {
          onChange(block.id, { type: 'code', lang: 'text', content: '' });
          onCloseSlash();
          return;
        }
        if (val === '---') {
          onChange(block.id, { type: 'divider', content: '' });
          onEnterAfter(block.id);
          onCloseSlash();
          return;
        }
      }

      onChange(block.id, { content: val });

      const rect = el.getBoundingClientRect();
      // Slash trigger at start of block or after whitespace
      const slashMatch = val.match(/(?:^|\s)\/([^\s]*)$/);
      if (slashMatch) {
        onOpenSlash(block.id, rect, slashMatch[1]);
      } else {
        onCloseSlash();
      }

      // Wiki link trigger [[
      const cursor = el.selectionStart ?? val.length;
      const beforeCursor = val.slice(0, cursor);
      const wikiMatch = beforeCursor.match(/\[\[([^\]\n]*)$/);
      if (wikiMatch) {
        onOpenWiki(block.id, rect, wikiMatch[1]);
      } else {
        onCloseWiki();
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        if (block.type === 'code') return;
        e.preventDefault();
        onEnterAfter(block.id);
      } else if (e.key === 'Backspace' && block.content === '') {
        e.preventDefault();
        if (block.type !== 'paragraph') {
          onChange(block.id, { type: 'paragraph' });
        } else {
          onDelete(block.id);
        }
      }
    };

    const renderEditableText = () => {
      if (isFocused || block.type === 'code') {
        return (
          <textarea
            ref={textareaRef}
            rows={1}
            className={block.type === 'code' ? 'code-textarea' : 'block-textarea'}
            value={block.content}
            placeholder={PLACEHOLDERS[block.type]}
            onFocus={() => onFocus(block.id)}
            onBlur={onBlur}
            onChange={(e) => handleContentChange(e.target.value, e.target)}
            onKeyDown={handleKeyDown}
          />
        );
      }
      return (
        <div
          role="textbox"
          tabIndex={0}
          className={`block-display ${block.content ? '' : 'empty'}`}
          data-placeholder={PLACEHOLDERS[block.type]}
          onClick={() => onFocus(block.id)}
          onFocus={() => onFocus(block.id)}
        >
          {block.content ? renderInlineRich(block.content, onOpenWikiNote) : null}
        </div>
      );
    };

    const renderBody = () => {
      switch (block.type) {
        case 'divider':
          return <hr className="block-divider" />;
        case 'todo':
          return (
            <div
              className={`block-todo-row ${block.checked ? 'block-todo-done' : ''}`}
            >
              <button
                type="button"
                className={`todo-check ${block.checked ? 'checked' : ''}`}
                onClick={() => onChange(block.id, { checked: !block.checked })}
                aria-label="Отметить задачу"
              >
                {block.checked ? <Check size={13} strokeWidth={3} /> : null}
              </button>
              <div className="block-main">{renderEditableText()}</div>
            </div>
          );
        case 'bullet':
          return (
            <div className="block-bullet-row">
              <span className="bullet-dot" />
              <div className="block-main">{renderEditableText()}</div>
            </div>
          );
        case 'callout':
          return (
            <div className="block-callout">
              <button
                type="button"
                className="callout-icon-btn"
                title="Сменить иконку"
                onClick={() => {
                  const curr = CALLOUT_ICONS.indexOf(block.icon ?? '✨');
                  const next = CALLOUT_ICONS[(curr + 1) % CALLOUT_ICONS.length];
                  onChange(block.id, { icon: next });
                }}
              >
                {block.icon ?? '✨'}
              </button>
              <div className="block-main">{renderEditableText()}</div>
            </div>
          );
        case 'quote':
          return <div className="block-quote">{renderEditableText()}</div>;
        case 'toggle':
          return (
            <div className="block-toggle">
              <div className="toggle-head">
                <button
                  type="button"
                  className={`toggle-arrow ${block.open ? 'open' : ''}`}
                  onClick={() => onChange(block.id, { open: !block.open })}
                  aria-label="Раскрыть спойлер"
                >
                  <ChevronRight size={15} />
                </button>
                <div className="block-main" style={{ fontWeight: 600 }}>
                  {renderEditableText()}
                </div>
              </div>
              {block.open && (
                <div className="toggle-details">
                  <textarea
                    ref={detailsRef}
                    rows={1}
                    className="block-textarea"
                    style={{ fontSize: 14, color: 'var(--ink-secondary)' }}
                    placeholder="Подробности внутри спойлера…"
                    value={block.details ?? ''}
                    onChange={(e) => {
                      autoResizeTextarea(e.target);
                      onChange(block.id, { details: e.target.value });
                    }}
                  />
                </div>
              )}
            </div>
          );
        case 'code':
          return (
            <div className="block-code">
              <div className="code-head">
                <input
                  value={block.lang ?? 'text'}
                  onChange={(e) => onChange(block.id, { lang: e.target.value })}
                  style={{
                    border: 0,
                    background: 'transparent',
                    outline: 'none',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    width: 110,
                    color: 'var(--ink-muted)',
                  }}
                />
                <button
                  type="button"
                  className="icon-btn ghost"
                  style={{ height: 24, padding: '0 8px', fontSize: 11.5 }}
                  onClick={() => {
                    navigator.clipboard?.writeText(block.content);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  }}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? 'Скопировано' : 'Копировать'}</span>
                </button>
              </div>
              {renderEditableText()}
            </div>
          );
        default:
          return renderEditableText();
      }
    };

    return (
      <div className={`block-wrap block-type-${block.type}`}>
        <div className="block-gutter">
          <button
            type="button"
            className="gutter-btn"
            title="Добавить блок или команду (/)"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onAddBelow(block.id, rect);
            }}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="gutter-btn"
            title="Удалить блок"
            onClick={() => onDelete(block.id)}
          >
            <Trash2 size={13} />
          </button>
        </div>
        <div className="block-main">{renderBody()}</div>
      </div>
    );
  }
);
