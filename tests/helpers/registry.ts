import { Registry } from '../../src/main/components/registry';

export function registryOf<T extends { readonly id: string; readonly name: string }>(
  ...entries: T[]
): Registry<T> {
  const registry = new Registry<T>();
  for (const entry of entries) {
    registry.register(entry);
  }
  return registry;
}
