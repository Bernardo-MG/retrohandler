import type { ScanProgress } from '../../contracts/library/rom-scan';

export interface ScanOptions {
  signal?: AbortSignal;
  registeredFiles?: ReadonlySet<string>;
  onProgress?: (progress: ScanProgress) => void;
}
