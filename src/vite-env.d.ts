/// <reference types="vite/client" />

export {};

declare global {
  /** Версия приложения из package.json (подставляется Vite). */
  const __APP_VERSION__: string;

  interface Window {
    atelionDesktop?: {
      platform: string;
      arch: string;
      getModelStatus: () => Promise<{
        installed: boolean;
        sizeBytes: number;
        downloading: boolean;
        progress: number;
        downloaded: number;
        total: number;
        error: string | null;
      }>;
      startModelDownload: (url: string) => Promise<{ ok: boolean }>;
      cancelModelDownload: () => Promise<{ ok: boolean }>;
      deleteModel: () => Promise<unknown>;
      onModelProgress: (
        cb: (ev: {
          state: string;
          installed: boolean;
          sizeBytes: number;
          downloading: boolean;
          progress: number;
          downloaded: number;
          total: number;
          error: string | null;
        }) => void
      ) => () => void;
      getVaultInfo: () => Promise<{
        vaultDir: string;
        mcpSpec: { command: string; args: string[]; env: Record<string, string> };
      }>;
      chooseVaultFolder: () => Promise<{
        vaultDir: string;
        mcpSpec: { command: string; args: string[]; env: Record<string, string> };
      }>;
      openVaultFolder: () => Promise<string>;
      syncVaultNotes: (notes: unknown[]) => Promise<{ ok: boolean; vaultDir: string }>;
      bindAgentMcp: (
        target: 'antigravity' | 'claude' | 'codex' | 'opencode'
      ) => Promise<{ ok: boolean; path?: string; error?: string; spec?: unknown }>;
      onVaultExternalChange: (
        cb: (data: { filename: string; content: string }) => void
      ) => () => void;
    };
  }
}
