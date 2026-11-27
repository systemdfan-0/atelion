import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Database,
  Eye,
  EyeOff,
  Download,
  FileText,
  FolderOpen,
  Github,
  Globe,
  Image as ImageIcon,
  Info,
  Plug,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type { Locale, NotePage, ThemeId, UserProfile } from '../types';
import { THEME_LIST } from '../themes/artThemes';
import { THEME_I18N, useStrings } from '../lib/i18n';
import type { WorkspaceState } from '../lib/storage';
import {
  buildBackupPayload,
  exportTextFile,
  formatLocalDateStamp,
  parseAndValidateBackup,
  parseMarkdownFilesToNotes,
  type AtelionBackupFileV1,
} from '../lib/fileTransfer';
import { Capacitor } from '@capacitor/core';
import {
  CLOUD_PROVIDERS,
  CLOUD_PROVIDER_ORDER,
  checkOllamaUrl,
  OLLAMA_DEFAULT_URL,
  subscribeCloudSettings,
  updateCloudSettings,
  type CloudProviderId,
  type CloudSettings,
} from '../lib/cloudAI';
import { ArtCanvas } from './ArtCanvas';

// В Android WebView Capacitor превращает accept в фильтр MIME, а .json/.md из
// мессенджеров и облаков часто приходят как application/octet-stream и становятся
// недоступны в системном пикере. На нативной платформе разрешаем любой файл и
// проверяем содержимое сами.
const IS_NATIVE = Capacitor.isNativePlatform();
const AUTHOR_URL = 'https://github.com/systemdfan-0';
const REPO_URL = 'https://github.com/systemdfan-0/atelion';
const RELEASES_URL = 'https://github.com/systemdfan-0/atelion/releases';
const BACKUP_ACCEPT = IS_NATIVE ? undefined : '.json,application/json';
const MARKDOWN_ACCEPT = IS_NATIVE ? undefined : '.md,.markdown,.txt,text/markdown,text/plain';

const AVATAR_EMOJIS = ['🪶', '🎨', '🦊', '🌿', '🌌', '🧠', '⚡', '☕', '🦉', '🌊'];

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  profile: UserProfile;
  locale: Locale;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  activeThemeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  showCover: boolean;
  onToggleCover: () => void;
  onOpenThemes: () => void;
  workspace: WorkspaceState;
  onRestoreBackup: (incoming: WorkspaceState, mode: 'replace' | 'merge') => void;
  onImportMarkdownNotes: (importedNotes: NotePage[]) => void;
  focusSection?: 'ai' | null;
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
  locale,
  onUpdateProfile,
  activeThemeId,
  onSelectTheme,
  showCover,
  onToggleCover,
  onOpenThemes,
  workspace,
  onRestoreBackup,
  onImportMarkdownNotes,
  focusSection,
}) => {
  const s = useStrings(locale);
  const [cloud, setCloud] = useState<CloudSettings | null>(null);
  const [showKey, setShowKey] = useState(false);
  const aiSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribeCloudSettings(setCloud), []);

  useEffect(() => {
    if (open && focusSection === 'ai') {
      window.setTimeout(() => aiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    }
    if (!open) setShowKey(false);
  }, [open, focusSection]);
  const [vaultDir, setVaultDir] = useState('');
  const [bindStatus, setBindStatus] = useState('');
  const [pendingBackup, setPendingBackup] = useState<AtelionBackupFileV1 | null>(null);
  const [dataNotice, setDataNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const exportBackup = async (via: 'save' | 'share') => {
    try {
      const payload = buildBackupPayload(workspace);
      const filename = `atelion-backup-${formatLocalDateStamp()}.atelion.json`;
      const result = await exportTextFile(
        filename,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8',
        via
      );
      if (result === 'saved') {
        setDataNotice({ kind: 'ok', text: `${s.backupExportDone} (${filename})` });
      } else if (result === 'shared') {
        setDataNotice({ kind: 'ok', text: s.backupShareDone });
      } else {
        setDataNotice({ kind: 'err', text: s.backupExportCancelled });
      }
    } catch (err) {
      setDataNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  useEffect(() => {
    if (!open) {
      setPendingBackup(null);
      setDataNotice(null);
      return;
    }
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
        aria-label={s.profileModalTitle}
        style={{ padding: 0, overflow: 'hidden', width: 'min(620px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Шапка с запасом снизу: аватарка целиком внутри неё и не перекрывает прокручиваемое содержимое. */}
        <div style={{ position: 'relative', height: 156, flexShrink: 0 }}>
          <div style={{ height: 124, overflow: 'hidden', borderBottom: '1px solid var(--border-soft)' }}>
          {profile.bannerStyle === 'custom' && profile.bannerImage ? (
            <img
              src={profile.bannerImage}
              alt="Banner"
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : profile.bannerStyle === 'minimal' ? (
            <div style={{ width: '100%', height: '100%', background: 'linear-gradient(125deg, var(--accent-soft), var(--surface-primary))' }} />
          ) : (
            <ArtCanvas
              themeId={profile.bannerStyle === 'custom' ? activeThemeId : profile.bannerStyle}
              variant="cover"
            />
          )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            style={{ position: 'absolute', top: 12, right: 12, width: 34, height: 34, padding: 0 }}
            aria-label="Close"
          >
            <X size={16} />
          </button>

          <div
            style={{
              position: 'absolute',
              left: 22,
              bottom: 6,
              width: 62,
              height: 62,
              borderRadius: 19,
              background: 'var(--surface-elevated)',
              border: '3px solid var(--surface-elevated)',
              boxShadow: 'var(--shadow-ambient)',
              display: 'grid',
              placeItems: 'center',
              fontSize: 28,
              overflow: 'hidden',
            }}
          >
            {profile.avatarImage ? (
              <img src={profile.avatarImage} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              profile.avatarEmoji
            )}
          </div>
        </div>

        <div style={{ padding: '10px 22px 22px', overflowY: 'auto', maxHeight: 'calc(88dvh - 160px)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <User size={18} style={{ color: 'var(--accent)' }} />
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 25 }}>
                {s.profileModalTitle}
              </h3>
            </div>

            <div style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 11, border: '1px solid var(--border-soft)', background: 'var(--surface-primary)' }}>
              {(['ru', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onUpdateProfile({ language: lang })}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 10px',
                    borderRadius: 8,
                    border: 0,
                    background: locale === lang ? 'var(--accent)' : 'transparent',
                    color: locale === lang ? 'var(--accent-contrast)' : 'var(--ink-secondary)',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <Globe size={12} /> {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>{s.profileNameLabel}</span>
              <input
                value={profile.name}
                onChange={(e) => onUpdateProfile({ name: e.target.value })}
                style={{ padding: '8px 11px', borderRadius: 11, border: '1px solid var(--border-soft)', background: 'var(--surface-primary)', fontSize: 13.5 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>{s.profileEmailLabel}</span>
              <input
                type="email"
                value={profile.email ?? ''}
                onChange={(e) => onUpdateProfile({ email: e.target.value })}
                style={{ padding: '8px 11px', borderRadius: 11, border: '1px solid var(--border-soft)', background: 'var(--surface-primary)', fontSize: 13.5 }}
              />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 15 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>{s.profileBioLabel}</span>
            <input
              value={profile.bio ?? ''}
              onChange={(e) => onUpdateProfile({ bio: e.target.value })}
              placeholder={s.profileBioPlaceholder}
              style={{ padding: '8px 11px', borderRadius: 11, border: '1px solid var(--border-soft)', background: 'var(--surface-primary)', fontSize: 13.5 }}
            />
          </label>

          <div style={{ marginBottom: 15 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
              {s.avatarSection}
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
                    borderColor: !profile.avatarImage && profile.avatarEmoji === em ? 'var(--accent)' : 'var(--border-soft)',
                    background: !profile.avatarImage && profile.avatarEmoji === em ? 'var(--accent-soft)' : 'var(--surface-primary)',
                    fontSize: 17,
                  }}
                >
                  {em}
                </button>
              ))}
              <label className="icon-btn" style={{ height: 34, fontSize: 12.5, cursor: 'pointer' }}>
                <ImageIcon size={14} />
                <span>{s.uploadPhoto}</span>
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

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 8 }}>
              {s.bannerSection}
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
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
                    borderColor: profile.bannerStyle === t.id ? 'var(--accent)' : 'var(--border-soft)',
                    background: profile.bannerStyle === t.id ? 'var(--accent-soft)' : 'var(--surface-primary)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <span style={{ width: 13, height: 13, borderRadius: 99, background: `linear-gradient(135deg, ${t.palettePreview[0]}, ${t.palettePreview[1]})` }} />
                  <span>{THEME_I18N[locale][t.id].name}</span>
                </button>
              ))}
              <label className="icon-btn" style={{ height: 32, fontSize: 12.5, cursor: 'pointer' }}>
                <ImageIcon size={14} />
                <span>{s.uploadBanner}</span>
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
                  onClick={() => onUpdateProfile({ bannerStyle: activeThemeId, bannerImage: undefined })}
                >
                  <Trash2 size={13} /> {s.resetBanner}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={showCover} onChange={onToggleCover} />
                {s.showCoverLabel}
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
                <Sparkles size={13} /> {s.allThemes}
              </button>
            </div>
          </div>

          {isDesktop && (
            <div style={{ padding: 14, borderRadius: 16, background: 'var(--surface-primary)', border: '1px solid var(--border-soft)', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Plug size={16} style={{ color: 'var(--accent)' }} />
                <span style={{ fontWeight: 700, fontSize: 14 }}>{s.desktopBridgeTitle}</span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', margin: '0 0 10px' }}>
                {s.desktopBridgeDesc}
              </p>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
                <code style={{ flex: 1, padding: '6px 10px', borderRadius: 9, background: 'var(--surface-elevated)', border: '1px solid var(--border-soft)', fontSize: 11.5, fontFamily: 'var(--font-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
                  {s.chooseFolder}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 32, fontSize: 12 }}
                  onClick={() => window.atelionDesktop?.openVaultFolder()}
                >
                  <FolderOpen size={13} /> {s.openFolder}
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
                      if (res?.ok) setBindStatus(`${label}: ${res.path}`);
                      else setBindStatus(`${label}: ${res?.error || 'error'}`);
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


          {/* Stage 3: AI — optional cloud generator (off by default) */}
          {cloud && (() => {
            const prov: CloudProviderId = cloud.provider;
            const info = CLOUD_PROVIDERS[prov];
            const keyVal = cloud.keys[prov] ?? '';
            return (
              <div
                ref={aiSectionRef}
                style={{
                  padding: 14,
                  borderRadius: 16,
                  background: 'var(--surface-primary)',
                  border: '1px solid var(--border-soft)',
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Cloud size={16} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{s.aiSectionTitle}</span>
                </div>
                <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', margin: '0 0 11px' }}>
                  {s.aiSectionDesc}
                </p>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, marginBottom: 11 }}>
                  <input
                    type="checkbox"
                    checked={cloud.mode === 'cloud'}
                    onChange={(e) => updateCloudSettings({ mode: e.target.checked ? 'cloud' : 'offline' })}
                  />
                  {s.aiCloudEnable}
                </label>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 11 }}>
                  {CLOUD_PROVIDER_ORDER.map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      className={`icon-btn${pid === prov ? ' primary' : ''}`}
                      style={{ height: 32, fontSize: 12.5 }}
                      onClick={() => {
                        setShowKey(false);
                        updateCloudSettings({ provider: pid });
                      }}
                    >
                      {CLOUD_PROVIDERS[pid].label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {info.needsKey && (
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{s.aiKeyLabel}</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <input
                          type={showKey ? 'text' : 'password'}
                         
                          autoComplete="off"
                          spellCheck={false}
                          value={keyVal}
                          placeholder={s.aiKeyPlaceholder}
                          onChange={(e) =>
                            updateCloudSettings({ keys: { ...cloud.keys, [prov]: e.target.value.trim() } })
                          }
                          style={{ flex: '1 1 200px', minWidth: 0, height: 34, padding: '0 10px', borderRadius: 10, border: '1px solid var(--border-soft)', background: 'var(--surface-elevated)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
                        />
                        <button
                          type="button"
                          className="icon-btn ghost"
                          style={{ height: 34, padding: '0 9px' }}
                          aria-label={showKey ? s.aiHideKey : s.aiShowKey}
                          onClick={() => setShowKey((v) => !v)}
                        >
                          {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                          type="button"
                          className="icon-btn ghost"
                          style={{ height: 34, fontSize: 12 }}
                          disabled={!keyVal}
                          onClick={() => {
                            const nextKeys = { ...cloud.keys };
                            delete nextKeys[prov];
                            setShowKey(false);
                            updateCloudSettings({ keys: nextKeys });
                          }}
                        >
                          <Trash2 size={13} /> {s.aiDeleteKey}
                        </button>
                      </div>
                      {info.keyUrl && (
                        <a
                          href={info.keyUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: 11.5, color: 'var(--accent)', display: 'inline-block', marginTop: 4 }}
                        >
                          {s.aiGetKey} {info.label} ↗
                        </a>
                      )}
                    </div>
                  )}

                  {prov === 'ollama' && (
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{s.aiOllamaUrl}</div>
                      <input
                        type="text"
                       
                        spellCheck={false}
                        value={cloud.ollamaUrl}
                        placeholder={OLLAMA_DEFAULT_URL}
                        onChange={(e) => updateCloudSettings({ ollamaUrl: e.target.value.trim() })}
                        style={{ width: '100%', height: 34, padding: '0 10px', borderRadius: 10, border: '1px solid var(--border-soft)', background: 'var(--surface-elevated)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
                      />
                      <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', margin: '5px 0 0' }}>{s.aiOllamaHint}</p>
                      {(() => {
                        const st = checkOllamaUrl(cloud.ollamaUrl);
                        if (st === 'ok') return null;
                        const text =
                          st === 'mixedContent'
                            ? s.ollamaWarnMixed
                            : st === 'invalid'
                            ? s.ollamaWarnInvalid
                            : s.ollamaWarnPhoneLocalhost;
                        const strong = st !== 'phoneLocalhost';
                        return (
                          <p
                            role={strong ? 'alert' : undefined}
                            style={{
                              fontSize: 12,
                              margin: '7px 0 0',
                              padding: '7px 10px',
                              borderRadius: 10,
                              fontWeight: strong ? 600 : 500,
                              color: strong ? '#c43e33' : 'var(--ink-secondary)',
                              background: strong ? 'rgba(196, 62, 51, 0.08)' : 'var(--surface-elevated)',
                              border: `1px solid ${strong ? 'rgba(196, 62, 51, 0.3)' : 'var(--border-soft)'}`,
                            }}
                          >
                            {text}
                          </p>
                        );
                      })()}
                    </div>
                  )}

                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{s.aiModelLabel}</div>
                    <input
                      type="text"
                     
                      spellCheck={false}
                      value={cloud.models[prov] ?? ''}
                      placeholder={info.defaultModel}
                      onChange={(e) => updateCloudSettings({ models: { ...cloud.models, [prov]: e.target.value } })}
                      style={{ width: '100%', height: 34, padding: '0 10px', borderRadius: 10, border: '1px solid var(--border-soft)', background: 'var(--surface-elevated)', fontSize: 13, fontFamily: 'var(--font-mono)' }}
                    />
                    <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', margin: '5px 0 0' }}>
                      {s.aiModelDefaultHint} <code>{info.defaultModel}</code>
                    </p>
                  </div>

                  <p style={{ fontSize: 11.5, color: 'var(--ink-muted)', margin: 0 }}>{s.aiKeyPrivacy}</p>
                </div>
              </div>
            );
          })()}

          {/* Stage 1: Data — Backup, Restore & Markdown Import */}
          <div
            style={{
              padding: 14,
              borderRadius: 16,
              background: 'var(--surface-primary)',
              border: '1px solid var(--border-soft)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Database size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>{s.dataSectionTitle}</span>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', margin: '0 0 11px' }}>
              {s.dataSectionDesc}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ height: 35, fontSize: 12.5 }}
                onClick={() => exportBackup('save')}
              >
                <Download size={14} style={{ color: 'var(--accent)' }} />
                <span>{s.backupExportBtn}</span>
              </button>

              {IS_NATIVE && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ height: 35, fontSize: 12.5 }}
                  onClick={() => exportBackup('share')}
                >
                  <Share2 size={14} style={{ color: 'var(--accent)' }} />
                  <span>{s.backupShareBtn}</span>
                </button>
              )}

              <label className="icon-btn" style={{ height: 35, fontSize: 12.5, cursor: 'pointer' }}>
                <Upload size={14} style={{ color: 'var(--accent)' }} />
                <span>{s.backupRestoreBtn}</span>
                <input
                  type="file"
                  accept={BACKUP_ACCEPT}
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    let text: string;
                    try {
                      text = await file.text();
                    } catch {
                      setPendingBackup(null);
                      setDataNotice({ kind: 'err', text: s.backupReadError });
                      return;
                    }
                    const validated = parseAndValidateBackup(text, locale);
                    if (!validated.ok) {
                      setPendingBackup(null);
                      setDataNotice({ kind: 'err', text: validated.error });
                      return;
                    }
                    setDataNotice(null);
                    setPendingBackup(validated.data);
                  }}
                />
              </label>

              <label className="icon-btn" style={{ height: 35, fontSize: 12.5, cursor: 'pointer' }}>
                <FileText size={14} style={{ color: 'var(--accent)' }} />
                <span>{s.markdownImportBtn}</span>
                <input
                  type="file"
                  multiple
                  accept={MARKDOWN_ACCEPT}
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (!files || files.length === 0) return;
                    try {
                      const imported = await parseMarkdownFilesToNotes(files, activeThemeId);
                      e.target.value = '';
                      if (imported.length > 0) {
                        onImportMarkdownNotes(imported);
                        setDataNotice({
                          kind: 'ok',
                          text: `${s.markdownImportedStatus} ${imported.length}`,
                        });
                      } else {
                        setDataNotice({ kind: 'err', text: s.markdownNothingImported });
                      }
                    } catch (err) {
                      e.target.value = '';
                      setDataNotice({
                        kind: 'err',
                        text: err instanceof Error ? err.message : String(err),
                      });
                    }
                  }}
                />
              </label>
            </div>

            {pendingBackup && (
              <div
                style={{
                  marginTop: 11,
                  padding: '11px 12px',
                  borderRadius: 13,
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--accent)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {s.backupRestorePrompt}{' '}
                  <span style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>
                    ({s.backupNotesCount} {pendingBackup.workspace.notes.length})
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                  <button
                    type="button"
                    className="icon-btn primary"
                    style={{ height: 32, fontSize: 12.5 }}
                    onClick={() => {
                      onRestoreBackup(pendingBackup.workspace, 'replace');
                      setPendingBackup(null);
                      setDataNotice({ kind: 'ok', text: s.backupRestoredReplace });
                    }}
                  >
                    {s.backupReplaceAll}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ height: 32, fontSize: 12.5 }}
                    onClick={() => {
                      onRestoreBackup(pendingBackup.workspace, 'merge');
                      setPendingBackup(null);
                      setDataNotice({ kind: 'ok', text: s.backupRestoredMerge });
                    }}
                  >
                    {s.backupMergeAdd}
                  </button>
                  <button
                    type="button"
                    className="icon-btn ghost"
                    style={{ height: 32, fontSize: 12 }}
                    onClick={() => setPendingBackup(null)}
                  >
                    {s.backupCancel}
                  </button>
                </div>
              </div>
            )}

            {dataNotice && (
              <div
                style={{
                  marginTop: 9,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: dataNotice.kind === 'err' ? '#c43e33' : 'var(--accent)',
                }}
              >
                {dataNotice.text}
              </div>
            )}
          </div>

          {/* About — always the last block */}
          <div
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 16,
              background: 'var(--surface-primary)',
              border: '1px solid var(--border-soft)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Info size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontWeight: 700, fontSize: 14 }}>{s.aboutTitle}</span>
            </div>
            <div style={{ fontSize: 13.5 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 16 }}>
                {s.aboutAppName} v{__APP_VERSION__}
              </span>
              <span style={{ color: 'var(--ink-muted)' }}> · {s.aboutAuthor}: </span>
              <a href={AUTHOR_URL} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                @Goshakich
              </a>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <a className="icon-btn ghost" style={{ height: 30, fontSize: 12, textDecoration: 'none' }} href={REPO_URL} target="_blank" rel="noreferrer">
                <Github size={13} /> <span>{s.aboutRepo}</span>
              </a>
              <a className="icon-btn ghost" style={{ height: 30, fontSize: 12, textDecoration: 'none' }} href={RELEASES_URL} target="_blank" rel="noreferrer">
                <Download size={13} /> <span>{s.aboutReleases}</span>
              </a>
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{s.aboutLicense}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
