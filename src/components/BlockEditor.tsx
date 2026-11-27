import React, { useCallback, useMemo, useState } from 'react';
import { Link2, Palette, Plus, Sparkles, Tag, X } from 'lucide-react';
import type { ArtTheme, Block, NotePage, UserProfile } from '../types';
import { createId } from '../lib/storage';
import { extractWikiLinks } from '../lib/rag';
import { ArtCanvas } from './ArtCanvas';
import { BlockItem } from './BlockItem';
import { SlashMenu, type SlashOption } from './SlashMenu';
import { WikiLinkPopup } from './WikiLinkPopup';

const EMOJI_CHOICES = ['🎨', '⚛️', '🪶', '🚀', '📜', '🌿', '🌌', '🧠', '🔥', '📚', '🎵', '💎'];

interface BlockEditorProps {
  note: NotePage;
  allNotes: NotePage[];
  activeTheme: ArtTheme;
  profile: UserProfile;
  showCover: boolean;
  onUpdateNote: (noteId: string, patch: Partial<NotePage>) => void;
  onSelectNote: (noteId: string) => void;
  onCreateLinkedNote: (title: string, navigate?: boolean) => void;
  onOpenThemeModal: () => void;
  onRunInlineAI: (action: 'outline' | 'summary', blockId: string) => void;
}

export const BlockEditor: React.FC<BlockEditorProps> = ({
  note,
  allNotes,
  activeTheme,
  profile,
  showCover,
  onUpdateNote,
  onSelectNote,
  onCreateLinkedNote,
  onOpenThemeModal,
  onRunInlineAI,
}) => {
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');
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
      if (other.id === note.id) return false;
      return extractWikiLinks(other).some((l) => l.toLowerCase() === titleLow);
    });
  }, [allNotes, note.id, note.title]);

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

  const handleOpenWikiNote = useCallback(
    (title: string) => {
      const existing = allNotes.find(
        (n) => n.title.trim().toLowerCase() === title.trim().toLowerCase()
      );
      if (existing) {
        onSelectNote(existing.id);
      } else {
        onCreateLinkedNote(title.trim(), true);
      }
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
          blocks: note.blocks.map((b) =>
            b.id === targetId ? { ...b, content: cleaned } : b
          ),
        });
        setSlashState(null);
        onRunInlineAI(opt.aiAction, targetId);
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
          };
          const copy = [...note.blocks];
          copy.splice(idx + 1, 0, created);
          onUpdateNote(note.id, { blocks: copy });
          setFocusedBlockId(created.id);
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
          if (opt.blockType === 'divider') {
            handleEnterAfter(targetId);
          } else {
            setFocusedBlockId(targetId);
          }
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
      if (createIfNew) {
        onCreateLinkedNote(title, false);
      }
      setWikiState(null);
      setFocusedBlockId(blk.id);
    },
    [wikiState, note.blocks, handleBlockChange, onCreateLinkedNote]
  );

  const useCustomBanner = profile.bannerStyle === 'custom' && Boolean(profile.bannerImage);

  return (
    <article className="note-sheet">
      {showCover && note.coverArt !== 'none' && (
        <div className="note-cover">
          {useCustomBanner ? (
            <img
              src={profile.bannerImage}
              alt="Обложка заметки"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <ArtCanvas themeId={activeTheme.id} variant="cover" />
          )}
          <button
            type="button"
            className="note-cover-badge"
            onClick={onOpenThemeModal}
            title="Сменить картину и тему"
          >
            <Palette size={13} />
            <span>{useCustomBanner ? 'Свой баннер' : activeTheme.name}</span>
          </button>
        </div>
      )}

      <div className="note-body">
        <div className="note-head-row">
          <button
            type="button"
            className="emoji-btn"
            title="Сменить иконку заметки"
            onClick={() => {
              const i = EMOJI_CHOICES.indexOf(note.icon);
              const next = EMOJI_CHOICES[(i + 1) % EMOJI_CHOICES.length];
              onUpdateNote(note.id, { icon: next });
            }}
          >
            {note.icon}
          </button>
          <textarea
            rows={1}
            className="note-title-input"
            value={note.title}
            placeholder="Название заметки…"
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
        </div>

        <div className="note-meta-bar">
          <Tag size={13} style={{ color: 'var(--ink-muted)' }} />
          {note.tags.map((tag) => (
            <span key={tag} className="tag-pill">
              #{tag}
              <button
                type="button"
                aria-label={`Удалить тег ${tag}`}
                onClick={() =>
                  onUpdateNote(note.id, {
                    tags: note.tags.filter((t) => t !== tag),
                  })
                }
              >
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            className="tag-add-input"
            placeholder="+ тег"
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
            onClick={() => onRunInlineAI('outline', note.blocks[note.blocks.length - 1]?.id)}
          >
            <Sparkles size={13} style={{ color: 'var(--accent)' }} />
            <span>Ательер: конспект</span>
          </button>
        </div>

        <div className="blocks-stack">
          {note.blocks.map((block) => (
            <BlockItem
              key={block.id}
              block={block}
              isFocused={focusedBlockId === block.id}
              onFocus={setFocusedBlockId}
              onBlur={() => {
                setTimeout(() => {
                  setFocusedBlockId((curr) => (curr === block.id ? null : curr));
                }, 120);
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

        <div style={{ marginTop: 18, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
            <span>Добавить блок</span>
          </button>
        </div>

        {backlinks.length > 0 && (
          <div
            style={{
              marginTop: 32,
              paddingTop: 18,
              borderTop: '1px solid var(--border-soft)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--ink-muted)',
                marginBottom: 10,
              }}
            >
              <Link2 size={14} /> Упоминается в заметках ({backlinks.length})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {backlinks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="icon-btn"
                  style={{ height: 34, fontSize: 13 }}
                  onClick={() => onSelectNote(b.id)}
                >
                  <span>{b.icon}</span>
                  <span>{b.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {slashState && (
        <SlashMenu
          query={slashState.query}
          position={{ top: slashState.rect.bottom + 6, left: slashState.rect.left }}
          onSelect={handleSelectSlash}
          onClose={() => setSlashState(null)}
        />
      )}

      {wikiState && (
        <WikiLinkPopup
          query={wikiState.query}
          notes={allNotes}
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
