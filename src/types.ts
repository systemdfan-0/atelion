export type ThemeId =
  | 'picasso'
  | 'pastoral'
  | 'starry'
  | 'ukiyoe'
  | 'matisse'
  | 'nordic';

export type BlockType =
  | 'paragraph'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'todo'
  | 'bullet'
  | 'toggle'
  | 'callout'
  | 'quote'
  | 'code'
  | 'divider';

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  open?: boolean;
  details?: string;
  icon?: string;
  lang?: string;
}

export interface NotePage {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  tags: string[];
  pinned: boolean;
  coverArt?: ThemeId | 'custom' | 'none';
  blocks: Block[];
  updatedAt: number;
  createdAt: number;
}

export type ViewMode = 'editor' | 'solar';

export interface UserProfile {
  name: string;
  email?: string;
  bio?: string;
  avatarEmoji: string;
  avatarImage?: string;
  bannerStyle: ThemeId | 'minimal' | 'custom';
  bannerImage?: string;
  onboarded: boolean;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: { id: string; title: string; icon: string }[];
  capabilityLimited?: boolean;
  createdAt: number;
}

export type ModelStatus = 'not_installed' | 'downloading' | 'ready' | 'error';

export interface ModelDownloadState {
  status: ModelStatus;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  sizeBytes: number;
  error?: string;
  loadedInMemory: boolean;
  platformBackend: 'android' | 'electron' | 'web';
}

export interface ArtTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  artistHint: string;
  isDark: boolean;
  palettePreview: [string, string, string, string];
  cssVars: {
    '--bg-canvas': string;
    '--surface-primary': string;
    '--surface-elevated': string;
    '--surface-hover': string;
    '--ink-primary': string;
    '--ink-secondary': string;
    '--ink-muted': string;
    '--accent': string;
    '--accent-soft': string;
    '--accent-contrast': string;
    '--border-soft': string;
    '--shadow-ambient': string;
    '--theme-color': string;
  };
}
