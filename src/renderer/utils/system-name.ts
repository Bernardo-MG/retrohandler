import type { SystemDefinition } from '../../contracts/systems';

export function systemName(systems: readonly SystemDefinition[], id: string): string {
  return systems.find((system) => system.id === id)?.name ?? id;
}
