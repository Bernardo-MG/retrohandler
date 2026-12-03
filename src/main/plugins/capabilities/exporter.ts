import type { ExportOptions, ExportPlan, ExportReceipt } from '../../../contracts/plugins/export';

/** An independently usable export capability. Preview must not write to the destination. */
export interface Exporter {
  readonly id: string;
  readonly name: string;

  preview(options: ExportOptions): Promise<ExportPlan>;
  execute(options: ExportOptions, approvedFingerprint: string): Promise<ExportReceipt>;
}
