export type ThemeId =
  | 'picasso'
  | 'pastoral'
  | 'starry'
  | 'ukiyoe'
  | 'matisse'
  | 'nordic';

export type Locale = 'ru' | 'en';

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
  | 'divider'
  | 'table';

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  open?: boolean;
  details?: string;
  icon?: string;
  lang?: string;
  /** Только для type === 'table': первая строка — заголовок. */
  rows?: string[][];
}

export interface AILayerNote {
  content: string;
  updatedAt: number;
  collapsed?: boolean;
}

export interface NotePage {
  id: string;
  title: string;
  icon: string;
  parentId: string | null;
  folder?: string;
  tags: string[];
  pinned: boolean;
  trashed?: boolean;
  coverArt?: ThemeId | 'custom' | 'none';
  aiLayer?: AILayerNote;
  blocks: Block[];
  updatedAt: number;
  createdAt: number;
}

export interface SparkItem {
  id: string;
  text: string;
  createdAt: number;
}

export type ViewMode = 'editor' | 'solar';

export interface UserProfile {
  name: string;
  email?: string;
  bio?: string;
  language: Locale;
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
  suggestCloudSettings?: boolean;
  fallbackPrompt?: string;
  cloudError?: boolean;
  provider?: string;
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
