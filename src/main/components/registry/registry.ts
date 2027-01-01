import { isRegistryId } from './registry-id';
interface RegistryIdentity {
  readonly id: string;
  readonly name: string;
}

/** Lookup and discovery without registration authority. */
export interface RegistryView<T extends RegistryIdentity> {
  get(id: string): T | undefined;
  require(id: string, message?: string): T;
  list(): readonly T[];
  identities(): RegistryIdentity[];
}

/** Independent, explicitly populated registry of named entries. */
export class Registry<T extends RegistryIdentity> implements RegistryView<T> {

  private readonly entries = new Map<string, T>();

  // Public methods

  public get(id: string): T | undefined {
    return this.entries.get(id);
  }

  public identities(): RegistryIdentity[] {
    return this.list().map(({ id, name }) => ({ id, name }));
  }

  public list(): readonly T[] {
    return [...this.entries.values()];
  }

  public register(entry: T): void {
    if (!isRegistryId(entry.id) || !entry.name.trim()) {
      throw new Error('Invalid registry identity.');
    }
    if (this.entries.has(entry.id)) {
      throw new Error(`Duplicate registry ID: ${entry.id}.`);
    }
    this.entries.set(entry.id, entry);
  }

  public require(id: string, message = `Unknown registry entry: ${id}.`): T {
    const entry = this.get(id);
    if (entry === undefined) {
      throw new Error(message);
    }
    return entry;
  }

}
