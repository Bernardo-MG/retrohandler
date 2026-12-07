import type { SystemCatalogueDefinition, SystemDefinition } from './system-definition';
import { validateSystemCatalogue } from './system-validator';

/** A validated catalogue snapshot indexed by stable system ID and ROM extension. */
export class SystemCatalogue {
  private readonly definition: SystemCatalogueDefinition;
  private readonly byId: ReadonlyMap<string, SystemDefinition>;

  private readonly byLegacyLabel = new Map<string, string | null>();
  private readonly byExtension = new Map<string, SystemDefinition | null>();

  constructor(definition: unknown) {
    this.definition = validateSystemCatalogue(definition);
    this.byId = new Map(this.definition.systems.map((system) => [system.id, system]));
    for (const system of this.definition.systems) {
      for (const label of [system.id, system.name]) {
        const key = SystemCatalogue.normalizeLegacyLabel(label);
        if (!key) {
          continue;
        }
        const previous = this.byLegacyLabel.get(key);
        this.byLegacyLabel.set(key, previous === undefined || previous === system.id ? system.id : null);
      }
      for (const extension of system.extensions) {
        // A shared extension is supported, but cannot identify a unique system.
        this.byExtension.set(extension, this.byExtension.has(extension) ? null : system);
      }
    }
  }

  public get(id: string): SystemDefinition | undefined {
    return this.byId.get(id);
  }

  public supportsExtension(extension: string): boolean {
    return this.byExtension.has(extension.toLowerCase());
  }

  public systemForExtension(extension: string): SystemDefinition | undefined {
    return this.byExtension.get(extension.toLowerCase()) ?? undefined;
  }

  /** Resolve stable IDs first, then unique catalogue names. */
  public lookup(value: string): SystemDefinition | undefined {
    const exact = this.get(value.trim().toLowerCase());
    if (exact) {
      return exact;
    }
    const normalized = SystemCatalogue.normalizeName(value);
    const matches = this.list().filter((system) => SystemCatalogue.normalizeName(system.name) === normalized);
    return matches.length === 1 ? matches[0] : undefined;
  }

  /** Resolve persisted labels conservatively, including punctuation-insensitive legacy aliases. */
  public legacySystemId(label: string | null): string | null {
    if (label === null) {
      return null;
    }
    return this.byLegacyLabel.get(SystemCatalogue.normalizeLegacyLabel(label)) ?? null;
  }

  private static normalizeLegacyLabel(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  public list(): readonly SystemDefinition[] {
    return this.definition.systems;
  }

  public snapshot(): SystemCatalogueDefinition {
    return this.definition;
  }

  public static normalizeName(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' ');
  }
}
