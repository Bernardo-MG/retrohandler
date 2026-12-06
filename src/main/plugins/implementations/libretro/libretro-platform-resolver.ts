import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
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
    const platform = resolved
      ? (Object.hasOwn(mappings, resolved.id) ? mappings[resolved.id] : undefined)
      : LibretroPlatformResolver.findByPlatformName(system, catalogue, mappings);
    return LibretroPlatformResolver.isValidPlatform(platform) ? platform : null;
  }

  private static findByPlatformName(
    system: string,
    catalogue: SystemCatalogue,
    mappings: Readonly<Partial<Record<string, string>>>
  ): string | undefined {
    const key = this.systemKey(system);
    const matches = catalogue.list()
      .filter(({ id }) => Object.hasOwn(mappings, id))
      .map(({ id }) => mappings[id])
      .filter((name): name is string => typeof name === 'string' && this.systemKey(name) === key);
    return matches.length === 1 ? matches[0] : undefined;
  }

  private static systemKey(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' ');
  }
}
