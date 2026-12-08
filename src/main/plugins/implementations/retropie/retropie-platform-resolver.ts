import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';

/** Resolve validated system mappings for one RetroPie export. */
export class RetroPiePlatformResolver {
  private readonly overrides: Readonly<Record<string, string>>;
  private readonly mappings: Readonly<Partial<Record<string, string>>>;

  constructor(
    overrides: Readonly<Record<string, string>>,
    private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = defaultMappings
  ) {
    this.overrides = Object.assign(Object.create(null), overrides);
    this.mappings = Object.assign(Object.create(null), mappings);
  }

  public resolveSystem(system: string): string | undefined {
    if (system in this.overrides) {
      return this.overrides[system];
    }

    const id = this.catalogue.lookup(system)?.id;
    return id ? this.mappings[id] : undefined;
  }
}
