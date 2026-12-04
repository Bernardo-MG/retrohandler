import type { ExportOptions, ExportPlan, ExportReceipt } from '../../../../contracts/plugins/export';
import type { ImageCache } from '../../../components/images';
import type { Exporter } from '../../capabilities/exporter';
import type { ExportInputPreparer } from '../../export';
import type { PreparedExport } from '../../export/prepared-export';
import { RetroPieExportBuilder } from './retropie-export-builder';
import { RetroPiePlatformResolver } from './retropie-platform-resolver';
import { retroPieIdentity } from './retropie-identity';

type PlatformResolverFactory = (overrides: Readonly<Record<string, string>>) => RetroPiePlatformResolver;

/** Exports RetroPie configuration files; ROMs remain references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = retroPieIdentity.id;
  public readonly name = retroPieIdentity.name;

  constructor(
    private readonly input: ExportInputPreparer,
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    private readonly createPlatformResolver: PlatformResolverFactory = (overrides) =>
      new RetroPiePlatformResolver(overrides)
  ) {}

  public async preview(options: ExportOptions): Promise<ExportPlan> {
    return (await this.prepareExport(options)).plan;
  }

  public async execute(options: ExportOptions, approvedFingerprint: string): Promise<ExportReceipt> {
    const prepared = await this.prepareExport(options);
    return prepared.execute(approvedFingerprint);
  }

  private async prepareExport(options: ExportOptions): Promise<PreparedExport> {
    const { entries, destination } = await this.input.prepare(options);
    const platforms = this.createPlatformResolver(options.overrides);
    const builder = new RetroPieExportBuilder(this.artwork, destination, platforms, options);
    return builder.build(this.id, entries);
  }
}
