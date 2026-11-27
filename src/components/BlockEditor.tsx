import React, { useCallback, useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronRightSquare,
  Code2,
  Download,
  FilePlus2,
  FolderInput,
  Heading1,
  Heading2,
  Link2,
  List,
  MessageSquareHeart,
  GraduationCap,
  MoreHorizontal,
  Palette,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { ArtTheme, Block, BlockType, Locale, NotePage, UserProfile } from '../types';
import { createId } from '../lib/storage';
import {
  computeSemanticRelatedNotes,
  extractWikiLinks,
  getNoteDisplayTitle,
} from '../lib/rag';
import { createEmptyTableRows, parseMarkdownToBlocks, tableToMarkdownLines } from '../lib/share';
import { exportTextFile } from '../lib/fileTransfer';
import { THEME_I18N, useStrings } from '../lib/i18n';
import { ArtCanvas } from './ArtCanvas';
import { BlockItem } from './BlockItem';
import { SlashMenu, type SlashOption } from './SlashMenu';
import { WikiLinkPopup } from './WikiLinkPopup';
import { SelfCheckModal } from './SelfCheckModal';
import { buildSelfCheckCards } from '../lib/selfCheck';
import { renderAIMarkdown } from './AIDrawer';

const EMOJI_CHOICES = ['🎨', '⚛️', '🪶', '🚀', '📜', '🌿', '🌌', '🧠', '🔥', '📚', '🎵', '💎'];

interface BlockEditorProps {
  note: NotePage;
  allNotes: NotePage[];
  activeTheme: ArtTheme;
  profile: UserProfile;
  locale: Locale;
  showCover: boolean;
  onUpdateNote: (noteId: string, patch: Partial<NotePage>) => void;
  onDeleteForever: (noteId: string) => void;
  onSelectNote: (noteId: string) => void;
  onCreateLinkedNote: (title: string, navigate?: boolean) => void;
  onOpenThemeModal: () => void;
  onRunInlineAI: (action: 'outline' | 'summary') => void;
}

export const BlockEditor: React.FC<BlockEditorProps> = ({
  note,
  allNotes,
  activeTheme,
  profile,
  locale,
  showCover,
  onUpdateNote,
  onDeleteForever,
  onSelectNote,
  onCreateLinkedNote,
  onOpenThemeModal,
  onRunInlineAI,
}) => {
  const s = useStrings(locale);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [selfCheckOpen, setSelfCheckOpen] = useState(false);
  const selfCheckCards = useMemo(
    () => buildSelfCheckCards(note.blocks, locale),
    [note.blocks, locale]
  );
  const [slashState, setSlashState] = useState<{
    blockId: string;
    rect: DOMRect;
    query: string;
    insertNew?: boolean;
  } | null>(null);
  const [wikiState, setWikiState] = useState<{
    blockId: string;
    rect: DOMRect;
    query: string;
  } | null>(null);

  const backlinks = useMemo(() => {
    const titleLow = note.title.trim().toLowerCase();
    if (!titleLow) return [];
    return allNotes.filter((other) => {
      if (other.id === note.id || other.trashed) return false;
      return extractWikiLinks(other).some((l) => l.toLowerCase() === titleLow);
    });
  }, [allNotes, note.id, note.title]);

  const semanticRelated = useMemo(
    () => computeSemanticRelatedNotes(note, allNotes, 3),
    [note, allNotes]
  );

  const handleBlockChange = useCallback(
    (blockId: string, patch: Partial<Block>) => {
      onUpdateNote(note.id, {
        blocks: note.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
      });
    },
    [note.id, note.blocks, onUpdateNote]
  );

  const handleEnterAfter = useCallback(
    (blockId: string) => {
      const idx = note.blocks.findIndex((b) => b.id === blockId);
      const curr = note.blocks[idx];
      const nextType =
        curr && (curr.type === 'bullet' || curr.type === 'todo') && curr.content.trim()
          ? curr.type
          : 'paragraph';
      const newBlock: Block = {
        id: createId('blk'),
        type: nextType,
        content: '',
        checked: nextType === 'todo' ? false : undefined,
      };
      const copy = [...note.blocks];
      copy.splice(idx + 1, 0, newBlock);
      onUpdateNote(note.id, { blocks: copy });
      setFocusedBlockId(newBlock.id);
      setSlashState(null);
      setWikiState(null);
    },
    [note.id, note.blocks, onUpdateNote]
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      if (note.blocks.length <= 1) {
        onUpdateNote(note.id, {
          blocks: [{ id: note.blocks[0].id, type: 'paragraph', content: '' }],
        });
        return;
      }
      const idx = note.blocks.findIndex((b) => b.id === blockId);
      const filtered = note.blocks.filter((b) => b.id !== blockId);
      onUpdateNote(note.id, { blocks: filtered });
      const prev = filtered[Math.max(0, idx - 1)];
      if (prev) setFocusedBlockId(prev.id);
    },
    [note.id, note.blocks, onUpdateNote]
  );

  const applyTemplate = (kind: 'lecture' | 'report' | 'tasks') => {
    const blocks: Block[] =
      kind === 'lecture'
        ? [
            { id: createId('blk'), type: 'h2', content: locale === 'en' ? 'Key Thesis' : 'Главная мысль' },
            { id: createId('blk'), type: 'callout', icon: '✨', content: '' },
            { id: createId('blk'), type: 'h2', content: locale === 'en' ? 'Details' : 'Разбор темы' },
            { id: createId('blk'), type: 'bullet', content: '' },
          ]
        : kind === 'report'
        ? [
            { id: createId('blk'), type: 'h2', content: locale === 'en' ? '1. Problem' : '1. Проблема и цель' },
            { id: createId('blk'), type: 'paragraph', content: '' },
            { id: createId('blk'), type: 'h2', content: locale === 'en' ? '2. Solution' : '2. Решение и факты' },
            { id: createId('blk'), type: 'bullet', content: '' },
            { id: createId('blk'), type: 'h2', content: locale === 'en' ? '3. Takeaways' : '3. Выводы' },
            { id: createId('blk'), type: 'quote', content: '' },
          ]
        : [
            { id: createId('blk'), type: 'todo', checked: false, content: '' },
            { id: createId('blk'), type: 'todo', checked: false, content: '' },
            { id: createId('blk'), type: 'todo', checked: false, content: '' },
          ];
    onUpdateNote(note.id, { blocks });
    setFocusedBlockId(blocks[1]?.id || blocks[0].id);
  };

  const handleOpenWikiNote = useCallback(
    (title: string) => {
      const existing = allNotes.find(
        (n) => !n.trashed && n.title.trim().toLowerCase() === title.trim().toLowerCase()
      );
      if (existing) onSelectNote(existing.id);
      else onCreateLinkedNote(title.trim(), true);
    },
    [allNotes, onSelectNote, onCreateLinkedNote]
  );

  const handleSelectSlash = useCallback(
    (opt: SlashOption) => {
      if (!slashState) return;
      const targetId = slashState.blockId;
      const targetBlock = note.blocks.find((b) => b.id === targetId);
      if (!targetBlock) return;
      const cleaned = targetBlock.content.replace(/(?:^|\s)\/[^\s]*$/, '').trim();

      if (opt.aiAction) {
        onUpdateNote(note.id, {
          blocks: note.blocks.map((b) => (b.id === targetId ? { ...b, content: cleaned } : b)),
        });
        setSlashState(null);
        onRunInlineAI(opt.aiAction);
        return;
      }

      if (opt.blockType) {
        if (slashState.insertNew) {
          const idx = note.blocks.findIndex((b) => b.id === targetId);
          const created: Block = {
            id: createId('blk'),
            type: opt.blockType,
            content: '',
            open: opt.blockType === 'toggle' ? true : undefined,
            checked: opt.blockType === 'todo' ? false : undefined,
            icon: opt.blockType === 'callout' ? '✨' : undefined,
            lang: opt.blockType === 'code' ? 'text' : undefined,
            rows: opt.blockType === 'table' ? createEmptyTableRows() : undefined,
          };
          const copy = [...note.blocks];
          copy.splice(idx + 1, 0, created);
          onUpdateNote(note.id, { blocks: copy });
          setFocusedBlockId(created.id);
        } else if (opt.blockType === 'table') {
          // Одним обновлением: блок → таблица 3×3 и пустой абзац после неё,
          // чтобы было куда продолжить писать.
          const idx = note.blocks.findIndex((b) => b.id === targetId);
          const copy = [...note.blocks];
          const after: Block = { id: createId('blk'), type: 'paragraph', content: '' };
          copy[idx] = { ...copy[idx], type: 'table', content: '', rows: createEmptyTableRows() };
          copy.splice(idx + 1, 0, after);
          if (cleaned) {
            // Текст, набранный до «/», остаётся абзацем над таблицей.
            copy.splice(idx, 0, { id: createId('blk'), type: targetBlock.type, content: cleaned });
          }
          onUpdateNote(note.id, { blocks: copy });
          setFocusedBlockId(null);
        } else {
          onUpdateNote(note.id, {
            blocks: note.blocks.map((b) =>
              b.id === targetId
                ? {
                    ...b,
                    type: opt.blockType!,
                    content: opt.blockType === 'divider' ? '' : cleaned,
                    open: opt.blockType === 'toggle' ? true : b.open,
                    checked: opt.blockType === 'todo' ? false : b.checked,
                    icon: opt.blockType === 'callout' ? b.icon ?? '✨' : b.icon,
                    lang: opt.blockType === 'code' ? b.lang ?? 'text' : b.lang,
                  }
                : b
            ),
          });
          if (opt.blockType === 'divider') handleEnterAfter(targetId);
          else setFocusedBlockId(targetId);
        }
      }
      setSlashState(null);
    },
    [slashState, note.id, note.blocks, onUpdateNote, onRunInlineAI, handleEnterAfter]
  );

  const insertWikiLinkText = useCallback(
    (title: string, createIfNew: boolean) => {
      if (!wikiState) return;
      const blk = note.blocks.find((b) => b.id === wikiState.blockId);
      if (!blk) return;
      const updated = blk.content.replace(/\[\[[^\]\n]*$/, `[[${title}]] `);
      handleBlockChange(blk.id, { content: updated });
      if (createIfNew) onCreateLinkedNote(title, false);
      setWikiState(null);
      setFocusedBlockId(blk.id);
    },
    [wikiState, note.blocks, handleBlockChange, onCreateLinkedNote]
  );

  const transformFocusedBlock = (type: BlockType) => {
    const id = focusedBlockId || note.blocks[note.blocks.length - 1]?.id;
    if (!id) return;
    handleBlockChange(id, {
      type,
      checked: type === 'todo' ? false : undefined,
      open: type === 'toggle' ? true : undefined,
      icon: type === 'callout' ? '✨' : undefined,
      lang: type === 'code' ? 'text' : undefined,
    });
    setFocusedBlockId(id);
  };

  const exportMarkdownFile = () => {
    const lines: string[] = [`# ${note.icon} ${note.title}`.trim(), ''];
    for (const b of note.blocks) {
      if (b.type === 'h1') lines.push(`# ${b.content}`);
      else if (b.type === 'h2') lines.push(`## ${b.content}`);
      else if (b.type === 'h3') lines.push(`### ${b.content}`);
      else if (b.type === 'todo') lines.push(`- [${b.checked ? 'x' : ' '}] ${b.content}`);
      else if (b.type === 'bullet') lines.push(`- ${b.content}`);
      else if (b.type === 'quote') lines.push(`> ${b.content}`);
      else if (b.type === 'code') lines.push(`\`\`\`${b.lang || ''}\n${b.content}\n\`\`\``);
      else if (b.type === 'divider') lines.push('---');
      else if (b.type === 'table') lines.push(...tableToMarkdownLines(b.rows ?? []));
      else lines.push(b.content);
      lines.push('');
    }
    const safeSlug =
      (note.title || 'note')
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '') || 'note';
    exportTextFile(`${safeSlug}.md`, lines.join('\n'), 'text/markdown;charset=utf-8').catch(
      () => undefined
    );
  };

  const useCustomBanner = profile.bannerStyle === 'custom' && Boolean(profile.bannerImage);
  const localizedThemeName = THEME_I18N[locale][activeTheme.id]?.name || activeTheme.name;
  const isEmptyNote =
    note.blocks.length === 1 && note.blocks[0].type === 'paragraph' && !note.blocks[0].content.trim();

  return (
    <article className="note-sheet">
      {showCover && note.coverArt !== 'none' && (
        <div className="note-cover">
          {useCustomBanner ? (
            <img
              src={profile.bannerImage}
              alt="Cover"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <ArtCanvas themeId={activeTheme.id} variant="cover" />
          )}
          <button
            type="button"
            className="note-cover-badge"
            onClick={onOpenThemeModal}
            title={s.themesTitle}
          >
            <Palette size={13} />
            <span>{useCustomBanner ? s.customBanner : localizedThemeName}</span>
          </button>
        </div>
      )}

      <div className="note-body">
        {note.trashed && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 14,
              background: 'rgba(196, 62, 51, 0.1)',
              border: '1px solid rgba(196, 62, 51, 0.25)',
              marginBottom: 16,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              {locale === 'en' ? 'This note is in Trash' : 'Заметка находится в корзине'}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 32, fontSize: 12.5 }}
                onClick={() => onUpdateNote(note.id, { trashed: false })}
              >
                <RotateCcw size={13} /> {s.restoreNote}
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 32, fontSize: 12.5, color: '#b8372d' }}
                onClick={() => onDeleteForever(note.id)}
              >
                <Trash2 size={13} /> {s.deleteForever}
              </button>
            </div>
          </div>
        )}

        <div className="note-head-row">
          <button
            type="button"
            className="emoji-btn"
            onClick={() => {
              const i = EMOJI_CHOICES.indexOf(note.icon);
              onUpdateNote(note.id, { icon: EMOJI_CHOICES[(i + 1) % EMOJI_CHOICES.length] });
            }}
          >
            {note.icon}
          </button>
          <textarea
            rows={1}
            className="note-title-input"
            value={note.title}
            placeholder={s.titlePlaceholder}
            ref={(el) => {
              if (el) {
                el.style.height = 'auto';
                el.style.height = `${el.scrollHeight}px`;
              }
            }}
            onChange={(e) => {
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              onUpdateNote(note.id, { title: e.target.value.replace(/\n/g, '') });
            }}
          />

          {/* Subtle Note ⋯ Actions Menu */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="icon-btn ghost"
              style={{ width: 34, height: 34, padding: 0 }}
              onClick={() => setMenuOpen((v) => !v)}
              title={s.moreActions}
            >
              <MoreHorizontal size={17} />
            </button>
            {menuOpen && (
              <div
                className="floating-menu"
                style={{ position: 'absolute', top: 40, right: 0, width: 225, zIndex: 55 }}
                onMouseLeave={() => setMenuOpen(false)}
              >
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    onUpdateNote(note.id, { pinned: !note.pinned });
                    setMenuOpen(false);
                  }}
                >
                  <Pin size={14} /> <span>{note.pinned ? s.unpinNote : s.pinNote}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    const next = window.prompt(s.newFolderPrompt, note.folder || '');
                    if (next !== null) onUpdateNote(note.id, { folder: next.trim() || undefined });
                    setMenuOpen(false);
                  }}
                >
                  <FolderInput size={14} /> <span>{s.moveToFolder}</span>
                </button>
                {selfCheckCards.length > 0 && (
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setSelfCheckOpen(true);
                    }}
                  >
                    <GraduationCap size={14} />{' '}
                    <span>
                      {s.selfCheckMenu} · {selfCheckCards.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    exportMarkdownFile();
                    setMenuOpen(false);
                  }}
                >
                  <Download size={14} /> <span>{s.exportMd}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    setTimeout(() => window.print(), 80);
                  }}
                >
                  <Printer size={14} /> <span>{s.printPdf}</span>
                </button>
                <button
                  type="button"
                  className="menu-item"
                  style={{ color: '#c43e33' }}
                  onClick={() => {
                    onUpdateNote(note.id, { trashed: true });
                    setMenuOpen(false);
                  }}
                >
                  <Trash2 size={14} /> <span>{s.moveToTrash}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="note-meta-bar">
          {note.folder && (
            <span className="tag-pill" style={{ background: 'var(--surface-hover)', color: 'var(--ink-secondary)' }}>
              📁 {note.folder}
            </span>
          )}
          <Tag size={13} style={{ color: 'var(--ink-muted)' }} />
          {note.tags.map((tag) => (
            <span key={tag} className="tag-pill">
              #{tag}
              <button
                type="button"
                onClick={() =>
                  onUpdateNote(note.id, { tags: note.tags.filter((t) => t !== tag) })
                }
              >
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            className="tag-add-input"
            placeholder={s.addTagPlaceholder}
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && tagInput.trim()) {
                e.preventDefault();
                const clean = tagInput.trim().replace(/^#/, '').toLowerCase();
                if (clean && !note.tags.includes(clean)) {
                  onUpdateNote(note.id, { tags: [...note.tags, clean] });
                }
                setTagInput('');
              }
            }}
          />
          <button
            type="button"
            className="icon-btn ghost"
            style={{ marginLeft: 'auto', height: 28, fontSize: 12, padding: '0 10px' }}
            onClick={() => onRunInlineAI('outline')}
          >
            <Sparkles size={13} style={{ color: 'var(--accent)' }} />
            <span>{s.atelierSummarize}</span>
          </button>
        </div>

        {/* MindCorpus Dual-Layer: Separate AI Margin Layer above sovereign user draft */}
        {note.aiLayer && (
          <div className="ai-margin-card">
            <div className="ai-margin-head">
              <button
                type="button"
                className="icon-btn ghost"
                style={{ height: 28, padding: '0 6px', fontSize: 12.5, fontWeight: 700, color: 'var(--accent)' }}
                onClick={() =>
                  onUpdateNote(note.id, {
                    aiLayer: { ...note.aiLayer!, collapsed: !note.aiLayer!.collapsed },
                  })
                }
              >
                {note.aiLayer.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                <Sparkles size={13} />
                <span>{s.aiLayerTitle}</span>
              </button>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn ghost"
                  style={{ height: 26, fontSize: 11.5, padding: '0 8px' }}
                  onClick={() => {
                    const parsed = parseMarkdownToBlocks(note.aiLayer!.content);
                    onUpdateNote(note.id, { blocks: [...note.blocks, ...parsed.blocks] });
                  }}
                >
                  <FilePlus2 size={12} /> {s.aiLayerApply}
                </button>
                <button
                  type="button"
                  className="icon-btn ghost"
                  style={{ height: 26, fontSize: 11.5, padding: '0 6px' }}
                  onClick={() => onUpdateNote(note.id, { aiLayer: undefined })}
                >
                  <X size={12} /> {s.aiLayerClear}
                </button>
              </div>
            </div>
            {!note.aiLayer.collapsed && (
              <div style={{ fontSize: 13.5, lineHeight: 1.55, marginTop: 8 }}>
                {renderAIMarkdown(note.aiLayer.content)}
              </div>
            )}
          </div>
        )}

        <div className="blocks-stack">
          {note.blocks.map((block) => (
            <BlockItem
              key={block.id}
              block={block}
              locale={locale}
              isFocused={focusedBlockId === block.id}
              onFocus={setFocusedBlockId}
              onBlur={() => {
                setTimeout(() => {
                  setFocusedBlockId((curr) => (curr === block.id ? null : curr));
                }, 140);
              }}
              onChange={handleBlockChange}
              onEnterAfter={handleEnterAfter}
              onDelete={handleDeleteBlock}
              onOpenSlash={(id, rect, query) =>
                setSlashState({ blockId: id, rect, query, insertNew: false })
              }
              onCloseSlash={() => setSlashState(null)}
              onOpenWiki={(id, rect, query) => setWikiState({ blockId: id, rect, query })}
              onCloseWiki={() => setWikiState(null)}
              onOpenWikiNote={handleOpenWikiNote}
              onAddBelow={(id, rect) =>
                setSlashState({ blockId: id, rect, query: '', insertNew: true })
              }
            />
          ))}
        </div>

        {/* Quiet empty-note quick templates */}
        {isEmptyNote && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{s.starterHint}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="icon-btn" style={{ height: 32, fontSize: 12.5 }} onClick={() => applyTemplate('lecture')}>
                📚 {s.tplLecture}
              </button>
              <button type="button" className="icon-btn" style={{ height: 32, fontSize: 12.5 }} onClick={() => applyTemplate('report')}>
                📜 {s.tplReport}
              </button>
              <button type="button" className="icon-btn" style={{ height: 32, fontSize: 12.5 }} onClick={() => applyTemplate('tasks')}>
                ☑️ {s.tplTasks}
              </button>
            </div>
          </div>
        )}

        <div style={{ marginTop: 16 }}>
          <button
            type="button"
            className="icon-btn ghost"
            style={{ fontSize: 13 }}
            onClick={() => {
              const last = note.blocks[note.blocks.length - 1];
              if (last) handleEnterAfter(last.id);
            }}
          >
            <Plus size={15} />
            <span>{s.addBlock}</span>
          </button>
        </div>

        {/* Backlinks + Automatic Semantic Resonance */}
        {(backlinks.length > 0 || semanticRelated.length > 0) && (
          <div
            style={{
              marginTop: 28,
              paddingTop: 16,
              borderTop: '1px solid var(--border-soft)',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {backlinks.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)', marginBottom: 8 }}>
                  <Link2 size={13} /> {s.backlinksHeading} ({backlinks.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {backlinks.map((b) => (
                    <button key={b.id} type="button" className="icon-btn" style={{ height: 32, fontSize: 12.5 }} onClick={() => onSelectNote(b.id)}>
                      <span>{b.icon}</span>
                      <span>{getNoteDisplayTitle(b, locale)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {semanticRelated.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--ink-muted)', marginBottom: 8 }}>
                  <Sparkles size={13} style={{ color: 'var(--accent)' }} /> {s.semanticHeading} · {s.semanticHint}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {semanticRelated.map((rel) => (
                    <button
                      key={rel.note.id}
                      type="button"
                      className="icon-btn"
                      style={{ height: 32, fontSize: 12.5 }}
                      onClick={() => onSelectNote(rel.note.id)}
                    >
                      <span>{rel.note.icon}</span>
                      <span>{getNoteDisplayTitle(rel.note, locale)}</span>
                      <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 700 }}>
                        {Math.round(rel.similarity * 100)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Mobile & Desktop Formatting Strip above keyboard */}
      {focusedBlockId && (
        <div
          className="format-strip"
          onMouseDown={(e) => e.preventDefault()}
        >
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('h1')} title="H1">
            <Heading1 size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('h2')} title="H2">
            <Heading2 size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('todo')} title="Todo">
            <CheckSquare size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('bullet')} title="Bullet">
            <List size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('callout')} title="Callout">
            <MessageSquareHeart size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('toggle')} title="Toggle">
            <ChevronRightSquare size={15} />
          </button>
          <button type="button" className="fmt-btn" onClick={() => transformFocusedBlock('code')} title="Code">
            <Code2 size={15} />
          </button>
          <button
            type="button"
            className="fmt-btn accent"
            onClick={() => onRunInlineAI('outline')}
          >
            <Sparkles size={14} />
          </button>
        </div>
      )}

      <SelfCheckModal
        open={selfCheckOpen}
        onClose={() => setSelfCheckOpen(false)}
        locale={locale}
        noteTitle={getNoteDisplayTitle(note, locale)}
        cards={selfCheckCards}
      />

      {slashState && (
        <SlashMenu
          locale={locale}
          query={slashState.query}
          position={{ top: slashState.rect.bottom + 6, left: slashState.rect.left }}
          onSelect={handleSelectSlash}
          onClose={() => setSlashState(null)}
        />
      )}

      {wikiState && (
        <WikiLinkPopup
          query={wikiState.query}
          notes={allNotes.filter((n) => !n.trashed)}
          currentNoteId={note.id}
          position={{ top: wikiState.rect.bottom + 6, left: wikiState.rect.left }}
          onSelectNote={(title) => insertWikiLinkText(title, false)}
          onCreateNote={(title) => insertWikiLinkText(title, true)}
          onClose={() => setWikiState(null)}
        />
      )}
    </article>
  );
};
