import type { IdentificationProgress, IdentificationReceipt, IdentificationResult } from '../../shared';

export interface IdentificationOptions {
  signal?: AbortSignal;
  onProgress?: (progress: IdentificationProgress) => void;
}

/** Collect one job's results and publish progress without committing partial data. */
export class IdentificationJob {
  private readonly pendingResults: IdentificationResult[] = [];
  private readonly counters: IdentificationReceipt = {
    processed: 0,
    verified: 0,
    probable: 0,
    ambiguous: 0,
    unknown: 0,
    unsupported: 0,
    errors: 0
  };

  constructor(
    private readonly total: number,
    private readonly onProgress?: IdentificationOptions['onProgress']
  ) {}

  public get results(): readonly IdentificationResult[] {
    return this.pendingResults;
  }

  public get receipt(): IdentificationReceipt {
    return { ...this.counters };
  }

  public recordResult(result: IdentificationResult, currentPath: string): void {
    this.pendingResults.push(result);
    const processed = this.pendingResults.length;
    this.counters.processed = processed;
    if (result.status !== 'pending') {
      const key = result.status === 'error' ? 'errors' : result.status;
      this.counters[key]++;
    }
    if (processed % 10 === 0 || processed === this.total) {
      this.onProgress?.({ ...this.receipt, total: this.total, currentPath });
    }
  }
}
