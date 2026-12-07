import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';

/** Resolve configured system mappings for one RetroPie export. */
export class RetroPiePlatformResolver {
  private readonly overrides: Readonly<Record<string, string>>;
  private readonly mappings: Readonly<Partial<Record<string, string>>>;

  constructor(
    overrides: Readonly<Record<string, string>>,
    private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ) {
    this.overrides = Object.assign(Object.create(null), overrides);
    this.mappings = Object.assign(Object.create(null), mappings);
  }

  public resolveSystem(system: string): string | undefined {
    if (system in this.overrides) {
      const folder = this.overrides[system];
      return isExportFolderMapping(folder) ? folder : undefined;
    }

    const id = this.catalogue.lookup(system)?.id;
    const folder = id ? this.mappings[id] : undefined;
    return isExportFolderMapping(folder) ? folder : undefined;
  }
}
