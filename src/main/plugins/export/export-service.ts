import type { ExportOptions, ExportPlan, ExportReceipt } from '../../../contracts/plugins/export';
import { FileOperationExecutor } from '../../components/file-operations/file-operation-executor';
import { FileWriter } from '../../components/filesystem/file-writer';
import type { RegistryView } from '../../components/registry';
import type { Exporter } from '../capabilities/exporter';
import { prepareExportInput, type ExportLibrary } from './export-input';
import { PreparedExport } from './prepared-export';

/** Owns the preview/confirmation workflow. Share one instance for export concurrency control. */
export class ExportService {
  private exporting = false;

  constructor(
    private readonly library: ExportLibrary,
    private readonly exporters: RegistryView<Exporter>
  ) {}

  public async preview(exporterId: string, options: ExportOptions): Promise<ExportPlan> {
    return (await this.prepareExport(exporterId, options)).plan;
  }

  public async execute(
    exporterId: string,
    options: ExportOptions,
    approvedFingerprint: string
  ): Promise<ExportReceipt> {
    if (this.exporting) {
      throw new Error('Another configuration export is running.');
    }
    this.exporting = true;
    try {
      const prepared = await this.prepareExport(exporterId, options);
      prepared.assertApprovedForExecution(approvedFingerprint);
      const executor = new FileOperationExecutor(prepared.destination, new FileWriter('retrohandler'));
      return await executor.execute(prepared.operations);
    } finally {
      this.exporting = false;
    }
  }

  private async prepareExport(exporterId: string, options: ExportOptions): Promise<PreparedExport> {
    const exporter = this.exporters.require(exporterId, `Unknown exporter: ${exporterId}.`);
    const { entries, destination } = await prepareExportInput(this.library, options);
    const definition = await exporter.prepareDefinition(entries, {
      destination,
      includeArtwork: options.includeArtwork,
      overrides: options.overrides
    });
    return PreparedExport.fromDefinition(exporterId, definition, options, destination);
  }
}
