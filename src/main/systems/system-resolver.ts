import path from 'node:path';
import type { SystemCatalogue } from './system-catalogue';
import type { SystemDefinition } from './system-definition';

/** Resolve scanning hints, not verified ROM identity. */
export class SystemResolver {
  constructor(private readonly catalogue: SystemCatalogue) {}

  public resolve(relativePath: string): SystemDefinition | undefined {
    return this.catalogue.systemForExtension(path.extname(relativePath));
  }
}
