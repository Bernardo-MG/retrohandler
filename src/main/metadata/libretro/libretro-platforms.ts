import { currentSystemCatalogue, type SystemCatalogue } from '../../systems';
import defaultMappings from './default-mappings.json';

function systemKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

export function libretroPlatform(
  system: string,
  catalogue: SystemCatalogue = currentSystemCatalogue(),
  mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
): string | null {
  const mappedPlatform = (id: string) => (Object.hasOwn(mappings, id) ? mappings[id] : undefined);
  const resolved = catalogue.lookup(system);
  const matches = resolved
    ? [resolved]
    : catalogue.list().filter((entry) => {
        const platform = mappedPlatform(entry.id);
        return typeof platform === 'string' && systemKey(platform) === systemKey(system);
      });
  const platform = matches.length === 1 ? mappedPlatform(matches[0].id) : undefined;
  // Only accept a single safe path segment; the HTTP client owns the fixed hosts.
  return typeof platform === 'string' && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(platform)
    ? platform
    : null;
}
