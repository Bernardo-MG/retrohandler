import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../systems';
import { lookupSystem } from '../../systems/platform-lookup';

const defaults = createDefaultSystemCatalogue();

function systemKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

export function libretroPlatform(system: string, catalogue: SystemCatalogue = defaults): string | null {
  const resolved = lookupSystem(system, catalogue);
  const matches = resolved
    ? [resolved]
    : catalogue.list().filter((entry) => {
        const platform = entry.plugins.libretro?.platform;
        return typeof platform === 'string' && systemKey(platform) === systemKey(system);
      });
  const platform = matches.length === 1 ? matches[0].plugins.libretro?.platform : undefined;
  // Only accept a single safe path segment; the HTTP client owns the fixed hosts.
  return typeof platform === 'string' && /^[A-Za-z0-9][A-Za-z0-9 _().+-]{0,199}$/.test(platform)
    ? platform
    : null;
}
