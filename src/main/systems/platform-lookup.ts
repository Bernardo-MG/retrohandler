import { currentSystemCatalogue } from './default-system-catalogue';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

function key(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

/** Resolve stable IDs first, then unique catalogue names. */
export function lookupSystem(value: string, catalogue: SystemCatalogue = currentSystemCatalogue()): SystemDefinition | undefined {
  const exact = catalogue.get(value.trim().toLowerCase());
  if (exact) {
    return exact;
  }
  const normalized = key(value);
  const matches = catalogue.list().filter((system) =>
    key(system.name) === normalized
  );
  return matches.length === 1 ? matches[0] : undefined;
}
