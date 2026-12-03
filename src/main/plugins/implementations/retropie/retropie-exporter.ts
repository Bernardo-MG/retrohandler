import type { ExportOptions, ExportPlan, ExportReceipt } from '../../../../contracts/plugins/export';
import { ExclusiveOperation } from '../../../components/concurrency/exclusive-operation';
import type { ImageCache } from '../../../components/images';
import type { Exporter } from '../../capabilities/exporter';
import { prepareExportInput, type ExportLibrary } from '../../export/export-input';
import type { PreparedExport } from '../../export/prepared-export';
import { RetroPieExportBuilder } from './retropie-export-builder';
import { RetroPieLayout } from './retropie-layout';
import { retroPieIdentity } from './retropie-configuration';

type LayoutFactory = (overrides: Readonly<Record<string, string>>) => RetroPieLayout;

/** Exports RetroPie configuration files; ROMs remain references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = retroPieIdentity.id;
  public readonly name = retroPieIdentity.name;
  private readonly execution = new ExclusiveOperation('Another configuration export is running.');

  constructor(
    private readonly library: ExportLibrary,
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    private readonly createLayout: LayoutFactory = (overrides) => new RetroPieLayout(overrides)
  ) {}

  public async preview(options: ExportOptions): Promise<ExportPlan> {
    return (await this.prepareExport(options)).plan;
  }

  public async execute(options: ExportOptions, approvedFingerprint: string): Promise<ExportReceipt> {
    return this.execution.run(async () => (await this.prepareExport(options)).execute(approvedFingerprint));
  }

  private async prepareExport(options: ExportOptions): Promise<PreparedExport> {
    const { entries, destination } = await prepareExportInput(this.library, options);
    const layout = this.createLayout(options.overrides);
    return RetroPieExportBuilder.build(this.artwork, this.id, options, destination, layout, entries);
  }
}
