import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Link2,
  Menu,
  Orbit,
  Palette,
  Sparkles,
} from 'lucide-react';
import type { NotePage, ThemeId, UserProfile, ViewMode } from './types';
import { ART_THEMES } from './themes/artThemes';
import { createStarterNotes, DEFAULT_PROFILE } from './lib/seedNotes';
import { createId, loadWorkspace, saveWorkspace } from './lib/storage';
import { initModelBridge } from './lib/aiClient';
import {
  decodeReadNoteFromHash,
  encodeNoteToReadUrl,
  parseMarkdownToBlocks,
} from './lib/share';
import { ArtCanvas } from './components/ArtCanvas';
import { Sidebar } from './components/Sidebar';
import { BlockEditor } from './components/BlockEditor';
import { SolarSystemView } from './components/SolarSystemView';
import { AIDrawer } from './components/AIDrawer';
import { ThemeGalleryModal } from './components/ThemeGalleryModal';
import { CommandPalette } from './components/CommandPalette';
import { OnboardingModal } from './components/OnboardingModal';
import { ProfileModal } from './components/ProfileModal';
import { ReadOnlyNoteView } from './components/ReadOnlyNoteView';

export function App() {
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [notes, setNotes] = useState<NotePage[]>(createStarterNotes);
  const [activeNoteId, setActiveNoteId] = useState<string>('note_start');
  const [themeId, setThemeId] = useState<ThemeId>('picasso');
  const [showCover, setShowCover] = useState(true);

  const [viewMode, setViewMode] = useState<ViewMode>('editor');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [pendingAIPrompt, setPendingAIPrompt] = useState<string | null>(null);
  const [linkCopiedToast, setLinkCopiedToast] = useState(false);
  const [readOnlyDoc, setReadOnlyDoc] = useState<{
    note: NotePage;
    authorName?: string;
    themeId?: ThemeId;
  } | null>(null);

  const hydratedRef = useRef(false);
  const [hydrated, setHydrated] = useState(false);
  const saveTimerRef = useRef<number | undefined>(undefined);
  const vaultSyncTimerRef = useRef<number | undefined>(undefined);

  // Hydrate workspace, model bridge, and optional #read= link
  useEffect(() => {
    let mounted = true;
    (async () => {
      const saved = await loadWorkspace();
      if (mounted && saved) {
        if (saved.profile) {
          setProfile({ ...DEFAULT_PROFILE, ...saved.profile });
        }
        if (Array.isArray(saved.notes) && saved.notes.length > 0) {
          setNotes(saved.notes);
          const validActive = saved.notes.some((n) => n.id === saved.activeNoteId);
          setActiveNoteId(validActive ? saved.activeNoteId! : saved.notes[0].id);
        }
        if (saved.themeId && ART_THEMES[saved.themeId]) {
          setThemeId(saved.themeId);
        }
        if (typeof saved.showCover === 'boolean') setShowCover(saved.showCover);
      }
      hydratedRef.current = true;
      if (mounted) setHydrated(true);

      initModelBridge().catch(() => undefined);

      if (
        window.location.hash.startsWith('#read=') ||
        window.location.hash.startsWith('#share=')
      ) {
        const decoded = await decodeReadNoteFromHash(window.location.hash);
        if (mounted && decoded) {
          setReadOnlyDoc(decoded);
        }
      }
    })();

    const onHashChange = async () => {
      if (
        window.location.hash.startsWith('#read=') ||
        window.location.hash.startsWith('#share=')
      ) {
        const decoded = await decodeReadNoteFromHash(window.location.hash);
        if (decoded) setReadOnlyDoc(decoded);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        initModelBridge().catch(() => undefined);
      }
    };

    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted = false;
      window.removeEventListener('hashchange', onHashChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Desktop Obsidian/Notion Vault bidirectional sync
  useEffect(() => {
    if (!window.atelionDesktop) return;
    const unsub = window.atelionDesktop.onVaultExternalChange(({ filename, content }) => {
      const parsed = parseMarkdownToBlocks(content, filename.replace(/\.md$/, ''));
      setNotes((prev) => {
        const idMatch = filename.match(/--(note_[a-zA-Z0-9_-]+)\.md$/);
        if (idMatch) {
          const targetId = idMatch[1];
          if (prev.some((n) => n.id === targetId)) {
            return prev.map((n) =>
              n.id === targetId
                ? { ...n, title: parsed.title, blocks: parsed.blocks, updatedAt: Date.now() }
                : n
            );
          }
        }
        const newNote: NotePage = {
          id: createId('note'),
          title: parsed.title,
          icon: '📜',
          parentId: null,
          tags: ['агент'],
          pinned: false,
          blocks: parsed.blocks,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        return [newNote, ...prev];
      });
    });
    return unsub;
  }, []);

  // Debounced persist to IndexedDB + Desktop Vault sync
  useEffect(() => {
    if (!hydratedRef.current) return;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace({
        profile,
        notes,
        activeNoteId,
        themeId,
        showCover,
      });
    }, 280);

    if (window.atelionDesktop) {
      window.clearTimeout(vaultSyncTimerRef.current);
      vaultSyncTimerRef.current = window.setTimeout(() => {
        window.atelionDesktop?.syncVaultNotes(notes).catch(() => undefined);
      }, 900);
    }

    return () => {
      window.clearTimeout(saveTimerRef.current);
      window.clearTimeout(vaultSyncTimerRef.current);
    };
  }, [profile, notes, activeNoteId, themeId, showCover]);

  // Apply active artistic CSS variables + mobile theme-color
  const activeTheme =
    ART_THEMES[readOnlyDoc?.themeId ?? themeId] ?? ART_THEMES.picasso;
  useEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(activeTheme.cssVars)) {
      root.style.setProperty(k, v);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', activeTheme.cssVars['--theme-color']);
    }
  }, [activeTheme]);

  // Global Ctrl+K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  const handleUpdateNote = useCallback((noteId: string, patch: Partial<NotePage>) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, ...patch, updatedAt: Date.now() } : n))
    );
  }, []);

  const handleCreateNote = useCallback(
    (title = 'Новая заметка', navigate = true) => {
      const now = Date.now();
      const created: NotePage = {
        id: createId('note'),
        title,
        icon: '📜',
        parentId: null,
        tags: [],
        pinned: false,
        coverArt: themeId,
        createdAt: now,
        updatedAt: now,
        blocks: [{ id: createId('blk'), type: 'paragraph', content: '' }],
      };
      setNotes((prev) => [created, ...prev]);
      if (navigate) {
        setActiveNoteId(created.id);
        setViewMode('editor');
      }
      return created;
    },
    [themeId]
  );

  const handleDeleteNote = useCallback(
    (id: string) => {
      setNotes((prev) => {
        if (prev.length <= 1) return prev;
        const filtered = prev.filter((n) => n.id !== id);
        if (activeNoteId === id && filtered[0]) {
          setActiveNoteId(filtered[0].id);
        }
        return filtered;
      });
    },
    [activeNoteId]
  );

  const handleInsertMarkdownBlocks = useCallback(
    (markdown: string) => {
      const parsed = parseMarkdownToBlocks(markdown);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === activeNote.id
            ? {
                ...n,
                blocks: [...n.blocks, ...parsed.blocks],
                updatedAt: Date.now(),
              }
            : n
        )
      );
      setViewMode('editor');
    },
    [activeNote.id]
  );

  const handleRunInlineAI = useCallback(
    (action: 'outline' | 'summary') => {
      const promptMap = {
        outline: `Сделай структурированный конспект по теме «${activeNote.title}»`,
        summary: `Сделай краткую выжимку заметки «${activeNote.title}»`,
      };
      setPendingAIPrompt(promptMap[action]);
      setAiOpen(true);
    },
    [activeNote.title]
  );

  const handleCopyNotionLink = useCallback(async () => {
    const url = await encodeNoteToReadUrl(activeNote, profile.name, themeId);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback copy
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setLinkCopiedToast(true);
    window.setTimeout(() => setLinkCopiedToast(false), 2600);
  }, [activeNote, profile.name, themeId]);

  // Notion-style Read-Only public view when opening #read=... URL
  if (readOnlyDoc) {
    return (
      <ReadOnlyNoteView
        note={readOnlyDoc.note}
        authorName={readOnlyDoc.authorName}
        theme={activeTheme}
        onSaveCopy={() => {
          setNotes((prev) => [readOnlyDoc.note, ...prev]);
          setActiveNoteId(readOnlyDoc.note.id);
          if (readOnlyDoc.themeId && ART_THEMES[readOnlyDoc.themeId]) {
            setThemeId(readOnlyDoc.themeId);
          }
          setProfile((p) => (p.onboarded ? p : { ...p, name: p.name || 'Гость', onboarded: true }));
          setViewMode('editor');
          window.history.replaceState(null, '', window.location.pathname);
          setReadOnlyDoc(null);
        }}
        onExitReader={() => {
          window.history.replaceState(null, '', window.location.pathname);
          setReadOnlyDoc(null);
        }}
      />
    );
  }

  return (
    <div className="atelier-shell">
      <div className="atelier-backdrop">
        <ArtCanvas themeId={themeId} variant="backdrop" />
      </div>
      <div className="atelier-grain" />

      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        profile={profile}
        notes={notes}
        activeNoteId={activeNote.id}
        viewMode={viewMode}
        theme={activeTheme}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        onCreateNote={() => handleCreateNote('Новая заметка', true)}
        onDeleteNote={handleDeleteNote}
        onSwitchView={setViewMode}
        onOpenSearch={() => setCmdOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenAI={() => setAiOpen(true)}
      />

      <main className="main-stage">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Открыть меню"
            >
              <Menu size={17} />
            </button>
            <span style={{ fontSize: 18 }}>{activeNote.icon}</span>
            <span className="crumb-title">{activeNote.title || 'Без названия'}</span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setThemeModalOpen(true)}
              title="Темы и картины"
            >
              <Palette size={16} style={{ color: 'var(--accent)' }} />
              <span className="desktop-only">{activeTheme.name}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={handleCopyNotionLink}
              title="Скопировать ссылку для чтения (как в Notion)"
            >
              {linkCopiedToast ? <Check size={16} style={{ color: 'var(--accent)' }} /> : <Link2 size={16} />}
              <span className="desktop-only">
                {linkCopiedToast ? 'Скопировано' : 'Ссылка'}
              </span>
            </button>

            <button
              type="button"
              className="icon-btn primary"
              onClick={() => setAiOpen((o) => !o)}
              title="Помощник Ательер"
            >
              <Sparkles size={16} />
              <span className="desktop-only">Ательер</span>
            </button>
          </div>
        </header>

        <div className="stage-scroll">
          {viewMode === 'editor' && (
            <BlockEditor
              note={activeNote}
              allNotes={notes}
              activeTheme={activeTheme}
              profile={profile}
              showCover={showCover}
              onUpdateNote={handleUpdateNote}
              onSelectNote={(id) => {
                setActiveNoteId(id);
                setViewMode('editor');
              }}
              onCreateLinkedNote={(title, nav) => {
                const existing = notes.find(
                  (n) => n.title.trim().toLowerCase() === title.trim().toLowerCase()
                );
                if (!existing) handleCreateNote(title, nav);
                else if (nav) setActiveNoteId(existing.id);
              }}
              onOpenThemeModal={() => setThemeModalOpen(true)}
              onRunInlineAI={(act) => handleRunInlineAI(act)}
            />
          )}

          {viewMode === 'solar' && (
            <SolarSystemView
              notes={notes}
              activeNoteId={activeNote.id}
              theme={activeTheme}
              profileName={profile.name}
              onSelectNote={(id) => {
                setActiveNoteId(id);
                setViewMode('editor');
              }}
            />
          )}
        </div>

        {/* Clean 3-tab Mobile Bottom Bar */}
        <nav className="mobile-bottom-bar" aria-label="Навигация">
          <button
            type="button"
            className={`mobile-nav-btn ${viewMode === 'editor' ? 'active' : ''}`}
            onClick={() => setViewMode('editor')}
          >
            <BookOpen size={17} />
            <span>Заметки</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${viewMode === 'solar' ? 'active' : ''}`}
            onClick={() => setViewMode('solar')}
          >
            <Orbit size={17} />
            <span>Орбита</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${aiOpen ? 'active' : ''}`}
            onClick={() => setAiOpen(true)}
          >
            <Sparkles size={17} />
            <span>Ательер</span>
          </button>
        </nav>
      </main>

      {linkCopiedToast && (
        <div className="toast-pill">
          <Check size={15} style={{ color: 'var(--accent)' }} />
          <span>Ссылка скопирована — можно переслать для чтения</span>
        </div>
      )}

      <AIDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        currentNote={activeNote}
        allNotes={notes}
        onInsertMarkdownBlocks={handleInsertMarkdownBlocks}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        pendingPrompt={pendingAIPrompt}
        onConsumePendingPrompt={() => setPendingAIPrompt(null)}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        profile={profile}
        onUpdateProfile={(patch) => setProfile((p) => ({ ...p, ...patch }))}
        activeThemeId={themeId}
        onSelectTheme={setThemeId}
        showCover={showCover}
        onToggleCover={() => setShowCover((s) => !s)}
        onOpenThemes={() => setThemeModalOpen(true)}
      />

      <ThemeGalleryModal
        open={themeModalOpen}
        onClose={() => setThemeModalOpen(false)}
        activeThemeId={themeId}
        showCover={showCover}
        onSelectTheme={setThemeId}
        onToggleCover={() => setShowCover((s) => !s)}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        notes={notes}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        onCreateNote={() => handleCreateNote('Новая заметка', true)}
        onSwitchView={setViewMode}
        onSelectTheme={setThemeId}
        onOpenAI={() => setAiOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      <OnboardingModal
        open={hydrated && !profile.onboarded}
        onComplete={(patch) => setProfile((p) => ({ ...p, ...patch }))}
      />
    </div>
  );
}

export default App;
