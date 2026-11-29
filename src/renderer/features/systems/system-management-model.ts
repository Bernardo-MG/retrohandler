import type { SystemCatalogueDefinition, SystemDefinition } from '../../../main/systems/system-definition';

export function newSystem(catalogue: SystemCatalogueDefinition): SystemDefinition {
  let number = 1;
  while (catalogue.systems.some((system) => system.id === `custom-${number}`)) {
    number++;
  }
  return {
    id: `custom-${number}`,
    name: `Custom system ${number}`,
    manufacturer: null,
    enabled: true,
    aliases: [],
    scanning: { directories: [], extensions: [] },
    identification: { extensions: [] },
    plugins: {}
  };
}

export function replaceSystem(
  catalogue: SystemCatalogueDefinition,
  replacement: SystemDefinition
): SystemCatalogueDefinition {
  return {
    ...catalogue,
    systems: catalogue.systems.map((system) => (system.id === replacement.id ? replacement : system))
  };
}

export function parseList(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}
