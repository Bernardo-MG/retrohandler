export interface StorageInfo {
  databasePath: string;
  databaseBytes: number | null;
  settingsPath: string;
  artworkPath: string;
  artworkFiles: number;
  artworkBytes: number;
  reclaimableFiles: number;
  reclaimableBytes: number;
}
export interface CacheCleanupReceipt {
  removedFiles: number;
  removedBytes: number;
  failedFiles: number;
}
