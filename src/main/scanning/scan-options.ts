import type { ScanProgress } from '../../contracts/library/rom-scan';

export interface ScanOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
}
