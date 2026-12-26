import type { ScanProgress } from '../../contracts/rom-scan';

export interface ScanOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
}
