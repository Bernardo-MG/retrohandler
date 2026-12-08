import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportOptions, ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';

/** Execute an approved ROM selection, including target-specific file preparation. */
type ExportExecution = () => Promise<ExportReceipt>;

/** A captured ROM selection; resolving conflicts does not query the library again. */
export interface ExportPreparation {
  readonly validation: ExportValidation;
  resolve(selections: Readonly<Record<string, string>>): Promise<ExportExecution>;
}

/** An independently usable export capability. */
export interface Exporter extends RegistryIdentity {
  /** The request boundary has already validated options and mapping syntax. */
  prepare(options: ExportOptions): Promise<ExportPreparation>;
}
