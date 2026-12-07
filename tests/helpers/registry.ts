import type { RegistryIdentity } from '../../src/contracts/registry-identity';
import { Registry } from '../../src/main/components/registry';

export function registryOf<T extends RegistryIdentity>(
  ...entries: T[]
): Registry<T> {
  const registry = new Registry<T>();
  for (const entry of entries) {
    registry.register(entry);
  }
  return registry;
}
