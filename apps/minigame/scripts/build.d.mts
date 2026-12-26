export const defaultVersion: string;
export function checkedVersion(value: unknown): string;
export interface MiniGameBuildOptions {
  outDir?: string;
  version?: string;
  appId?: string;
  apiBaseUrl?: string;
  voiceEnabled?: boolean;
  maxBytes?: number;
}
export function buildMiniGame(options?: MiniGameBuildOptions): Promise<{ version: string; outDir: string; size: number; appId: string; apiBaseUrl: string; voiceEnabled: boolean }>;
