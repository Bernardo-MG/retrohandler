import {
  METADATA_FIELDS,
  type CollectionMetadata,
  type MetadataPatch,
  type MetadataUpdateMode,
  type ReferenceCatalogues,
  type ReferenceValue
} from '../../../contracts/collection-metadata';
import type { CollectionMetadataRepository } from '../../contracts/collection-metadata';
import {
  companyKey,
  companyName,
  isMaxPlayers,
  isReleaseDate,
  optionalMetadataText
} from '../../contracts/metadata-values';
import type { QueryExecutor } from '../../components/sqlite';

const NAMESPACE = 'collection-metadata';
const REFERENCES = [
  { field: 'genres', list: 'listGenres', clear: 'clearGenres', insert: 'addGenre' },
  { field: 'regions', list: 'listRegions', clear: 'clearRegions', insert: 'addRegion' },
  { field: 'languages', list: 'listLanguages', clear: 'clearLanguages', insert: 'addLanguage' }
] as const;
const COMPANIES = [
  { field: 'developers', clear: 'clearDevelopers', insert: 'addDeveloper' },
  { field: 'publishers', clear: 'clearPublishers', insert: 'addPublisher' }
] as const;

type ScalarMetadata = Omit<
  CollectionMetadata,
  'genres' | 'regions' | 'languages' | 'developers' | 'publishers'
>;
type Company = { id: number; name: string };

/** Manage release metadata and reference associations in a single transaction. */
export class SqliteCollectionMetadataRepository implements CollectionMetadataRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public find(romId: string): CollectionMetadata | null {
    const row = this.executor.findOne<ScalarMetadata>(`${NAMESPACE}.findMetadata`, romId);
    if (!row) {
      return null;
    }
    return {
      ...row,
      genres: this.codes('romGenres', romId),
      regions: this.codes('romRegions', romId),
      languages: this.codes('romLanguages', romId),
      developers: this.names('romDevelopers', romId),
      publishers: this.names('romPublishers', romId)
    };
  }

  public listRomIds(systemId: string | null): string[] {
    return this.executor
      .findAll<{ id: string }>(`${NAMESPACE}.listRomIds`, systemId, systemId)
      .map(({ id }) => id);
  }

  public referenceCatalogues(): ReferenceCatalogues {
    return {
      genres: this.references('listGenres'),
      regions: this.references('listRegions'),
      languages: this.references('listLanguages')
    };
  }

  public update(
    romId: string,
    patch: MetadataPatch,
    mode: MetadataUpdateMode = 'replace'
  ): CollectionMetadata {
    if (mode !== 'replace' && mode !== 'fill-missing') {
      throw new Error('Invalid metadata update mode.');
    }
    if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
      throw new Error('Unknown metadata field.');
    }
    return this.executor.transaction(() => {
      const current = this.requireMetadata(romId);
      this.updateScalars(current, patch, mode);
      for (const reference of REFERENCES) {
        const values = patch[reference.field];
        if (values !== undefined && (mode === 'replace' || current[reference.field].length === 0)) {
          this.replaceReferences(romId, reference, values);
        }
      }
      this.updateCompanies(current, patch, mode);
      return this.requireMetadata(romId);
    });
  }

  private requireMetadata(romId: string): CollectionMetadata {
    const metadata = this.find(romId);
    if (!metadata) {
      throw new Error('ROM not found in the collection.');
    }
    return metadata;
  }

  private updateScalars(current: CollectionMetadata, patch: MetadataPatch, mode: MetadataUpdateMode): void {
    const title =
      patch.title !== undefined && mode === 'replace' ? optionalMetadataText(patch.title) : current.title;
    if (!title) {
      throw new Error('ROM title must not be empty.');
    }
    const version = this.textValue(current.version, patch.version, mode);
    const description = this.textValue(current.description, patch.description, mode);
    const releaseDate = this.textValue(current.releaseDate, patch.releaseDate, mode);
    if (releaseDate !== null && !isReleaseDate(releaseDate)) {
      throw new Error('Invalid release date.');
    }
    const maxPlayers =
      patch.maxPlayers !== undefined && (mode === 'replace' || current.maxPlayers === null)
        ? patch.maxPlayers
        : current.maxPlayers;
    if (maxPlayers !== null && !isMaxPlayers(maxPlayers)) {
      throw new Error('Maximum players must be a positive integer.');
    }
    if (title !== current.title || version !== current.version) {
      this.executor.execute(`${NAMESPACE}.updateRom`, title, version, current.romId);
    }
    if (description === null && releaseDate === null && maxPlayers === null) {
      this.executor.execute(`${NAMESPACE}.deleteMetadata`, current.romId);
    } else if (
      description !== current.description ||
      releaseDate !== current.releaseDate ||
      maxPlayers !== current.maxPlayers
    ) {
      this.executor.execute(`${NAMESPACE}.saveMetadata`, current.romId, description, releaseDate, maxPlayers);
    }
  }

  private textValue(
    current: string | null,
    input: string | null | undefined,
    mode: MetadataUpdateMode
  ): string | null {
    return input !== undefined && (mode === 'replace' || current === null)
      ? optionalMetadataText(input)
      : current;
  }

  private replaceReferences(
    romId: string,
    reference: (typeof REFERENCES)[number],
    values: readonly string[]
  ): void {
    if (!Array.isArray(values)) {
      throw new Error(`Invalid ${reference.field}.`);
    }
    const known = new Set(this.references(reference.list).map(({ code }) => code));
    const codes = new Set(values);
    for (const code of codes) {
      if (!known.has(code)) {
        throw new Error(`Unknown ${reference.field} code: ${String(code)}`);
      }
    }
    this.executor.execute(`${NAMESPACE}.${reference.clear}`, romId);
    for (const code of codes) {
      this.executor.execute(`${NAMESPACE}.${reference.insert}`, romId, code);
    }
  }

  private updateCompanies(current: CollectionMetadata, patch: MetadataPatch, mode: MetadataUpdateMode): void {
    const selected = COMPANIES.filter(
      ({ field }) => patch[field] !== undefined && (mode === 'replace' || current[field].length === 0)
    );
    if (!selected.length) {
      return;
    }
    const known = new Map(
      this.executor
        .findAll<Company>(`${NAMESPACE}.listCompanies`)
        .map((company) => [companyKey(company.name), company.id])
    );
    for (const association of selected) {
      const values = patch[association.field];
      if (!Array.isArray(values)) {
        throw new Error(`Invalid ${association.field}.`);
      }
      const ids = new Set(values.map((value: string) => this.companyId(value, known)));
      this.executor.execute(`${NAMESPACE}.${association.clear}`, current.romId);
      for (const id of ids) {
        this.executor.execute(`${NAMESPACE}.${association.insert}`, current.romId, id);
      }
    }
    this.executor.execute('collection.deleteUnusedCompanies');
  }

  private companyId(value: string, known: Map<string, number>): number {
    const name = companyName(value);
    const key = companyKey(name);
    const existing = known.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const { id } = this.executor.findRequired<{ id: number }>(`${NAMESPACE}.insertCompany`, name);
    known.set(key, id);
    return id;
  }

  private references(query: string): ReferenceValue[] {
    return this.executor
      .findAll<ReferenceValue>(`${NAMESPACE}.${query}`)
      .map(({ code, name }) => ({ code, name }));
  }

  private codes(query: string, romId: string): string[] {
    return this.executor.findAll<{ code: string }>(`${NAMESPACE}.${query}`, romId).map(({ code }) => code);
  }

  private names(query: string, romId: string): string[] {
    return this.executor.findAll<{ name: string }>(`${NAMESPACE}.${query}`, romId).map(({ name }) => name);
  }
}
