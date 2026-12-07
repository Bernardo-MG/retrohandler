import type { ExportOptions, ExportReceipt } from '../../../../contracts/plugins/export';
import type { ImageCache } from '../../../components/images';
import type { Exporter } from '../../capabilities/exporter';
import type { ExportInputPreparer } from '../../export';
import { RetroPieExport } from './retropie-export';
import { RetroPiePlatformResolver } from './retropie-platform-resolver';
import { retroPieIdentity } from '../../identities';

type PlatformResolverFactory = (overrides: Readonly<Record<string, string>>) => RetroPiePlatformResolver;

/** Exports RetroPie configuration files; ROMs remain references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = retroPieIdentity.id;
  public readonly name = retroPieIdentity.name;

  constructor(
    private readonly input: ExportInputPreparer,
    private readonly artwork: Pick<ImageCache, 'read' | 'maxImageBytes'>,
    private readonly createPlatformResolver: PlatformResolverFactory = (overrides) =>
      new RetroPiePlatformResolver(overrides)
  ) {}

  public async execute(options: ExportOptions): Promise<ExportReceipt> {
    const { entries, destination } = await this.input.prepare(options);
    const platforms = this.createPlatformResolver(options.overrides);
    return new RetroPieExport(this.artwork, destination, platforms, options, entries).execute();
  }
}
