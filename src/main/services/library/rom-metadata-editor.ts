import type { RomMetadataEditor } from '../../contracts/rom-metadata';
import type { RomMetadataRepository } from '../../../domain/repositories/rom-metadata';
import type { ReferenceCatalogueReader } from '../../../domain/repositories/reference-catalogues';
import type { MetadataPatch, MetadataUpdateMode } from '../../../domain/services/metadata-update-data';
import type { RomMetadataDetails } from '../../../contracts/rom-metadata';

export class LibraryMetadataEditor implements RomMetadataEditor {
  constructor(
    private readonly repository: RomMetadataRepository,
    private readonly selection: { listRomIds(systemId: string | null): string[] },
    private readonly references: ReferenceCatalogueReader
  ) {}

  public find(romId: string): RomMetadataDetails | null {
    const result = this.repository.find(romId);
    return result ? this.details(result) : null;
  }

  public update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): RomMetadataDetails {
    return this.details(this.repository.update(romId, patch, mode));
  }

  public listRomIds(systemId: string | null): string[] {
    return this.selection.listRomIds(systemId);
  }

  public referenceCatalogues() {
    return this.references.referenceCatalogues();
  }

  private details({
    rom,
    metadata
  }: NonNullable<ReturnType<RomMetadataRepository['find']>>): RomMetadataDetails {
    const { id, systemId, entryName, title, version } = rom.toData();
    return { romId: id, systemId, entryName, title, version, ...metadata.toData() };
  }
}
