import { isExportFolderMapping } from '../../../../contracts/plugins/export';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';

/** Resolve configured system IDs and per-export overrides to RetroPie folders. */
export class RetroPiePlatformResolver {
  constructor(
    private readonly overrides: Readonly<Record<string, string>>,
    private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    private readonly mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ) {}

  /** Unknown platforms require an explicit override. */
  public resolve(system: string): string | null {
    const mappedSystem = this.lookupPlatform(system);
    return isExportFolderMapping(mappedSystem) ? mappedSystem : null;
  }

  private lookupPlatform(system: string): string | undefined {
    if (Object.hasOwn(this.overrides, system)) {
      return this.overrides[system];
    }
    const resolved = this.catalogue.lookup(system);
    const folder =
      resolved && Object.hasOwn(this.mappings, resolved.id) ? this.mappings[resolved.id] : undefined;
    return typeof folder === 'string' ? folder : undefined;
  }
}
