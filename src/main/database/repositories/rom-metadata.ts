import { Rom, type RomData } from '../../../domain/model/rom';
import { Company } from '../../../domain/model/company';
import type { RomMetadataRepository } from '../../../domain/repositories/rom-metadata';
import { RomMetadata } from '../../../domain/model/rom-metadata';
import type {
  MetadataPatch,
  MetadataUpdateMode,
  MetadataValues
} from '../../../domain/services/metadata-update-data';
import { SqliteCompanyRepository } from './company';
import { SqliteReferenceCatalogueReader } from './reference-catalogues';
import type { CompanyRepository } from '../../../domain/repositories/company';
import type { ReferenceCatalogueReader } from '../../../domain/repositories/reference-catalogues';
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
  MetadataValues & { romId: string },
  'genres' | 'regions' | 'languages' | 'developers' | 'publishers'
>;

/** Manage release metadata and reference associations in a single transaction. */
export class SqliteRomMetadataRepository implements RomMetadataRepository {

  constructor(
    private readonly executor: QueryExecutor,
    private readonly companies: CompanyRepository = new SqliteCompanyRepository(executor),
    private readonly references: ReferenceCatalogueReader = new SqliteReferenceCatalogueReader(executor)
  ) {}

  // Public methods

  public find(romId: string): { rom: Rom; metadata: RomMetadata } | null {
    const row = this.executor.findOne<ScalarMetadata>(`${NAMESPACE}.findMetadata`, romId);
    if (!row) {
      return null;
    }
    const rom = new Rom(this.executor.findRequired<RomData>('rom.findRom', romId));
    const metadata = new RomMetadata(
      {
        ...row,
        genres: this.codes('romGenres', romId),
        regions: this.codes('romRegions', romId),
        languages: this.codes('romLanguages', romId),
        developers: this.companySelection('romDevelopers', romId),
        publishers: this.companySelection('romPublishers', romId)
      },
      this.references.referenceCatalogues()
    );
    return { rom, metadata };
  }

  public listRomIds(systemId: string | null): string[] {
    return this.executor
      .findAll<{ id: string }>(`${NAMESPACE}.listRomIds`, systemId, systemId)
      .map(({ id }) => id);
  }

  public update(
    romId: string,
    patch: MetadataPatch,
    mode: MetadataUpdateMode = 'replace'
  ): { rom: Rom; metadata: RomMetadata } {
    return this.executor.transaction(() => {
      const existing = this.requireMetadata(romId);
      const current = { ...existing.metadata.toData(), ...existing.rom.toData(), romId };
      const { values: updated, associations } = resolveMetadataUpdate(
        existing.rom,
        current,
        patch,
        mode,
        this.references.referenceCatalogues()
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

  // Private methods

  private codes(query: string, romId: string): string[] {
    return this.executor.findAll<{ code: string }>(`${NAMESPACE}.${query}`, romId).map(({ code }) => code);
  }

  private companySelection(query: string, romId: string): Company[] {
    return this.executor
      .findAll<{ id: number; name: string }>(`${NAMESPACE}.${query}`, romId)
      .map(({ id, name }) => new Company(id, name));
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

  private requireMetadata(romId: string): { rom: Rom; metadata: RomMetadata } {
    const metadata = this.find(romId);
    if (!metadata) {
      throw new Error('ROM not found in the library.');
    }
    return metadata;
  }

  private updateCompanies(
    romId: string,
    associations: Partial<Pick<MetadataValues, 'developers' | 'publishers'>>
  ): void {
    const selected = COMPANIES.flatMap((association) => {
      const names = associations[association.field];
      return names === undefined ? [] : [{ ...association, names }];
    });
    if (!selected.length) {
      return;
    }
    for (const association of selected) {
      const companies = this.companies.resolve(Company.selection(association.names, association.field));
      this.executor.execute(`${NAMESPACE}.${association.clear}`, romId);
      for (const company of companies) {
        this.executor.execute(`${NAMESPACE}.${association.insert}`, romId, company.id);
      }
    }
    this.companies.removeUnused();
  }

  private updateScalars(current: MetadataValues & { romId: string }, updated: MetadataValues): void {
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

}
