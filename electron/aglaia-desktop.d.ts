/**
 * Tipos globales para la API de escritorio expuesta por el preload.
 * En modo web (npm run dev / Docker) window.aglaiaDesktop no existe:
 * el renderer debe usar detección en runtime (typeof window !== 'undefined'
 * && 'aglaiaDesktop' in window) y caer a fetch HTTP normal.
 */

export interface AglaiaDesktopInfo {
  version: string;
  electron: string;
  node: string;
  port: number;
  enginePort: number;
  platform: string;
  isPackaged: boolean;
  userData: string;
  modelsDir: string;
  workspaceDir: string;
}

export interface AglaiaSettingsConfigured {
  geminiApiKey: boolean;
  aglaiaApiKey: boolean;
  creatorKey: boolean;
  creatorName: boolean;
  creatorChatId: boolean;
  creatorUnrestricted: boolean;
  telegramBotToken: boolean;
  telegramAllowedChats: boolean;
  llmProvider: boolean;
  llmBaseUrl: boolean;
  llmModel: boolean;
  embeddingModel: boolean;
  realHandlers: boolean;
  modelManifestUrl: boolean;
}

declare global {
  interface Window {
    aglaiaDesktop?: {
      getInfo(): Promise<AglaiaDesktopInfo>;
      isEncryptionAvailable(): Promise<boolean>;
      getSettingsConfigured(): Promise<AglaiaSettingsConfigured>;
      saveSettings(partial: Record<string, string>): Promise<boolean>;
      onUpdateDownloaded(cb: (info: { version?: string }) => void): void;
    };
  }
}

export {};
