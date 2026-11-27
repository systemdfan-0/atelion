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
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import type { NotePage, SparkItem, ThemeId, UserProfile, ViewMode } from './types';
import { ART_THEMES } from './themes/artThemes';
import { createStarterNotes, DEFAULT_PROFILE } from './lib/seedNotes';
import { createId, loadWorkspace, saveWorkspace, type WorkspaceState } from './lib/storage';
import { mergeBackupIntoWorkspace } from './lib/fileTransfer';
import { initModelBridge } from './lib/aiClient';
import { THEME_I18N, useStrings } from './lib/i18n';
import { getNoteDisplayTitle } from './lib/rag';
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
  const [notes, setNotes] = useState<NotePage[]>(() => createStarterNotes(DEFAULT_PROFILE.language));
  const [sparks, setSparks] = useState<SparkItem[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string>('note_start');
  const [themeId, setThemeId] = useState<ThemeId>('picasso');
  const [showCover, setShowCover] = useState(true);

  const [viewMode, setViewMode] = useState<ViewMode>('editor');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileFocus, setProfileFocus] = useState<'ai' | null>(null);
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

  const locale = profile.language || 'ru';
  const s = useStrings(locale);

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
        if (Array.isArray(saved.sparks)) {
          setSparks(saved.sparks);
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
        if (mounted && decoded) setReadOnlyDoc(decoded);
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

  useEffect(() => {
    if (!window.atelionDesktop) return;
    const unsub = window.atelionDesktop.onVaultExternalChange(({ filename, content }) => {
      const parsed = parseMarkdownToBlocks(content, filename.replace(/\.md$/, ''));
      setNotes((prev) => {
        const idMatch = filename.match(/--(note_[a-zA-Z0-9_-]+)\.md$/);
        if (idMatch && prev.some((n) => n.id === idMatch[1])) {
          return prev.map((n) =>
            n.id === idMatch[1]
              ? { ...n, title: parsed.title, blocks: parsed.blocks, updatedAt: Date.now() }
              : n
          );
        }
        const newNote: NotePage = {
          id: createId('note'),
          title: parsed.title,
          icon: '📜',
          parentId: null,
          tags: ['agent'],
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

  useEffect(() => {
    if (!hydratedRef.current) return;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace({
        profile,
        notes,
        sparks,
        activeNoteId,
        themeId,
        showCover,
      });
    }, 260);

    if (window.atelionDesktop) {
      window.clearTimeout(vaultSyncTimerRef.current);
      vaultSyncTimerRef.current = window.setTimeout(() => {
        window.atelionDesktop?.syncVaultNotes(notes.filter((n) => !n.trashed)).catch(() => undefined);
      }, 900);
    }

    return () => {
      window.clearTimeout(saveTimerRef.current);
      window.clearTimeout(vaultSyncTimerRef.current);
    };
  }, [profile, notes, sparks, activeNoteId, themeId, showCover]);

  const activeTheme = ART_THEMES[readOnlyDoc?.themeId ?? themeId] ?? ART_THEMES.picasso;
  useEffect(() => {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(activeTheme.cssVars)) {
      root.style.setProperty(k, v);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', activeTheme.cssVars['--theme-color']);
  }, [activeTheme]);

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

  // Экранная клавиатура: окно (adjustResize) заметно сжимается по высоте, а фокус — в поле ввода.
  useEffect(() => {
    let baseHeight = window.innerHeight;
    let baseWidth = window.innerWidth;
    const isEditable = (el: Element | null) =>
      !!el && el instanceof HTMLElement && el.matches('input, textarea, [contenteditable="true"], [contenteditable=""]');
    const update = () => {
      const h = window.visualViewport?.height ?? window.innerHeight;
      if (window.innerWidth !== baseWidth) {
        // Поворот экрана: начинаем отсчёт заново.
        baseWidth = window.innerWidth;
        baseHeight = window.innerHeight;
      }
      if (!isEditable(document.activeElement)) baseHeight = Math.max(baseHeight, window.innerHeight);
      baseHeight = Math.max(baseHeight, h);
      const open = isEditable(document.activeElement) && baseHeight - h > 150;
      document.documentElement.classList.toggle('keyboard-open', open);
    };
    const onFocusChange = () => window.setTimeout(update, 60);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    document.addEventListener('focusin', onFocusChange);
    document.addEventListener('focusout', onFocusChange);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      document.removeEventListener('focusin', onFocusChange);
      document.removeEventListener('focusout', onFocusChange);
      document.documentElement.classList.remove('keyboard-open');
    };
  }, []);

  // Системная «Назад» на Android: сначала закрывает верхнее окно/панель, потом
  // возвращает из Орбиты к заметкам, и только потом сворачивает приложение.
  const backStateRef = useRef({ cmdOpen, themeModalOpen, profileOpen, aiOpen, sidebarOpen, viewMode });
  backStateRef.current = { cmdOpen, themeModalOpen, profileOpen, aiOpen, sidebarOpen, viewMode };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapApp.addListener('backButton', () => {
      const st = backStateRef.current;
      // Окна внутри редактора (самопроверка, слэш-меню, [[ссылки]]) закрываются по Escape.
      if (document.querySelector('[data-back-escape]')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return;
      }
      if (st.cmdOpen) return setCmdOpen(false);
      if (st.themeModalOpen) return setThemeModalOpen(false);
      if (st.profileOpen) return setProfileOpen(false);
      if (st.aiOpen) return setAiOpen(false);
      if (st.sidebarOpen) return setSidebarOpen(false);
      if (st.viewMode === 'solar') return setViewMode('editor');
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body && active.matches('input, textarea, [contenteditable="true"]')) {
        active.blur();
        return;
      }
      void CapApp.minimizeApp();
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, []);

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  const handleUpdateNote = useCallback((noteId: string, patch: Partial<NotePage>) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, ...patch, updatedAt: Date.now() } : n))
    );
  }, []);

  const handleCreateNote = useCallback(
    (title = '', navigate = true, folder?: string) => {
      const now = Date.now();
      const created: NotePage = {
        id: createId('note'),
        title,
        icon: '📜',
        parentId: null,
        folder,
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

  const handleTrashNote = useCallback(
    (id: string) => {
      setNotes((prev) => {
        const activePool = prev.filter((n) => !n.trashed && n.id !== id);
        if (activePool.length === 0) return prev;
        const next = prev.map((n) => (n.id === id ? { ...n, trashed: true } : n));
        if (activeNoteId === id && activePool[0]) {
          setActiveNoteId(activePool[0].id);
        }
        return next;
      });
    },
    [activeNoteId]
  );

  const handleDeleteForever = useCallback(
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
            ? { ...n, blocks: [...n.blocks, ...parsed.blocks], updatedAt: Date.now() }
            : n
        )
      );
      setViewMode('editor');
    },
    [activeNote.id]
  );

  const handlePinToAiLayer = useCallback(
    (markdown: string) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === activeNote.id
            ? {
                ...n,
                aiLayer: { content: markdown, updatedAt: Date.now(), collapsed: false },
                updatedAt: Date.now(),
              }
            : n
        )
      );
      setViewMode('editor');
    },
    [activeNote.id]
  );

  const handleConvertSparksToNote = useCallback(() => {
    if (sparks.length === 0) return;
    const now = Date.now();
    const title = locale === 'en' ? 'Sparks Collection' : 'Сборник искр';
    const created: NotePage = {
      id: createId('note'),
      title,
      icon: '⚡',
      parentId: null,
      tags: [locale === 'en' ? 'sparks' : 'искры'],
      pinned: false,
      coverArt: themeId,
      createdAt: now,
      updatedAt: now,
      blocks: sparks.map((sp) => ({
        id: createId('blk'),
        type: 'bullet',
        content: sp.text,
      })),
    };
    setNotes((prev) => [created, ...prev]);
    setSparks([]);
    setActiveNoteId(created.id);
    setViewMode('editor');
  }, [sparks, locale, themeId]);

  const handleRunInlineAI = useCallback(
    (action: 'outline' | 'summary') => {
      const title = getNoteDisplayTitle(activeNote, locale);
      const cleanReal =
        title !== s.untitledNote &&
        title.toLowerCase() !== 'первая заметка' &&
        title.toLowerCase() !== 'first note';
      const prompt =
        action === 'summary'
          ? s.promptSummary
          : cleanReal
          ? `${s.promptOutlineSelected} «${title}»`
          : locale === 'en'
          ? 'Make study notes from my text'
          : 'Сделай конспект по моему тексту';
      setPendingAIPrompt(prompt);
      setAiOpen(true);
    },
    [activeNote, locale, s]
  );

  const handleCopyNotionLink = useCallback(async () => {
    const url = await encodeNoteToReadUrl(activeNote, profile.name, themeId);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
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

  const handleRestoreBackup = useCallback(
    (incoming: WorkspaceState, mode: 'replace' | 'merge') => {
      if (mode === 'replace') {
        setProfile(incoming.profile);
        setNotes(incoming.notes);
        setSparks(incoming.sparks);
        setActiveNoteId(incoming.activeNoteId);
        setThemeId(incoming.themeId);
        setShowCover(incoming.showCover);
        setViewMode('editor');
        return;
      }
      const merged = mergeBackupIntoWorkspace(
        { profile, notes, sparks, activeNoteId, themeId, showCover },
        incoming
      );
      setNotes(merged.notes);
      setSparks(merged.sparks);
    },
    [profile, notes, sparks, activeNoteId, themeId, showCover]
  );

  const handleImportMarkdownNotes = useCallback((importedNotes: NotePage[]) => {
    if (importedNotes.length === 0) return;
    setNotes((prev) => [...importedNotes, ...prev]);
    setActiveNoteId(importedNotes[0].id);
    setViewMode('editor');
  }, []);

  if (readOnlyDoc) {
    return (
      <ReadOnlyNoteView
        note={readOnlyDoc.note}
        authorName={readOnlyDoc.authorName}
        locale={locale}
        theme={activeTheme}
        onSaveCopy={() => {
          setNotes((prev) => [readOnlyDoc.note, ...prev]);
          setActiveNoteId(readOnlyDoc.note.id);
          if (readOnlyDoc.themeId && ART_THEMES[readOnlyDoc.themeId]) {
            setThemeId(readOnlyDoc.themeId);
          }
          setProfile((p) => (p.onboarded ? p : { ...p, name: p.name || 'Guest', onboarded: true }));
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

  const localizedThemeName = THEME_I18N[locale][activeTheme.id]?.name || activeTheme.name;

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
        locale={locale}
        notes={notes}
        sparks={sparks}
        activeNoteId={activeNote.id}
        viewMode={viewMode}
        theme={activeTheme}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        onCreateNote={(folder) => handleCreateNote('', true, folder)}
        onTrashNote={handleTrashNote}
        onAddSpark={(text) =>
          setSparks((prev) => [{ id: createId('spk'), text, createdAt: Date.now() }, ...prev])
        }
        onConvertSparksToNote={handleConvertSparksToNote}
        onDeleteSpark={(id) => setSparks((prev) => prev.filter((x) => x.id !== id))}
        onSwitchView={setViewMode}
        onOpenSearch={() => setCmdOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onOpenAI={() => setAiOpen(true)}
      />

      <main className="main-stage">
        <header className="topbar" hidden={viewMode === 'solar'}>
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menu"
            >
              <Menu size={17} />
            </button>
            <span style={{ fontSize: 18 }}>{activeNote.icon}</span>
            <span className="crumb-title">{getNoteDisplayTitle(activeNote, locale)}</span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setThemeModalOpen(true)}
              title={s.themesTitle}
            >
              <Palette size={16} style={{ color: 'var(--accent)' }} />
              <span className="desktop-only">{localizedThemeName}</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={handleCopyNotionLink}
              title={s.linkBtn}
            >
              {linkCopiedToast ? <Check size={16} style={{ color: 'var(--accent)' }} /> : <Link2 size={16} />}
              <span className="desktop-only">{linkCopiedToast ? s.copiedBtn : s.linkBtn}</span>
            </button>

          </div>
        </header>

        {viewMode === 'solar' && (
          <SolarSystemView
            notes={notes}
            activeNoteId={activeNote.id}
            theme={activeTheme}
            locale={locale}
            profileName={profile.name}
            onSelectNote={(id) => {
              setActiveNoteId(id);
              setViewMode('editor');
            }}
            onOpenSidebar={() => setSidebarOpen(true)}
          />
        )}

        <div className="stage-scroll" hidden={viewMode === 'solar'}>
          {viewMode === 'editor' && (
            <BlockEditor
              note={activeNote}
              allNotes={notes}
              activeTheme={activeTheme}
              profile={profile}
              locale={locale}
              showCover={showCover}
              onUpdateNote={handleUpdateNote}
              onDeleteForever={handleDeleteForever}
              onSelectNote={(id) => {
                setActiveNoteId(id);
                setViewMode('editor');
              }}
              onCreateLinkedNote={(title, nav) => {
                const existing = notes.find(
                  (n) => !n.trashed && n.title.trim().toLowerCase() === title.trim().toLowerCase()
                );
                if (!existing) handleCreateNote(title, nav);
                else if (nav) setActiveNoteId(existing.id);
              }}
              onOpenThemeModal={() => setThemeModalOpen(true)}
              onRunInlineAI={(act) => handleRunInlineAI(act)}
            />
          )}

        </div>

        <nav className="mobile-bottom-bar" aria-label="Navigation">
          <button
            type="button"
            className={`mobile-nav-btn ${viewMode === 'editor' ? 'active' : ''}`}
            onClick={() => setViewMode('editor')}
          >
            <BookOpen size={17} />
            <span>{s.notesTab}</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${viewMode === 'solar' ? 'active' : ''}`}
            onClick={() => setViewMode('solar')}
          >
            <Orbit size={17} />
            <span>{s.orbitTab}</span>
          </button>
          <button
            type="button"
            className={`mobile-nav-btn ${aiOpen ? 'active' : ''}`}
            onClick={() => setAiOpen(true)}
          >
            <Sparkles size={17} />
            <span>{s.atelierTab}</span>
          </button>
        </nav>
      </main>

      {linkCopiedToast && (
        <div className="toast-pill">
          <Check size={15} style={{ color: 'var(--accent)' }} />
          <span>{s.linkToast}</span>
        </div>
      )}

      <AIDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        locale={locale}
        currentNote={activeNote}
        allNotes={notes}
        onInsertMarkdownBlocks={handleInsertMarkdownBlocks}
        onPinToAiLayer={handlePinToAiLayer}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        pendingPrompt={pendingAIPrompt}
        onConsumePendingPrompt={() => setPendingAIPrompt(null)}
        onOpenAiSettings={() => {
          setProfileFocus('ai');
          setProfileOpen(true);
        }}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => {
          setProfileOpen(false);
          setProfileFocus(null);
        }}
        focusSection={profileFocus}
        profile={profile}
        locale={locale}
        onUpdateProfile={(patch) => setProfile((p) => ({ ...p, ...patch }))}
        activeThemeId={themeId}
        onSelectTheme={setThemeId}
        showCover={showCover}
        onToggleCover={() => setShowCover((s) => !s)}
        onOpenThemes={() => setThemeModalOpen(true)}
        workspace={{ profile, notes, sparks, activeNoteId, themeId, showCover }}
        onRestoreBackup={handleRestoreBackup}
        onImportMarkdownNotes={handleImportMarkdownNotes}
      />

      <ThemeGalleryModal
        open={themeModalOpen}
        onClose={() => setThemeModalOpen(false)}
        locale={locale}
        activeThemeId={themeId}
        showCover={showCover}
        onSelectTheme={setThemeId}
        onToggleCover={() => setShowCover((s) => !s)}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        locale={locale}
        notes={notes}
        onSelectNote={(id) => {
          setActiveNoteId(id);
          setViewMode('editor');
        }}
        onCreateNote={() => handleCreateNote('', true)}
        onSwitchView={setViewMode}
        onSelectTheme={setThemeId}
        onOpenAI={() => setAiOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      <OnboardingModal
        open={hydrated && !profile.onboarded}
        initialLocale={locale}
        onComplete={(patch) => {
          const nextLocale = patch.language || locale;
          setProfile((p) => ({ ...p, ...patch }));
          if (notes.length === 1 && notes[0].id === 'note_start') {
            setNotes((prev) =>
              prev.map((n) => ({
                ...n,
                title: nextLocale === 'en' ? 'First Note' : 'Первая заметка',
                folder: nextLocale === 'en' ? 'Inbox' : 'Входящие',
              }))
            );
          }
        }}
      />
    </div>
  );
}

export default App;
