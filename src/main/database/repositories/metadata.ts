import type { BulkSystemSelection } from '../../../shared';
import type { GameMetadata, GameMetadataInput } from '../../../contracts/metadata';
import type {
  ArtworkReferences,
  MetadataRepository,
  SystemOverrideRepository
} from '../../contracts/persistence';
import { isImageId } from '../../components/images';
import { isRegistryId } from '../../components/registry';
import { isProviderRecordId } from '../../components/validation/provider-record-id';
import { isSystemId } from '../../../contracts/system-id';
import { DatabaseConnection } from '../database-connection';
import { QueryExecutor } from '../sql/query-executor';
import { isLibraryFilter, isRomTarget, type LibraryFilter, type RomTarget } from '../../../contracts/library';
import { buildFilter } from './library-filter';

type BulkTargetRow = {
  romId: string;
  name: string;
};

class SqliteMetadataRepository implements MetadataRepository, SystemOverrideRepository, ArtworkReferences {
  constructor(private readonly executor: QueryExecutor) {}

  public saveMetadata(romId: string, metadata: GameMetadataInput): GameMetadata {
    if (
      !metadata.title.trim() ||
      metadata.title.length > 200 ||
      metadata.description.length > 4000 ||
      [metadata.released, metadata.developer, metadata.publisher, metadata.genre].some(
        (value) => value.length > 200
      ) ||
      !isRegistryId(metadata.provider) ||
      (metadata.providerId !== null && !isProviderRecordId(metadata.providerId)) ||
      (metadata.providerSlug !== null && !/^[a-z0-9-]{1,150}$/.test(metadata.providerSlug)) ||
      (metadata.artworkId !== undefined && metadata.artworkId !== null && !isImageId(metadata.artworkId)) ||
      (metadata.systemOverride !== undefined &&
        metadata.systemOverride !== null &&
        !isSystemId(metadata.systemOverride))
    ) {
      throw new Error('Invalid game metadata.');
    }
    // FK guarantees that the target is an indexed ROM. Never writes to ROM folders.
    const exists = this.executor.findOne<{ found: number }>('roms.exists', romId);
    if (!exists) {
      throw new Error('Game not found in the library.');
    }
    const previous = this.executor.findOne<{
      artworkId: string | null;
      systemOverride: string | null;
    }>('metadata.getAssignments', romId);
    const artworkId = metadata.artworkId === undefined ? (previous?.artworkId ?? null) : metadata.artworkId;
    const systemOverride =
      metadata.systemOverride === undefined
        ? (previous?.systemOverride ?? null)
        : metadata.systemOverride;
    const input = { ...metadata, title: metadata.title.trim(), artworkId, systemOverride };
    this.executor.execute(
      'metadata.saveMetadata',
      romId,
      input.title,
      input.description,
      input.released,
      input.developer,
      input.publisher,
      input.genre,
      input.provider,
      input.providerId,
      input.providerSlug,
      input.artworkId,
      systemOverride
    );
    return { romId, ...input };
  }

  /** Update only the system override; preserve other metadata fields. */
  public bulkAssignSystem(selection: BulkSystemSelection, systemOverride: string | null): number {
    if (systemOverride !== null && !isSystemId(systemOverride)) {
      throw new Error('Invalid system assignment.');
    }
    return this.executor.transaction(() => {
      const targets = this.resolveTargets(selection);
      for (const target of targets) {
        // Clearing does not create unnecessary metadata records.
        if (systemOverride === null) {
          this.executor.execute('metadata.updateSystemOverride', null, target.romId);
        } else {
          this.executor.execute(
            'metadata.insertSystemOverride',
            target.romId,
            target.name || 'Untitled',
            systemOverride
          );
        }
      }
      return targets.length;
    });
  }

  public getReferencedArtworkIds(): Set<string> {
    const rows = this.executor.findAll<{ id: string }>('metadata.referencedArtwork');
    return new Set(rows.map((row) => row.id));
  }

  private resolveTargets(selection: BulkSystemSelection): BulkTargetRow[] {
    if (selection.scope === 'selected') {
      return this.selectedTargets(selection.targets);
    }
    if (selection.scope === 'filtered') {
      return this.filteredTargets(selection.filter);
    }
    throw new Error('Invalid bulk selection.');
  }

  private selectedTargets(selection: readonly RomTarget[]): BulkTargetRow[] {
    if (!Array.isArray(selection) || selection.length > 5000) {
      throw new Error('Too many selected ROMs.');
    }
    const targets = new Map<string, BulkTargetRow>();
    for (const target of selection) {
      if (!isRomTarget(target)) {
        throw new Error('Invalid ROM target.');
      }
      if (!targets.has(target.romId)) {
        const row = this.executor.findOne<BulkTargetRow>('roms.findTarget', target.romId);
        if (!row) {
          throw new Error('Selected ROM no longer exists. Refresh the library.');
        }
        targets.set(target.romId, row);
      }
    }
    return [...targets.values()];
  }

  private filteredTargets(filter: LibraryFilter): BulkTargetRow[] {
    if (!isLibraryFilter(filter)) {
      throw new Error('Invalid bulk filter.');
    }
    const { where, params } = buildFilter(this.executor, filter);
    const sql = this.executor.render('library.bulkTargets', { where });
    const targets = this.executor.findAll<BulkTargetRow>({ sql }, ...params);
    if (targets.length > 250000) {
      throw new Error('Too many matching ROMs; narrow the filter.');
    }
    return targets;
  }
}

export function createMetadataRepository(
  database: DatabaseConnection
): MetadataRepository & SystemOverrideRepository & ArtworkReferences {
  return new SqliteMetadataRepository(DatabaseConnection.executorFor(database));
}
