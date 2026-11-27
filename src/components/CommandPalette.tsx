import React, { useEffect, useState } from 'react';
import { Orbit, Palette, Plus, Search, Sparkles, User } from 'lucide-react';
import type { Locale, NotePage, ThemeId, ViewMode } from '../types';
import { THEME_LIST } from '../themes/artThemes';
import { THEME_I18N, useStrings } from '../lib/i18n';
import { getNoteDisplayTitle } from '../lib/rag';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  notes: NotePage[];
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onSwitchView: (v: ViewMode) => void;
  onSelectTheme: (id: ThemeId) => void;
  onOpenAI: () => void;
  onOpenProfile: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  locale,
  notes,
  onSelectNote,
  onCreateNote,
  onSwitchView,
  onSelectTheme,
  onOpenAI,
  onOpenProfile,
}) => {
  const s = useStrings(locale);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchedNotes = notes
    .filter((n) => !n.trashed)
    .filter(
      (n) =>
        !q ||
        getNoteDisplayTitle(n, locale).toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)) ||
        n.blocks.some((b) => b.content.toLowerCase().includes(q))
    );
  const matchedThemes = THEME_LIST.filter((t) => {
    const loc = THEME_I18N[locale][t.id];
    return (
      !q ||
      loc.name.toLowerCase().includes(q) ||
      loc.subtitle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={s.search}
        style={{ width: 'min(540px, 100%)', padding: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 12px',
            borderRadius: 14,
            background: 'var(--surface-primary)',
            border: '1px solid var(--border-soft)',
            marginBottom: 10,
          }}
        >
          <Search size={16} style={{ color: 'var(--ink-muted)' }} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={s.searchPlaceholder}
            style={{ flex: 1, border: 0, background: 'transparent', outline: 'none', fontSize: 14.5 }}
          />
          <span className="kbd-chip">Esc</span>
        </div>

        <div style={{ maxHeight: 380, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onCreateNote();
              onClose();
            }}
          >
            <Plus size={16} /> <b>{s.newNote}</b>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onOpenAI();
              onClose();
            }}
          >
            <Sparkles size={16} /> <b>{s.atelierTab}</b>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onSwitchView('solar');
              onClose();
            }}
          >
            <Orbit size={16} /> <span>{s.orbitTitle}</span>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onOpenProfile();
              onClose();
            }}
          >
            <User size={16} /> <span>{s.profileModalTitle}</span>
          </button>

          {matchedNotes.length > 0 && (
            <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              {s.notesHeading}
            </div>
          )}
          {matchedNotes.map((n) => (
            <button
              key={n.id}
              type="button"
              className="menu-item"
              onClick={() => {
                onSelectNote(n.id);
                onClose();
              }}
            >
              <span>{n.icon}</span>
              <span style={{ flex: 1 }}>{getNoteDisplayTitle(n, locale)}</span>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {n.tags.map((t) => `#${t}`).join(' ')}
              </span>
            </button>
          ))}

          {matchedThemes.length > 0 && (
            <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              {s.allThemes}
            </div>
          )}
          {matchedThemes.map((t) => (
            <button
              key={t.id}
              type="button"
              className="menu-item"
              onClick={() => {
                onSelectTheme(t.id);
                onClose();
              }}
            >
              <Palette size={15} />
              <span>{THEME_I18N[locale][t.id].name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
