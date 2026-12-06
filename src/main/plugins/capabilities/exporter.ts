import type { ExportOptions, ExportReceipt } from '../../../contracts/plugins/export';

/** An independently usable export capability. */
export interface Exporter {
  readonly id: string;
  readonly name: string;

  execute(options: ExportOptions): Promise<ExportReceipt>;
}
