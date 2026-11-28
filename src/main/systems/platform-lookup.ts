import { createDefaultSystemCatalogue } from './default-system-catalogue';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

const defaults = createDefaultSystemCatalogue();

function key(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

/** Resolve stable IDs first, then unique catalogue names or aliases. */
export function lookupSystem(value: string, catalogue: SystemCatalogue = defaults): SystemDefinition | undefined {
  const exact = catalogue.get(value.trim().toLowerCase());
  if (exact) {
    return exact;
  }
  const normalized = key(value);
  const matches = catalogue.list().filter((system) =>
    [system.name, ...system.aliases].some((alias) => key(alias) === normalized)
  );
  return matches.length === 1 ? matches[0] : undefined;
}
