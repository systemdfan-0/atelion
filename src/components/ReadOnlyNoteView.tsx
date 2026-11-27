import React from 'react';
import { BookOpen, Check, ChevronRight, Plus } from 'lucide-react';
import type { ArtTheme, NotePage } from '../types';
import { ArtCanvas } from './ArtCanvas';

interface ReadOnlyNoteViewProps {
  note: NotePage;
  authorName?: string;
  theme: ArtTheme;
  onSaveCopy: () => void;
  onExitReader: () => void;
}

function renderInlineText(text: string): React.ReactNode[] {
  const regex = /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|==[^=]+==)/g;
  return text.split(regex).map((part, i) => {
    if (!part) return null;
    if (part.startsWith('[[') && part.endsWith(']]')) {
      return (
        <span key={i} className="wiki-link-pill">
          {part.slice(2, -2).trim()}
        </span>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
      return (
        <mark key={i} className="inline-mark">
          {part.slice(2, -2)}
        </mark>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const ReadOnlyNoteView: React.FC<ReadOnlyNoteViewProps> = ({
  note,
  authorName,
  theme,
  onSaveCopy,
  onExitReader,
}) => {
  return (
    <div className="atelier-shell" style={{ display: 'block', overflowY: 'auto' }}>
      <div className="atelier-backdrop">
        <ArtCanvas themeId={theme.id} variant="backdrop" />
      </div>
      <div className="atelier-grain" />

      <div style={{ position: 'relative', zIndex: 10, padding: '18px 14px 64px' }}>
        <div
          style={{
            maxWidth: 820,
            margin: '0 auto 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-orb" style={{ width: 32, height: 32, fontSize: 14 }}>
              ✦
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Ателион · Публичный просмотр</div>
              {authorName && (
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Автор: {authorName}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="icon-btn" onClick={onExitReader}>
              <BookOpen size={15} />
              <span>В мои заметки</span>
            </button>
            <button type="button" className="icon-btn primary" onClick={onSaveCopy}>
              <Plus size={15} />
              <span>Сохранить к себе</span>
            </button>
          </div>
        </div>

        <article className="note-sheet">
          <div className="note-cover">
            <ArtCanvas themeId={theme.id} variant="cover" />
            <div className="note-cover-badge">{theme.name}</div>
          </div>

          <div className="note-body">
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
              <span style={{ fontSize: 40, lineHeight: 1 }}>{note.icon}</span>
              <h1
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(28px, 4.5vw, 42px)',
                  lineHeight: 1.12,
                }}
              >
                {note.title}
              </h1>
            </div>

            {note.tags.length > 0 && (
              <div className="note-meta-bar">
                {note.tags.map((tag) => (
                  <span key={tag} className="tag-pill">
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            <div className="blocks-stack">
              {note.blocks.map((b) => {
                if (b.type === 'divider') return <hr key={b.id} className="block-divider" />;
                if (b.type === 'h1') {
                  return (
                    <div key={b.id} className="block-type-h1">
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'h2') {
                  return (
                    <div key={b.id} className="block-type-h2">
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'h3') {
                  return (
                    <div key={b.id} className="block-type-h3">
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'todo') {
                  return (
                    <div
                      key={b.id}
                      className={`block-todo-row ${b.checked ? 'block-todo-done' : ''}`}
                    >
                      <span className={`todo-check ${b.checked ? 'checked' : ''}`}>
                        {b.checked && <Check size={13} strokeWidth={3} />}
                      </span>
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'bullet') {
                  return (
                    <div key={b.id} className="block-bullet-row">
                      <span className="bullet-dot" />
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'callout') {
                  return (
                    <div key={b.id} className="block-callout">
                      <span style={{ fontSize: 20 }}>{b.icon ?? '✨'}</span>
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'quote') {
                  return (
                    <div key={b.id} className="block-quote">
                      <div className="block-display">{renderInlineText(b.content)}</div>
                    </div>
                  );
                }
                if (b.type === 'code') {
                  return (
                    <div key={b.id} className="block-code">
                      <div className="code-head">{b.lang || 'code'}</div>
                      <pre style={{ margin: 0, padding: '12px 14px', overflowX: 'auto', fontSize: 13 }}>
                        <code>{b.content}</code>
                      </pre>
                    </div>
                  );
                }
                if (b.type === 'toggle') {
                  return (
                    <details key={b.id} className="block-toggle" open>
                      <summary style={{ cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <ChevronRight size={15} /> {renderInlineText(b.content)}
                      </summary>
                      {b.details && (
                        <div className="toggle-details" style={{ color: 'var(--ink-secondary)' }}>
                          {b.details}
                        </div>
                      )}
                    </details>
                  );
                }
                return (
                  <div key={b.id} className="block-display">
                    {renderInlineText(b.content)}
                  </div>
                );
              })}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
};
