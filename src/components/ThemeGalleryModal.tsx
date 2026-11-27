import React, { useEffect } from 'react';
import { Check, Palette, X } from 'lucide-react';
import type { Locale, ThemeId } from '../types';
import { THEME_LIST } from '../themes/artThemes';
import { THEME_I18N, useStrings } from '../lib/i18n';
import { ArtCanvas } from './ArtCanvas';

interface ThemeGalleryModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  activeThemeId: ThemeId;
  showCover: boolean;
  onSelectTheme: (id: ThemeId) => void;
  onToggleCover: () => void;
}

export const ThemeGalleryModal: React.FC<ThemeGalleryModalProps> = ({
  open,
  onClose,
  locale,
  activeThemeId,
  showCover,
  onSelectTheme,
  onToggleCover,
}) => {
  const s = useStrings(locale);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={s.themesTitle}
        style={{ width: 'min(760px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Palette size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26, lineHeight: 1.15 }}>
                {s.themesTitle}
              </h3>
              <div style={{ fontSize: 12.5, lineHeight: 1.35, color: 'var(--ink-muted)', marginTop: 3 }}>{s.themesSub}</div>
            </div>
          </div>

          <button type="button" className="icon-btn ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            marginBottom: 16,
            cursor: 'pointer',
          }}
        >
          <input type="checkbox" checked={showCover} onChange={onToggleCover} />
          <span>{s.showCoverLabel}</span>
        </label>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
            gap: 14,
          }}
        >
          {THEME_LIST.map((t) => {
            const isSelected = t.id === activeThemeId;
            const loc = THEME_I18N[locale][t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTheme(t.id)}
                style={{
                  textAlign: 'left',
                  padding: 0,
                  borderRadius: 18,
                  overflow: 'hidden',
                  border: isSelected ? '2px solid var(--accent)' : '1px solid var(--border-soft)',
                  background: 'var(--surface-primary)',
                  boxShadow: isSelected ? 'var(--shadow-ambient)' : 'none',
                }}
              >
                <div style={{ height: 106, position: 'relative' }}>
                  <ArtCanvas themeId={t.id} variant="thumb" />
                  {isSelected && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Check size={14} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <div style={{ padding: '10px 12px 12px' }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 700, lineHeight: 1.15 }}>
                    {loc?.name || t.name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    {loc?.subtitle || t.subtitle}
                  </div>
                  <div style={{ display: 'flex', gap: 5, marginTop: 8 }}>
                    {t.palettePreview.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: '50%',
                          background: hex,
                          border: '1px solid var(--border-soft)',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
