import type { LibraryEntry } from '../../../../shared';
import type { ImageCache } from '../../../components/images';
import type { Exporter, ExportTargetOptions } from '../../capabilities/exporter';
import type { ExportDefinition } from '../../capabilities/export-definition';
import { RetroPieDefinitionBuilder } from './retropie-definition-builder';
import { RetroPieLayout } from './retropie-layout';

type LayoutFactory = (overrides: Readonly<Record<string, string>>) => RetroPieLayout;

/** Prepares RetroPie configuration files; ROMs remain references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = 'retropie';
  public readonly name = 'RetroPie';

  constructor(
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    private readonly createLayout: LayoutFactory = (overrides) => new RetroPieLayout(overrides)
  ) {}

  public prepareDefinition(
    entries: readonly LibraryEntry[],
    options: ExportTargetOptions
  ): Promise<ExportDefinition> {
    const layout = this.createLayout(options.overrides);
    return RetroPieDefinitionBuilder.build(this.artwork, options, layout, entries);
  }
}
