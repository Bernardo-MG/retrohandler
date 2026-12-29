export interface StorageInfo {
  providerCaches: readonly { id: string; name: string; bytes: number | null; clearable?: boolean }[];
  databasePath: string;
  databaseBytes: number | null;
  settingsPath: string;
  artworkPath: string;
  artworkFiles: number;
  artworkBytes: number;
  reclaimableFiles: number;
  reclaimableBytes: number;
}
export interface ArtworkCleanupResult {
  removedFiles: number;
  removedBytes: number;
  failedFiles: number;
}
