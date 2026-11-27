import type { Locale, NotePage, UserProfile } from '../types';
import { detectSystemLocale } from './i18n';

export const ATELIER_MODEL_URL =
  'https://systemdfan-0.github.io/atelion/models/atelier-v3.bin';

export const ATELIER_FALLBACK_URL =
  'https://github.com/systemdfan-0/atelion/releases/download/v3.0.0/atelier-v3.bin';

export const PUBLIC_READER_BASE = 'https://systemdfan-0.github.io/atelion/';

export const DEFAULT_PROFILE: UserProfile = {
  name: '',
  email: '',
  bio: '',
  language: detectSystemLocale(),
  avatarEmoji: '🪶',
  bannerStyle: 'picasso',
  onboarded: false,
};

export function createStarterNotes(locale: Locale = detectSystemLocale()): NotePage[] {
  const now = Date.now();
  return [
    {
      id: 'note_start',
      title: locale === 'en' ? 'First Note' : 'Первая заметка',
      icon: '🪶',
      parentId: null,
      folder: locale === 'en' ? 'Inbox' : 'Входящие',
      tags: [],
      pinned: true,
      coverArt: 'picasso',
      createdAt: now,
      updatedAt: now,
      blocks: [
        {
          id: 'blk_start_1',
          type: 'paragraph',
          content: '',
        },
      ],
    },
  ];
}
