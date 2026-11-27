import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { NotePage, SparkItem, ThemeId, UserProfile } from '../types';
import { ART_THEMES } from '../themes/artThemes';
import { DEFAULT_PROFILE } from './seedNotes';
import { parseMarkdownToBlocks } from './share';
import { createId, type WorkspaceState } from './storage';

export interface AtelionBackupFileV1 {
  formatVersion: 1;
  exportedAt: string;
  workspace: WorkspaceState;
}

export function formatLocalDateStamp(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface AtelierFilesNativePlugin {
  saveTextFile(opts: { filename: string; mimeType: string; data: string }): Promise<{ saved: boolean; uri?: string }>;
}

const AtelierFiles = Capacitor.isNativePlatform()
  ? registerPlugin<AtelierFilesNativePlugin>('AtelierFiles')
  : null;

/** Чем закончилось сохранение: файл записан, отправлен через «Поделиться» или пользователь отменил. */
export type ExportResult = 'saved' | 'shared' | 'cancelled';

function safeFileName(filename: string): string {
  return filename.replace(/[\\/:*?"<>|]+/g, '-');
}

/**
 * Сохраняет текстовый файл.
 * - В браузере и Electron — обычное скачивание.
 * - На Android `via: 'save'` открывает системный диалог «Сохранить как»,
 *   `via: 'share'` — меню «Поделиться» (Telegram, Диск…).
 */
export async function exportTextFile(
  filename: string,
  content: string,
  mimeType = 'application/octet-stream',
  via: 'save' | 'share' = 'save'
): Promise<ExportResult> {
  if (Capacitor.isNativePlatform()) {
    const safeName = safeFileName(filename);
    const bareMime = mimeType.split(';')[0].trim() || 'application/octet-stream';
    if (via === 'save' && AtelierFiles) {
      const res = await AtelierFiles.saveTextFile({ filename: safeName, mimeType: bareMime, data: content });
      return res.saved ? 'saved' : 'cancelled';
    }
    await Filesystem.writeFile({
      path: safeName,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    const { uri } = await Filesystem.getUri({
      path: safeName,
      directory: Directory.Cache,
    });
    try {
      const res = await Share.share({
        title: safeName,
        url: uri,
        dialogTitle: safeName,
      });
      // Share не сообщает, дошёл ли файл; activityType пуст, если меню закрыли.
      return res?.activityType ? 'shared' : 'cancelled';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) return 'cancelled';
      throw err;
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'saved';
}

export function buildBackupPayload(workspace: WorkspaceState): AtelionBackupFileV1 {
  return {
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    workspace: {
      profile: { ...workspace.profile },
      notes: workspace.notes.map((n) => ({
        ...n,
        tags: [...n.tags],
        blocks: n.blocks.map((b) => ({
          ...b,
          rows: b.rows ? b.rows.map((r) => [...r]) : undefined,
        })),
      })),
      sparks: workspace.sparks.map((s) => ({ ...s })),
      activeNoteId: workspace.activeNoteId,
      themeId: workspace.themeId,
      showCover: workspace.showCover,
    },
  };
}

function isValidNoteShape(raw: unknown): raw is NotePage {
  if (!raw || typeof raw !== 'object') return false;
  const n = raw as Record<string, unknown>;
  if (typeof n.id !== 'string' || !n.id.trim()) return false;
  if (typeof n.title !== 'string') return false;
  if (!Array.isArray(n.blocks)) return false;
  for (const b of n.blocks) {
    if (!b || typeof b !== 'object') return false;
    const blk = b as Record<string, unknown>;
    if (typeof blk.id !== 'string' || typeof blk.type !== 'string' || typeof blk.content !== 'string') {
      return false;
    }
  }
  return true;
}

export function parseAndValidateBackup(
  rawJson: string,
  locale: 'ru' | 'en'
): { ok: true; data: AtelionBackupFileV1 } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error:
        locale === 'en'
          ? 'Invalid JSON file. Please choose a valid .atelion.json backup.'
          : 'Файл повреждён или не является JSON. Выбери корректную копию .atelion.json.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error:
        locale === 'en'
          ? 'Backup root must be a JSON object.'
          : 'Неверная структура файла резервной копии.',
    };
  }

  const root = parsed as Record<string, unknown>;
  if (root.formatVersion !== 1) {
    return {
      ok: false,
      error:
        locale === 'en'
          ? `Unsupported backup formatVersion (${String(root.formatVersion ?? 'missing')}). Expected version 1.`
          : `Неподдерживаемая версия копии (formatVersion: ${String(root.formatVersion ?? 'нет')}). Ожидается 1.`,
    };
  }

  const ws = root.workspace as Record<string, unknown> | undefined;
  if (!ws || typeof ws !== 'object' || !Array.isArray(ws.notes) || ws.notes.length === 0) {
    return {
      ok: false,
      error:
        locale === 'en'
          ? 'Backup file contains no valid notes array.'
          : 'В файле резервной копии отсутствует список заметок.',
    };
  }

  if (!ws.notes.every(isValidNoteShape)) {
    return {
      ok: false,
      error:
        locale === 'en'
          ? 'Some notes in the backup file have a corrupted block structure.'
          : 'Часть заметок в копии имеет повреждённую структуру блоков.',
    };
  }

  const rawProfile =
    ws.profile && typeof ws.profile === 'object'
      ? (ws.profile as Partial<UserProfile>)
      : {};
  const mergedProfile: UserProfile = {
    ...DEFAULT_PROFILE,
    ...rawProfile,
    name: typeof rawProfile.name === 'string' && rawProfile.name.trim() ? rawProfile.name : DEFAULT_PROFILE.name,
    onboarded: typeof rawProfile.onboarded === 'boolean' ? rawProfile.onboarded : true,
  };

  const rawSparks = Array.isArray(ws.sparks) ? ws.sparks : [];
  const validSparks: SparkItem[] = rawSparks
    .filter(
      (sp): sp is SparkItem =>
        Boolean(sp && typeof sp === 'object' && typeof (sp as SparkItem).id === 'string' && typeof (sp as SparkItem).text === 'string')
    )
    .map((sp) => ({
      id: sp.id,
      text: sp.text,
      createdAt: typeof sp.createdAt === 'number' ? sp.createdAt : Date.now(),
    }));

  const notes = (ws.notes as NotePage[]).map((n) => ({
    ...n,
    icon: typeof n.icon === 'string' && n.icon ? n.icon : '📜',
    parentId: typeof n.parentId === 'string' ? n.parentId : null,
    tags: Array.isArray(n.tags) ? n.tags.filter((t): t is string => typeof t === 'string') : [],
    pinned: Boolean(n.pinned),
    // Сохраняем поле как есть, чтобы «экспорт → Заменить всё» давал ту же базу.
    ...(typeof n.trashed === 'boolean' ? { trashed: n.trashed } : { trashed: undefined }),
    createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
    updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now(),
  }));

  const themeId: ThemeId =
    typeof ws.themeId === 'string' && ART_THEMES[ws.themeId as ThemeId]
      ? (ws.themeId as ThemeId)
      : 'picasso';

  const activeNoteId =
    typeof ws.activeNoteId === 'string' && notes.some((n) => n.id === ws.activeNoteId)
      ? ws.activeNoteId
      : notes[0].id;

  return {
    ok: true,
    data: {
      formatVersion: 1,
      exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : new Date().toISOString(),
      workspace: {
        profile: mergedProfile,
        notes,
        sparks: validSparks,
        activeNoteId,
        themeId,
        showCover: typeof ws.showCover === 'boolean' ? ws.showCover : true,
      },
    },
  };
}

export function mergeBackupIntoWorkspace(
  current: WorkspaceState,
  incoming: WorkspaceState
): WorkspaceState {
  const usedNoteIds = new Set(current.notes.map((n) => n.id));
  const usedBlockIds = new Set(
    current.notes.flatMap((n) => n.blocks.map((b) => b.id))
  );
  const noteIdRemap = new Map<string, string>();

  for (const n of incoming.notes) {
    if (usedNoteIds.has(n.id)) {
      const fresh = createId('note');
      noteIdRemap.set(n.id, fresh);
      usedNoteIds.add(fresh);
    } else {
      usedNoteIds.add(n.id);
    }
  }

  const appendedNotes: NotePage[] = incoming.notes.map((n) => {
    const nextId = noteIdRemap.get(n.id) ?? n.id;
    const nextParent =
      n.parentId && noteIdRemap.has(n.parentId) ? noteIdRemap.get(n.parentId)! : n.parentId;
    const nextBlocks = n.blocks.map((b) => {
      let bid = b.id;
      if (usedBlockIds.has(bid)) {
        bid = createId('blk');
      }
      usedBlockIds.add(bid);
      return {
        ...b,
        id: bid,
        rows: b.rows ? b.rows.map((r) => [...r]) : undefined,
      };
    });
    return {
      ...n,
      id: nextId,
      parentId: nextParent,
      tags: [...n.tags],
      blocks: nextBlocks,
    };
  });

  const usedSparkIds = new Set(current.sparks.map((s) => s.id));
  const appendedSparks: SparkItem[] = incoming.sparks.map((sp) => {
    let sid = sp.id;
    if (usedSparkIds.has(sid)) {
      sid = createId('spk');
    }
    usedSparkIds.add(sid);
    return { ...sp, id: sid };
  });

  return {
    ...current,
    notes: [...current.notes, ...appendedNotes],
    sparks: [...current.sparks, ...appendedSparks],
  };
}

export async function parseMarkdownFilesToNotes(
  files: FileList | File[],
  themeId: ThemeId
): Promise<NotePage[]> {
  // Пикер на Android открыт без фильтра, поэтому отсекаем явно не текстовые файлы.
  const list = Array.from(files).filter(
    (f) => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/')
  );
  const out: NotePage[] = [];
  const now = Date.now();

  for (let idx = 0; idx < list.length; idx++) {
    const file = list[idx];
    const text = await file.text();
    const stem = file.name.replace(/\.(md|markdown|txt)$/i, '').trim() || 'Заметка';
    const parsed = parseMarkdownToBlocks(text, stem);
    out.push({
      id: createId('note'),
      title: parsed.title,
      icon: '📜',
      parentId: null,
      tags: [],
      pinned: false,
      coverArt: themeId,
      blocks: parsed.blocks,
      createdAt: now + idx,
      updatedAt: now + idx,
    });
  }
  return out;
}
