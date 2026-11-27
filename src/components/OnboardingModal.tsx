import React, { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import type { UserProfile } from '../types';

const AVATAR_EMOJIS = ['🪶', '🎨', '🦊', '🌿', '🌌', '🧠', '⚡', '☕'];

interface OnboardingModalProps {
  open: boolean;
  onComplete: (profile: Partial<UserProfile>) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onComplete }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🪶');
  const [error, setError] = useState('');

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Напиши имя профиля, чтобы мы знали, как тебя подписывать.');
      return;
    }
    onComplete({
      name: cleanName,
      email: email.trim() || undefined,
      avatarEmoji,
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
        aria-label="Создание профиля Ателион"
        style={{ width: 'min(440px, 100%)', padding: 28 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div className="brand-orb" style={{ width: 38, height: 38 }}>
            ✦
          </div>
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, lineHeight: 1 }}>
              Добро пожаловать в Ателион
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Личная мастерская заметок и модели Ательер
            </div>
          </div>
        </div>

        <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '10px 0 18px' }}>
          Создай локальный профиль за 5 секунд — данные хранятся только на твоём устройстве.
        </p>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
            Иконка профиля
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {AVATAR_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setAvatarEmoji(em)}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  border: '1.5px solid',
                  borderColor: avatarEmoji === em ? 'var(--accent)' : 'var(--border-soft)',
                  background: avatarEmoji === em ? 'var(--accent-soft)' : 'var(--surface-primary)',
                  fontSize: 19,
                }}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Имя профиля *</span>
            <input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="Например: Георгий или Alex"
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
              Почта (необязательно)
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
          <span>Начать работу</span>
          <ArrowRight size={15} />
        </button>
      </form>
    </div>
  );
};
