import { createDefaultSystemCatalogue, SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';
import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

export class LibretroPlatformResolver {
  public static isValidPlatform(value: unknown): value is string {
    return isSafeUrlPathSegment(value) && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(value);
  }

  public static resolve(
    system: string,
    catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ): string | null {
    const resolved = catalogue.lookup(system);
    if (resolved) {
      const platform = Object.hasOwn(mappings, resolved.id) ? mappings[resolved.id] : undefined;
      return LibretroPlatformResolver.isValidPlatform(platform) ? platform : null;
    }

    const platform = LibretroPlatformResolver.findByPlatformName(system, catalogue, mappings);
    return LibretroPlatformResolver.isValidPlatform(platform) ? platform : null;
  }

  private static findByPlatformName(
    system: string,
    catalogue: SystemCatalogue,
    mappings: Readonly<Partial<Record<string, string>>>
  ): string | undefined {
    const key = SystemCatalogue.normalizeName(system);
    let match: string | undefined;
    for (const { id } of catalogue.list()) {
      const name = Object.hasOwn(mappings, id) ? mappings[id] : undefined;
      if (typeof name !== 'string' || SystemCatalogue.normalizeName(name) !== key) {
        continue;
      }
      if (match !== undefined) {
        return undefined;
      }
      match = name;
    }
    return match;
  }
}
