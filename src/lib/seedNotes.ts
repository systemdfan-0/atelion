import type { NotePage, UserProfile } from '../types';

export const ATELIER_MODEL_URL =
  'https://systemdfan-0.github.io/atelion/models/atelier-v1.bin';

export const ATELIER_FALLBACK_URL =
  'https://github.com/systemdfan-0/atelion/releases/download/v2.0.0/atelier-v1.bin';

export const PUBLIC_READER_BASE = 'https://systemdfan-0.github.io/atelion/';

export const DEFAULT_PROFILE: UserProfile = {
  name: '',
  email: '',
  bio: 'Мастерская заметок и идей',
  avatarEmoji: '🪶',
  bannerStyle: 'picasso',
  onboarded: false,
};

export function createStarterNotes(): NotePage[] {
  const now = Date.now();
  return [
    {
      id: 'note_start',
      title: 'Первая заметка',
      icon: '🪶',
      parentId: null,
      tags: ['старт'],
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
