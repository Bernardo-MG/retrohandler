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
    const mappedPlatform = (id: string) => (Object.hasOwn(mappings, id) ? mappings[id] : undefined);
    const resolved = catalogue.lookup(system);
    const matches = resolved
      ? [resolved]
      : catalogue.list().filter((entry) => {
          const platform = mappedPlatform(entry.id);
          return (
            typeof platform === 'string' &&
            LibretroPlatformResolver.systemKey(platform) === LibretroPlatformResolver.systemKey(system)
          );
        });
    const platform = matches.length === 1 ? mappedPlatform(matches[0].id) : undefined;
    // Only accept a single safe path segment; the HTTP client owns the fixed hosts.
    return LibretroPlatformResolver.isValidPlatform(platform) ? platform : null;
  }

  private static systemKey(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' ');
  }
}
