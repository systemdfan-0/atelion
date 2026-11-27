import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Block, BlockType, Locale } from '../types';
import { useStrings } from '../lib/i18n';
import { normalizeTableRows } from '../lib/share';

const CALLOUT_ICONS = ['✨', '💡', '🔥', '🧭', '📌', '⚠️'];

type Strings = ReturnType<typeof useStrings>;

function getPlaceholder(type: BlockType, s: Strings): string {
  switch (type) {
    case 'paragraph':
      return s.ph_paragraph;
    case 'h1':
      return s.ph_h1;
    case 'h2':
      return s.ph_h2;
    case 'h3':
      return s.ph_h3;
    case 'todo':
      return s.ph_todo;
    case 'bullet':
      return s.ph_bullet;
    case 'toggle':
      return s.ph_toggle;
    case 'callout':
      return s.ph_callout;
    case 'quote':
      return s.ph_quote;
    case 'code':
      return s.ph_code;
    default:
      return '';
  }
}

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
  locale?: Locale;
}

interface TableBlockProps {
  block: Block;
  locale: Locale;
  onChange: (id: string, patch: Partial<Block>) => void;
  onFocusBlock: (id: string) => void;
  onBlurBlock: () => void;
}

/** Блок «Таблица»: ячейки редактируются на месте, панель действий видна только при фокусе. */
const TableBlock: React.FC<TableBlockProps> = ({ block, locale, onChange, onFocusBlock, onBlurBlock }) => {
  const s = useStrings(locale);
  const rows = normalizeTableRows(block.rows);
  const cols = rows[0].length;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const pendingFocus = useRef<{ r: number; c: number } | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target || !wrapRef.current) return;
    pendingFocus.current = null;
    const el = wrapRef.current.querySelector<HTMLTextAreaElement>(
      `textarea[data-r="${target.r}"][data-c="${target.c}"]`
    );
    el?.focus();
  });

  useEffect(() => {
    wrapRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(autoResizeTextarea);
  }, [block.rows]);

  const commit = (next: string[][], focusCell?: { r: number; c: number }) => {
    if (focusCell) pendingFocus.current = focusCell;
    onChange(block.id, { rows: next });
  };

  const setCell = (r: number, c: number, val: string) => {
    commit(rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? val : cell)) : row)));
  };

  const addRow = (after = rows.length - 1, focusCol = 0) => {
    const next = [...rows];
    next.splice(after + 1, 0, Array.from({ length: cols }, () => ''));
    commit(next, { r: after + 1, c: focusCol });
  };
  const addCol = () => {
    commit(rows.map((row) => [...row, '']), { r: active.r, c: cols });
  };
  const deleteRow = () => {
    if (rows.length <= 1 || active.r === 0) return;
    const r = active.r;
    commit(rows.filter((_, ri) => ri !== r), { r: Math.min(r, rows.length - 2), c: active.c });
  };
  const deleteCol = () => {
    if (cols <= 1) return;
    const c = active.c;
    commit(rows.map((row) => row.filter((_, ci) => ci !== c)), { r: active.r, c: Math.min(c, cols - 2) });
  };

  const focusCell = (r: number, c: number) => {
    const el = wrapRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-r="${r}"][data-c="${c}"]`);
    el?.focus();
  };

  const onCellKey = (e: React.KeyboardEvent<HTMLTextAreaElement>, r: number, c: number) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (c > 0) focusCell(r, c - 1);
        else if (r > 0) focusCell(r - 1, cols - 1);
        return;
      }
      if (c < cols - 1) focusCell(r, c + 1);
      else if (r < rows.length - 1) focusCell(r + 1, 0);
      else addRow(r, 0);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (r < rows.length - 1) focusCell(r + 1, c);
      else addRow(r, c);
    }
  };

  const keepFocus = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div
      ref={wrapRef}
      className={`block-table ${focused ? 'focused' : ''}`}
      onFocus={() => {
        setFocused(true);
        onFocusBlock(block.id);
      }}
      onBlur={(e) => {
        if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) {
          setFocused(false);
          onBlurBlock();
        }
      }}
    >
      <div className="block-table-scroll">
        <table>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className={r === 0 ? 'table-head-row' : undefined}>
                {row.map((cell, c) => {
                  const Tag = r === 0 ? 'th' : 'td';
                  return (
                    <Tag key={c} className={focused && active.r === r && active.c === c ? 'active' : undefined}>
                      <textarea
                        rows={1}
                        data-r={r}
                        data-c={c}
                        value={cell}
                        aria-label={`${s.tableCell} ${r + 1}:${c + 1}`}
                        placeholder={r === 0 ? `${s.tableColumn} ${c + 1}` : ''}
                        onFocus={() => setActive({ r, c })}
                        onChange={(e) => {
                          autoResizeTextarea(e.target);
                          setCell(r, c, e.target.value);
                        }}
                        onKeyDown={(e) => onCellKey(e, r, c)}
                      />
                    </Tag>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Статическая копия для печати: textarea не растут при перекладке страницы под формат листа. */}
      <div className="block-table-print" aria-hidden="true">
        <table>
          <thead>
            <tr>{rows[0].map((c, ci) => <th key={ci}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.slice(1).map((r, ri) => (
              <tr key={ri}>{r.map((c, ci) => <td key={ci}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {focused && (
        <div className="block-table-tools" onMouseDown={keepFocus}>
          <button type="button" className="icon-btn ghost" onClick={() => addRow(active.r, active.c)}>
            <Plus size={12} /> {s.tableAddRow}
          </button>
          <button type="button" className="icon-btn ghost" onClick={addCol}>
            <Plus size={12} /> {s.tableAddCol}
          </button>
          <button
            type="button"
            className="icon-btn ghost"
            disabled={rows.length <= 1 || active.r === 0}
            onClick={deleteRow}
          >
            <Trash2 size={12} /> {s.tableDeleteRow}
          </button>
          <button type="button" className="icon-btn ghost" disabled={cols <= 1} onClick={deleteCol}>
            <Trash2 size={12} /> {s.tableDeleteCol}
          </button>
        </div>
      )}
    </div>
  );
};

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
    locale = 'ru',
  }) => {
    const str = useStrings(locale);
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
            placeholder={getPlaceholder(block.type, str)}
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
          data-placeholder={getPlaceholder(block.type, str)}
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
        case 'table':
          return (
            <TableBlock
              block={block}
              locale={locale}
              onChange={onChange}
              onFocusBlock={onFocus}
              onBlurBlock={onBlur}
            />
          );
        case 'todo':
          return (
            <div
              className={`block-todo-row ${block.checked ? 'block-todo-done' : ''}`}
            >
              <button
                type="button"
                className={`todo-check ${block.checked ? 'checked' : ''}`}
                onClick={() => onChange(block.id, { checked: !block.checked })}
                aria-label={str.blockToggleTodo}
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
                title={str.blockChangeIcon}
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
                  aria-label={str.blockExpandToggle}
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
                    placeholder={str.ph_toggleDetails}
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
                  <span>{copied ? str.codeCopied : str.codeCopy}</span>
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
      <div
        className={`block-wrap block-type-${block.type}${isFocused ? ' selected' : ''}`}
        onClick={block.type === 'divider' ? () => onFocus(block.id) : undefined}
      >
        <div className="block-gutter">
          <button
            type="button"
            className="gutter-btn"
            title={str.blockAddBelow}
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
            title={str.blockDelete}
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
