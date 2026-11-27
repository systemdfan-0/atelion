import React from 'react';
import {
  BookOpen,
  Orbit,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ArtTheme, NotePage, UserProfile, ViewMode } from '../types';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  notes: NotePage[];
  activeNoteId: string;
  viewMode: ViewMode;
  theme: ArtTheme;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onDeleteNote: (id: string) => void;
  onSwitchView: (v: ViewMode) => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenAI: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  profile,
  notes,
  activeNoteId,
  viewMode,
  theme,
  onSelectNote,
  onCreateNote,
  onDeleteNote,
  onSwitchView,
  onOpenSearch,
  onOpenProfile,
  onOpenAI,
}) => {
  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <div className="brand-orb">✦</div>
            <div>
              <div className="brand-title">Ателион</div>
              <div className="brand-sub">Atelion · Мастерская</div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn primary"
            style={{ width: 34, height: 34, padding: 0 }}
            onClick={onCreateNote}
            title="Новая заметка"
          >
            <Plus size={17} />
          </button>
        </div>

        {/* Minimal Profile + Banner Pill */}
        <button
          type="button"
          className="profile-card-btn"
          onClick={() => {
            onOpenProfile();
            onClose();
          }}
          title="Настроить профиль и баннер"
        >
          <div
            className="profile-card-banner"
            style={{
              backgroundImage:
                profile.bannerStyle === 'custom' && profile.bannerImage
                  ? `url(${profile.bannerImage})`
                  : `linear-gradient(125deg, ${theme.palettePreview[0]}, ${theme.palettePreview[1]})`,
            }}
          />
          <div className="profile-card-inner">
            <div className="profile-mini-avatar">
              {profile.avatarImage ? (
                <img
                  src={profile.avatarImage}
                  alt={profile.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                profile.avatarEmoji || '🪶'
              )}
            </div>
            <div style={{ minWidth: 0, textAlign: 'left', flex: 1 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 13.5,
                  lineHeight: 1.2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {profile.name || 'Профиль'}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--ink-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {profile.bio || 'Настроить профиль и тему'}
              </div>
            </div>
          </div>
        </button>

        <button type="button" className="search-pill" onClick={onOpenSearch}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Search size={14} /> Поиск…
          </span>
          <span className="kbd-chip">Ctrl K</span>
        </button>

        <div className="nav-modes" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <button
            type="button"
            className={`mode-btn ${viewMode === 'editor' ? 'active' : ''}`}
            onClick={() => {
              onSwitchView('editor');
              onClose();
            }}
          >
            <BookOpen size={16} />
            <span>Заметки</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${viewMode === 'solar' ? 'active' : ''}`}
            onClick={() => {
              onSwitchView('solar');
              onClose();
            }}
          >
            <Orbit size={16} />
            <span>Орбита</span>
          </button>
        </div>

        <div className="sidebar-section-head">
          <span>Заметки ({notes.length})</span>
        </div>

        <div className="notes-list">
          {notes.map((n) => (
            <div
              key={n.id}
              className={`note-row ${
                n.id === activeNoteId && viewMode === 'editor' ? 'active' : ''
              }`}
              onClick={() => {
                onSelectNote(n.id);
                onClose();
              }}
              role="button"
              tabIndex={0}
            >
              <span>{n.icon}</span>
              <span className="note-row-title">{n.title || 'Без названия'}</span>
              {notes.length > 1 && (
                <button
                  type="button"
                  className="note-row-del"
                  title="Удалить заметку"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteNote(n.id);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="icon-btn primary"
            style={{ width: '100%' }}
            onClick={() => {
              onOpenAI();
              onClose();
            }}
          >
            <Sparkles size={15} />
            <span>Ательер · ИИ-помощник</span>
          </button>
        </div>
      </aside>
    </>
  );
};
