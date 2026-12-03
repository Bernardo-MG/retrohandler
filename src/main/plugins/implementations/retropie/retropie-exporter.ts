import type { ExportOptions, ExportPlan, ExportReceipt } from '../../../../contracts/plugins/export';
import type { ImageCache } from '../../../components/images';
import type { Exporter } from '../../capabilities/exporter';
import { prepareExportInput, type ExportLibrary } from '../../export/export-input';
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
    private readonly library: ExportLibrary,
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
    const { entries, destination } = await prepareExportInput(this.library, options);
    const platforms = this.createPlatformResolver(options.overrides);
    return RetroPieExportBuilder.build(this.artwork, this.id, options, destination, platforms, entries);
  }
}
