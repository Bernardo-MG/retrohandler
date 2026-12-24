import {
  validateMetadataUpdate,
  type RomMetadataDetails,
  type RomMetadataFields,
  type MetadataPatch,
  type MetadataUpdateMode,
  type ReferenceCatalogues
} from '../../../contracts/rom-metadata';
import { Rom, type RomData } from '../../../domain/model/rom';
import { Company } from '../../../domain/model/company';
import { type ReferenceValue } from '../../../domain/model/reference-value';
import type { RomMetadataRepository } from '../../contracts/rom-metadata';
import { resolveMetadataUpdate } from '../../../domain/services/metadata-values';
import type { QueryExecutor } from '../../components/sqlite';

const NAMESPACE = 'rom-metadata';
const REFERENCES = [
  { field: 'genres', clear: 'clearGenres', insert: 'addGenre' },
  { field: 'regions', clear: 'clearRegions', insert: 'addRegion' },
  { field: 'languages', clear: 'clearLanguages', insert: 'addLanguage' }
] as const;
const COMPANIES = [
  { field: 'developers', clear: 'clearDevelopers', insert: 'addDeveloper' },
  { field: 'publishers', clear: 'clearPublishers', insert: 'addPublisher' }
] as const;

type ScalarMetadata = Omit<
  RomMetadataDetails,
  'genres' | 'regions' | 'languages' | 'developers' | 'publishers'
>;

/** Manage release metadata and reference associations in a single transaction. */
export class SqliteRomMetadataRepository implements RomMetadataRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public find(romId: string): RomMetadataDetails | null {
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
  ): RomMetadataDetails {
    validateMetadataUpdate(patch, mode);
    return this.executor.transaction(() => {
      const current = this.requireMetadata(romId);
      const { values: updated, associations } = resolveMetadataUpdate(
        new Rom(this.executor.findRequired<RomData>('rom.findRom', current.romId)),
        current,
        patch,
        mode,
        this.referenceCatalogues()
      );
      this.updateScalars(current, updated);
      for (const reference of REFERENCES) {
        const values = associations[reference.field];
        if (values !== undefined) {
          this.replaceReferences(romId, reference, values);
        }
      }
      this.updateCompanies(romId, associations);
      return this.requireMetadata(romId);
    });
  }

  private requireMetadata(romId: string): RomMetadataDetails {
    const metadata = this.find(romId);
    if (!metadata) {
      throw new Error('ROM not found in the library.');
    }
    return metadata;
  }

  private updateScalars(current: RomMetadataDetails, updated: RomMetadataFields): void {
    const { title, version, description, releaseDate, maxPlayers } = updated;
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

  private replaceReferences(
    romId: string,
    reference: (typeof REFERENCES)[number],
    values: readonly string[]
  ): void {
    this.executor.execute(`${NAMESPACE}.${reference.clear}`, romId);
    for (const code of values) {
      this.executor.execute(`${NAMESPACE}.${reference.insert}`, romId, code);
    }
  }

  private updateCompanies(
    romId: string,
    associations: Partial<Pick<RomMetadataFields, 'developers' | 'publishers'>>
  ): void {
    const selected = COMPANIES.flatMap((association) => {
      const names = associations[association.field];
      return names === undefined ? [] : [{ ...association, names }];
    });
    if (!selected.length) {
      return;
    }
    const known = new Map(
      this.executor
        .findAll<{ id: number; name: string }>(`${NAMESPACE}.listCompanies`)
        .map((company) => [new Company(company.id, company.name).key, company.id])
    );
    for (const association of selected) {
      const ids = association.names.map((name) => this.companyId(new Company(null, name), known));
      this.executor.execute(`${NAMESPACE}.${association.clear}`, romId);
      for (const id of ids) {
        this.executor.execute(`${NAMESPACE}.${association.insert}`, romId, id);
      }
    }
    this.executor.execute('rom.deleteUnusedCompanies');
  }

  private companyId({ name, key }: Company, known: Map<string, number>): number {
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
    return this.executor
      .findAll<{ id: number; name: string }>(`${NAMESPACE}.${query}`, romId)
      .map(({ name }) => name);
  }
}
