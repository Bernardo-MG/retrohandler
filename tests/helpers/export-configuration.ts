import type { ExportOptions, ExportReceipt } from '../../src/contracts/plugins/export';
import type { ImageCache } from '../../src/main/components/images';
import { ExportService, type ExportInputPreparer } from '../../src/main/plugins/export';
import { RetroPie } from '../../src/main/plugins/implementations/retropie';
import type { SystemCatalogue } from '../../src/main/systems';

export function retroPieExportService(
  input: ExportInputPreparer,
  artwork: ImageCache,
  systems?: () => SystemCatalogue
): ExportService {
  const retroPie = new RetroPie(artwork, systems);
  return new ExportService(input, retroPie, retroPie);
}

/** Execute a configuration export without destination conflicts. */
export async function exportConfiguration(
  service: ExportService,
  options: ExportOptions
): Promise<ExportReceipt> {
  const selection = await service.prepare(options);
  return service.execute(service.plan(selection, {}));
}
