import React, { useEffect, useState } from 'react';
import { Orbit, Palette, Plus, Search, Sparkles, User } from 'lucide-react';
import type { NotePage, ThemeId, ViewMode } from '../types';
import { THEME_LIST } from '../themes/artThemes';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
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
  notes,
  onSelectNote,
  onCreateNote,
  onSwitchView,
  onSelectTheme,
  onOpenAI,
  onOpenProfile,
}) => {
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
  const matchedNotes = notes.filter(
    (n) =>
      !q ||
      n.title.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q)) ||
      n.blocks.some((b) => b.content.toLowerCase().includes(q))
  );
  const matchedThemes = THEME_LIST.filter(
    (t) => !q || t.name.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q)
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Поиск и команды"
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
            placeholder="Поиск по заметкам, #тегам, темам и командам…"
            style={{
              flex: 1,
              border: 0,
              background: 'transparent',
              outline: 'none',
              fontSize: 14.5,
            }}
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
            <Plus size={16} /> <b>Новая заметка</b>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onOpenAI();
              onClose();
            }}
          >
            <Sparkles size={16} /> <b>Открыть помощника Ательер</b>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onSwitchView('solar');
              onClose();
            }}
          >
            <Orbit size={16} /> <span>Солнечная система знаний</span>
          </button>
          <button
            type="button"
            className="menu-item"
            onClick={() => {
              onOpenProfile();
              onClose();
            }}
          >
            <User size={16} /> <span>Профиль, баннер и плагин ИИ</span>
          </button>

          {matchedNotes.length > 0 && (
            <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              Заметки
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
              <span style={{ flex: 1 }}>{n.title}</span>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {n.tags.map((t) => `#${t}`).join(' ')}
              </span>
            </button>
          ))}

          {matchedThemes.length > 0 && (
            <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', textTransform: 'uppercase' }}>
              Картины и темы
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
              <span>{t.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
