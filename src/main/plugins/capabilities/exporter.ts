import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportOptions, ExportReceipt } from '../../../contracts/plugins/export';

/** An independently usable export capability. */
export interface Exporter extends RegistryIdentity {
  execute(options: ExportOptions): Promise<ExportReceipt>;
}
