import React, { useState } from 'react';
import { ArrowRight, Globe, Sparkles } from 'lucide-react';
import type { Locale, UserProfile } from '../types';
import { useStrings } from '../lib/i18n';

const AVATAR_EMOJIS = ['🪶', '🎨', '🦊', '🌿', '🌌', '🧠', '⚡', '☕'];

interface OnboardingModalProps {
  open: boolean;
  initialLocale: Locale;
  onComplete: (profile: Partial<UserProfile>) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  initialLocale,
  onComplete,
}) => {
  const [language, setLanguage] = useState<Locale>(initialLocale);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🪶');
  const [error, setError] = useState('');

  const s = useStrings(language);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError(s.profileNameErr);
      return;
    }
    onComplete({
      name: cleanName,
      email: email.trim() || undefined,
      avatarEmoji,
      language,
      onboarded: true,
    });
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 90 }}>
      <form
        className="modal-card"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label={s.onboardingTitle}
        style={{ width: 'min(450px, 100%)', padding: 26 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-orb" style={{ width: 38, height: 38 }}>✦</div>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, lineHeight: 1 }}>
                {s.onboardingTitle}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{s.onboardingSub}</div>
            </div>
          </div>

          <button
            type="button"
            className="icon-btn"
            style={{ height: 32, padding: '0 10px', fontSize: 12 }}
            onClick={() => setLanguage((l) => (l === 'ru' ? 'en' : 'ru'))}
          >
            <Globe size={13} />
            <span>{language.toUpperCase()}</span>
          </button>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', margin: '10px 0 16px' }}>
          {s.onboardingDesc}
        </p>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
            {s.profileIcon}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {AVATAR_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setAvatarEmoji(em)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 11,
                  border: '1.5px solid',
                  borderColor: avatarEmoji === em ? 'var(--accent)' : 'var(--border-soft)',
                  background: avatarEmoji === em ? 'var(--accent-soft)' : 'var(--surface-primary)',
                  fontSize: 18,
                }}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 11, marginBottom: 18 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{s.profileNameLabel}</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder={s.profileNamePlaceholder}
              style={{
                padding: '10px 13px',
                borderRadius: 12,
                border: '1px solid var(--border-soft)',
                background: 'var(--surface-primary)',
                fontSize: 14.5,
                outline: 'none',
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              {s.profileEmailLabel}
            </span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              style={{
                padding: '10px 13px',
                borderRadius: 12,
                border: '1px solid var(--border-soft)',
                background: 'var(--surface-primary)',
                fontSize: 14,
                outline: 'none',
              }}
            />
          </label>
        </div>

        {error && (
          <div style={{ fontSize: 12.5, color: '#c43e33', marginBottom: 12, fontWeight: 600 }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          className="icon-btn primary"
          style={{ width: '100%', height: 42, fontSize: 14.5 }}
        >
          <Sparkles size={16} />
          <span>{s.startWork}</span>
          <ArrowRight size={15} />
        </button>
      </form>
    </div>
  );
};
