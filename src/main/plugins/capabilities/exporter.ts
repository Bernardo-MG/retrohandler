import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportOptions, ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';

/** A write operation constructed from fully prepared, validated output. */
type PreparedExport = () => Promise<ExportReceipt>;

/** A captured ROM selection; resolving conflicts does not query the library again. */
export interface ExportPreparation {
  readonly validation: ExportValidation;
  resolve(selections: Readonly<Record<string, string>>): Promise<PreparedExport>;
}

/** An independently usable export capability. */
export interface Exporter extends RegistryIdentity {
  /** The request boundary has already validated options and mapping syntax. */
  prepare(options: ExportOptions): Promise<ExportPreparation>;
}
