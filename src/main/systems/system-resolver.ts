import path from 'node:path';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

/** Resolve scanning hints, not verified ROM identity. */
export class SystemResolver {
  private readonly systems: readonly SystemDefinition[];

  constructor(catalogue: SystemCatalogue) {
    this.systems = catalogue.list();
  }

  public resolve(relativePath: string): SystemDefinition | undefined {
    const extension = path.extname(relativePath).toLowerCase();
    const matches = this.systems.filter((system) => system.extensions.includes(extension));
    return matches.length === 1 ? matches[0] : undefined;
  }
}
