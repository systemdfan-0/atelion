import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FilePlus2,
  Orbit,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type { ArtTheme, Locale, NotePage, SparkItem, UserProfile, ViewMode } from '../types';
import { useStrings } from '../lib/i18n';
import { getNoteDisplayTitle } from '../lib/rag';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  locale: Locale;
  notes: NotePage[];
  sparks: SparkItem[];
  activeNoteId: string;
  viewMode: ViewMode;
  theme: ArtTheme;
  onSelectNote: (id: string) => void;
  onCreateNote: (folder?: string) => void;
  onTrashNote: (id: string) => void;
  onAddSpark: (text: string) => void;
  onConvertSparksToNote: () => void;
  onDeleteSpark: (id: string) => void;
  onSwitchView: (v: ViewMode) => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenAI: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  onClose,
  profile,
  locale,
  notes,
  sparks,
  activeNoteId,
  viewMode,
  theme,
  onSelectNote,
  onCreateNote,
  onTrashNote,
  onAddSpark,
  onConvertSparksToNote,
  onDeleteSpark,
  onSwitchView,
  onOpenSearch,
  onOpenProfile,
  onOpenAI,
}) => {
  const s = useStrings(locale);
  const [selectedFolder, setSelectedFolder] = useState<string>('__all');
  const [sparkInput, setSparkInput] = useState('');

  const { folders, trashCount } = useMemo(() => {
    const fset = new Set<string>();
    let tCount = 0;
    for (const n of notes) {
      if (n.trashed) tCount++;
      else if (n.folder?.trim()) fset.add(n.folder.trim());
    }
    return { folders: Array.from(fset).sort(), trashCount: tCount };
  }, [notes]);

  const filteredNotes = useMemo(() => {
    let list: NotePage[];
    if (selectedFolder === '__trash') {
      list = notes.filter((n) => n.trashed);
    } else if (selectedFolder === '__all') {
      list = notes.filter((n) => !n.trashed);
    } else {
      list = notes.filter((n) => !n.trashed && n.folder?.trim() === selectedFolder);
    }
    return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, selectedFolder]);

  return (
    <>
      {open && <div className="sidebar-scrim" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <div className="brand-orb">✦</div>
            <div>
              <div className="brand-title">{s.brandTitle}</div>
              <div className="brand-sub">{s.brandSub}</div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn primary"
            style={{ width: 34, height: 34, padding: 0 }}
            onClick={() =>
              onCreateNote(
                selectedFolder !== '__all' && selectedFolder !== '__trash'
                  ? selectedFolder
                  : undefined
              )
            }
            title={s.newNote}
          >
            <Plus size={17} />
          </button>
        </div>

        {/* Profile + Banner Card */}
        <button
          type="button"
          className="profile-card-btn"
          onClick={() => {
            onOpenProfile();
            onClose();
          }}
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
              <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {profile.name || s.profileModalTitle}
              </div>
              <div style={{ fontSize: 11, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {profile.bio || s.profileBioPlaceholder}
              </div>
            </div>
          </div>
        </button>

        <button type="button" className="search-pill" onClick={onOpenSearch}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Search size={14} /> {s.search}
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
            <span>{s.notesTab}</span>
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
            <span>{s.orbitTab}</span>
          </button>
        </div>

        {/* Folder pills */}
        {(folders.length > 0 || trashCount > 0) && (
          <div style={{ display: 'flex', gap: 5, overflowX: 'auto', paddingBottom: 8, flexShrink: 0 }}>
            <button
              type="button"
              className={`folder-chip ${selectedFolder === '__all' ? 'active' : ''}`}
              onClick={() => setSelectedFolder('__all')}
            >
              {s.allFolders}
            </button>
            {folders.map((f) => (
              <button
                key={f}
                type="button"
                className={`folder-chip ${selectedFolder === f ? 'active' : ''}`}
                onClick={() => setSelectedFolder(f)}
              >
                {f}
              </button>
            ))}
            {trashCount > 0 && (
              <button
                type="button"
                className={`folder-chip ${selectedFolder === '__trash' ? 'active' : ''}`}
                onClick={() => setSelectedFolder('__trash')}
              >
                {s.trashLabel} ({trashCount})
              </button>
            )}
          </div>
        )}

        <div className="sidebar-section-head">
          <span>
            {selectedFolder === '__trash' ? s.trashLabel : s.notesHeading} ({filteredNotes.length})
          </span>
        </div>

        <div className="notes-list">
          {filteredNotes.map((n) => (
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
              <span className="note-row-title">{getNoteDisplayTitle(n, locale)}</span>
              {n.pinned && !n.trashed && (
                <Pin size={11} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              )}
              {!n.trashed && (
                <button
                  type="button"
                  className="note-row-del"
                  title={s.moveToTrash}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTrashNote(n.id);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* MindCorpus Quick Sparks Stream */}
        <div className="sparks-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)' }}>
              <Zap size={12} style={{ color: 'var(--accent)' }} /> {s.sparksTitle}
            </span>
            {sparks.length > 0 && (
              <button
                type="button"
                className="icon-btn ghost"
                style={{ height: 22, padding: '0 6px', fontSize: 11, color: 'var(--accent)' }}
                onClick={() => {
                  onConvertSparksToNote();
                  onClose();
                }}
              >
                <FilePlus2 size={11} /> {s.sparksBuildNote}
              </button>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!sparkInput.trim()) return;
              onAddSpark(sparkInput.trim());
              setSparkInput('');
            }}
            style={{ display: 'flex', gap: 5 }}
          >
            <input
              value={sparkInput}
              onChange={(e) => setSparkInput(e.target.value)}
              placeholder={s.sparksPlaceholder}
              style={{
                flex: 1,
                minWidth: 0,
                padding: '5px 8px',
                borderRadius: 9,
                border: '1px solid var(--border-soft)',
                background: 'var(--surface-elevated)',
                fontSize: 12,
                outline: 'none',
              }}
            />
          </form>
          {sparks.length > 0 && (
            <div style={{ marginTop: 6, maxHeight: 74, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
              {sparks.slice(0, 4).map((sp) => (
                <div key={sp.id} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    • {sp.text}
                  </span>
                  <button
                    type="button"
                    style={{ border: 0, background: 'none', padding: 0, color: 'var(--ink-muted)', fontSize: 11 }}
                    onClick={() => onDeleteSpark(sp.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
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
            <span>{s.atelierTab}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
