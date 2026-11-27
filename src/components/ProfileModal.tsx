import React, { useEffect, useState } from 'react';
import {
  Check,
  FolderOpen,
  Image as ImageIcon,
  Plug,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { ThemeId, UserProfile } from '../types';
import { THEME_LIST } from '../themes/artThemes';
import { ArtCanvas } from './ArtCanvas';

const AVATAR_EMOJIS = ['🪶', '🎨', '🦊', '🌿', '🌌', '🧠', '⚡', '☕', '🦉', '🌊'];

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  activeThemeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  showCover: boolean;
  onToggleCover: () => void;
  onOpenThemes: () => void;
}

async function resizeImageToDataUrl(file: File, maxW: number, maxH: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.82);
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  onClose,
  profile,
  onUpdateProfile,
  activeThemeId,
  onSelectTheme,
  showCover,
  onToggleCover,
  onOpenThemes,
}) => {
  const [vaultDir, setVaultDir] = useState('');
  const [bindStatus, setBindStatus] = useState('');

  useEffect(() => {
    if (!open) return;
    if (window.atelionDesktop) {
      window.atelionDesktop.getVaultInfo().then((info) => setVaultDir(info.vaultDir));
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isDesktop = Boolean(window.atelionDesktop);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Профиль и настройки Ателион"
        style={{ padding: 0, overflow: 'hidden', width: 'min(620px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Profile Banner Preview */}
        <div style={{ position: 'relative', height: 128, borderBottom: '1px solid var(--border-soft)' }}>
          {profile.bannerStyle === 'custom' && profile.bannerImage ? (
            <img
              src={profile.bannerImage}
              alt="Баннер профиля"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : profile.bannerStyle === 'minimal' ? (
            <div
              style={{
                width: '100%',
                height: '100%',
                background: 'linear-gradient(125deg, var(--accent-soft), var(--surface-primary))',
              }}
            />
          ) : (
            <ArtCanvas
              themeId={
                profile.bannerStyle === 'custom' ? activeThemeId : profile.bannerStyle
              }
              variant="cover"
            />
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            style={{ position: 'absolute', top: 12, right: 12, width: 34, height: 34, padding: 0 }}
            aria-label="Закрыть"
          >
            <X size={16} />
          </button>

          <div
            style={{
              position: 'absolute',
              left: 22,
              bottom: -24,
              width: 64,
              height: 64,
              borderRadius: 20,
              background: 'var(--surface-elevated)',
              border: '3px solid var(--surface-elevated)',
              boxShadow: 'var(--shadow-ambient)',
              display: 'grid',
              placeItems: 'center',
              fontSize: 30,
              overflow: 'hidden',
            }}
          >
            {profile.avatarImage ? (
              <img
                src={profile.avatarImage}
                alt="Аватар"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              profile.avatarEmoji
            )}
          </div>
        </div>

        <div style={{ padding: '34px 24px 24px', overflowY: 'auto', maxHeight: 'calc(88dvh - 130px)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <User size={18} style={{ color: 'var(--accent)' }} />
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26 }}>
              Профиль и оформление
            </h3>
          </div>

          {/* Identity Fields */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 14 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>Имя профиля</span>
              <input
                value={profile.name}
                onChange={(e) => onUpdateProfile({ name: e.target.value })}
                placeholder="Твоё имя"
                style={{
                  padding: '8px 11px',
                  borderRadius: 11,
                  border: '1px solid var(--border-soft)',
                  background: 'var(--surface-primary)',
                  fontSize: 13.5,
                }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>Почта (необязательно)</span>
              <input
                type="email"
                value={profile.email ?? ''}
                onChange={(e) => onUpdateProfile({ email: e.target.value })}
                placeholder="Не указана"
                style={{
                  padding: '8px 11px',
                  borderRadius: 11,
                  border: '1px solid var(--border-soft)',
                  background: 'var(--surface-primary)',
                  fontSize: 13.5,
                }}
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 16 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>Статус или описание</span>
            <input
              value={profile.bio ?? ''}
              onChange={(e) => onUpdateProfile({ bio: e.target.value })}
              placeholder="Например: Конспекты по матану и пет-проекты"
              style={{
                padding: '8px 11px',
                borderRadius: 11,
                border: '1px solid var(--border-soft)',
                background: 'var(--surface-primary)',
                fontSize: 13.5,
              }}
            />
          </label>

          {/* Avatar picker */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
              Аватар
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {AVATAR_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => onUpdateProfile({ avatarEmoji: em, avatarImage: undefined })}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    border: '1px solid',
                    borderColor:
                      !profile.avatarImage && profile.avatarEmoji === em
                        ? 'var(--accent)'
                        : 'var(--border-soft)',
                    background:
                      !profile.avatarImage && profile.avatarEmoji === em
                        ? 'var(--accent-soft)'
                        : 'var(--surface-primary)',
                    fontSize: 17,
                  }}
                >
                  {em}
                </button>
              ))}
              <label className="icon-btn" style={{ height: 34, fontSize: 12.5, cursor: 'pointer' }}>
                <ImageIcon size={14} />
                <span>Фото</span>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await resizeImageToDataUrl(f, 256, 256);
                    if (dataUrl) onUpdateProfile({ avatarImage: dataUrl });
                  }}
                />
              </label>
            </div>
          </div>

          {/* Banner Customizer */}
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 8 }}>
              Баннер профиля и страниц
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {THEME_LIST.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onUpdateProfile({ bannerStyle: t.id });
                    onSelectTheme(t.id);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 10px',
                    borderRadius: 11,
                    border: '1px solid',
                    borderColor:
                      profile.bannerStyle === t.id ? 'var(--accent)' : 'var(--border-soft)',
                    background:
                      profile.bannerStyle === t.id ? 'var(--accent-soft)' : 'var(--surface-primary)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 99,
                      background: `linear-gradient(135deg, ${t.palettePreview[0]}, ${t.palettePreview[1]})`,
                    }}
                  />
                  <span>{t.name}</span>
                </button>
              ))}
              <label className="icon-btn" style={{ height: 32, fontSize: 12.5, cursor: 'pointer' }}>
                <ImageIcon size={14} />
                <span>Свой баннер</span>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await resizeImageToDataUrl(f, 1200, 360);
                    if (dataUrl) onUpdateProfile({ bannerStyle: 'custom', bannerImage: dataUrl });
                  }}
                />
              </label>
              {profile.bannerImage && (
                <button
                  type="button"
                  className="icon-btn ghost"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={() =>
                    onUpdateProfile({ bannerStyle: activeThemeId, bannerImage: undefined })
                  }
                >
                  <Trash2 size={13} /> Сбросить фото
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={showCover} onChange={onToggleCover} />
                Показывать баннер в шапке заметок
              </label>
              <button
                type="button"
                className="icon-btn ghost"
                style={{ height: 30, fontSize: 12.5, marginLeft: 'auto' }}
                onClick={() => {
                  onClose();
                  onOpenThemes();
                }}
              >
                <Sparkles size={13} /> Вся галерея тем
              </button>
            </div>
          </div>

          {/* Desktop-only Obsidian/Notion Vault + AI Agent MCP Plugin Bridge */}
          {isDesktop && (
            <div
              style={{
                padding: 14,
                borderRadius: 16,
                background: 'var(--surface-primary)',
                border: '1px solid var(--border-soft)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Plug size={16} style={{ color: 'var(--accent)' }} />
                <span style={{ fontWeight: 700, fontSize: 14 }}>
                  Плагин для ИИ-агентов (ПК: Windows / Linux)
                </span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', margin: '0 0 10px' }}>
                Синхронизирует заметки в папку Markdown и подключает локальный MCP-сервер к Claude Code,
                Antigravity, Codex и OpenCode (как в Obsidian / Notion).
              </p>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
                <code
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: 9,
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border-soft)',
                    fontSize: 11.5,
                    fontFamily: 'var(--font-mono)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {vaultDir || '~/AtelionVault'}
                </code>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={async () => {
                    const res = await window.atelionDesktop?.chooseVaultFolder();
                    if (res) setVaultDir(res.vaultDir);
                  }}
                >
                  Папка…
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={() => window.atelionDesktop?.openVaultFolder()}
                >
                  <FolderOpen size={13} /> Открыть
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: 6 }}>
                {(
                  [
                    ['antigravity', 'Antigravity'],
                    ['claude', 'Claude Code'],
                    ['codex', 'Codex'],
                    ['opencode', 'OpenCode'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="icon-btn"
                    style={{ height: 34, fontSize: 12.5 }}
                    onClick={async () => {
                      const res = await window.atelionDesktop?.bindAgentMcp(key);
                      if (res?.ok) {
                        setBindStatus(`MCP-плагин подключён к ${label}: ${res.path}`);
                      } else {
                        setBindStatus(`Ошибка подключения ${label}: ${res?.error || 'неизвестно'}`);
                      }
                    }}
                  >
                    <Check size={13} style={{ color: 'var(--accent)' }} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {bindStatus && (
                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                  {bindStatus}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
