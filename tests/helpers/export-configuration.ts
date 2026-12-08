import type { ExportOptions, ExportReceipt } from '../../src/contracts/plugins/export';
import type { ImageCache } from '../../src/main/components/images';
import { ExportService, type ExportInputPreparer } from '../../src/main/plugins/export';
import {
  RetroPieExporter,
  RetroPieExportValidator,
  type RetroPiePlatformResolver
} from '../../src/main/plugins/implementations/retropie';

export function retroPieExportService(
  input: ExportInputPreparer,
  artwork: Pick<ImageCache, 'read' | 'maxImageBytes'>,
  resolver?: (overrides: Readonly<Record<string, string>>) => RetroPiePlatformResolver
): ExportService {
  return new ExportService(input, new RetroPieExporter(artwork), new RetroPieExportValidator(resolver));
}

/** Execute a configuration export without destination conflicts. */
export async function exportConfiguration(
  service: ExportService,
  options: ExportOptions
): Promise<ExportReceipt> {
  const selection = await service.prepare(options);
  return service.execute(service.plan(selection, {}));
}
