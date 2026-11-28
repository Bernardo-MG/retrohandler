import { createDefaultSystemCatalogue } from '../systems';

const catalogue = createDefaultSystemCatalogue();

function key(label: string): string {
  return label.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Resolve legacy labels without changing custom or ambiguous assignments. */
export function systemId(label: string | null): string | null {
  if (label === null) {
    return null;
  }
  const normalized = key(label);
  if (!normalized) {
    return null;
  }
  const matches = catalogue.list().filter((system) =>
    [system.id, system.name, ...system.aliases].some((alias) => key(alias) === normalized)
  );
  return matches.length === 1 ? matches[0].id : null;
}
