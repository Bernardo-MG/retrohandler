import { isCapabilityId } from '../../utils/capability-identity';

/** Lookup and discovery without registration authority. */
export interface RegistryView<T> {
  get(id: string): T | undefined;
  list(): readonly T[];
}

/** Independent, explicitly populated registry of named entries. */
export class Registry<T extends { readonly id: string; readonly name: string }> implements RegistryView<T> {
  private readonly entries = new Map<string, T>();

  public register(entry: T): void {
    if (!isCapabilityId(entry.id) || !entry.name.trim()) {
      throw new Error('Invalid registry identity.');
    }
    if (this.entries.has(entry.id)) {
      throw new Error(`Duplicate registry ID: ${entry.id}.`);
    }
    this.entries.set(entry.id, entry);
  }

  public get(id: string): T | undefined {
    return this.entries.get(id);
  }

  public list(): readonly T[] {
    return [...this.entries.values()];
  }
}
