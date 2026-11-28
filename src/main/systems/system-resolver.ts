import path from 'node:path';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

function directoryKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function unique(systems: readonly SystemDefinition[]): SystemDefinition | undefined {
  return systems.length === 1 ? systems[0] : undefined;
}

/** Resolve scanning hints, not verified ROM identity. */
export class SystemResolver {
  private readonly enabled: readonly SystemDefinition[];

  constructor(catalogue: SystemCatalogue) {
    this.enabled = catalogue.list().filter((system) => system.enabled);
  }

  public resolve(relativePath: string): SystemDefinition | undefined {
    for (const part of relativePath.split(/[\\/]/).slice(0, -1)) {
      const key = directoryKey(part);
      if (!key) {
        continue;
      }
      const matches = this.enabled.filter((system) =>
        system.scanning.directories.some((directory) => directoryKey(directory) === key)
      );
      if (matches.length) {
        return unique(matches);
      }
    }
    const extension = path.extname(relativePath).toLowerCase();
    return unique(this.enabled.filter((system) => system.scanning.extensions.includes(extension)));
  }
}
