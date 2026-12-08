import type { ExportOptions, ExportReceipt } from '../../src/contracts/plugins/export';
import type { Exporter } from '../../src/main/plugins/capabilities';

/** Execute a configuration export without destination conflicts. */
export async function exportConfiguration(
  exporter: Exporter,
  options: ExportOptions
): Promise<ExportReceipt> {
  const preparation = await exporter.prepare(options);
  const execute = await preparation.resolve({});
  return execute();
}
