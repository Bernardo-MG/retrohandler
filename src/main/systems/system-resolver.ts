import path from 'node:path';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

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
    const extension = path.extname(relativePath).toLowerCase();
    return unique(this.enabled.filter((system) => system.extensions.includes(extension)));
  }
}
