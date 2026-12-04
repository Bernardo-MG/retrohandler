import path from 'node:path';
import type { CollectionInfo, ScanResult, ScanWarning } from '../../../shared';
import type { CollectionRepository } from '../../contracts/persistence';
import type { SystemCatalogue } from '../../systems';
import { DatabaseConnection } from '../database-connection';
import { QueryExecutor } from '../sql/query-executor';
import { systemId } from '../system-identity';

type CollectionListRow = Omit<CollectionInfo, 'warningCount'> & {
  warningsJson: string;
};

type RomRow = {
  id: string;
  name: string;
  system: string;
  system_id: string | null;
  relative_path: string;
  extension: string;
  bytes: number;
};

export class SqliteCollectionRepository implements CollectionRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly catalogue: () => SystemCatalogue
  ) {}

  public saveScan(result: ScanResult): void {
    const catalogue = this.catalogue();
    this.executor.transaction(() => {
      this.executor.execute(
        'collections.upsertCollection',
        result.source,
        result.scannedAt,
        result.ignored,
        JSON.stringify(result.warnings ?? [])
      );
      const old = new Map(
        this.executor
          .findAll<RomRow>('roms.existingRows', result.source)
          .map((row) => [row.relative_path, row])
      );
      for (const game of result.games) {
        const id = systemId(game.system, catalogue);
        const previous = old.get(game.relativePath);
        old.delete(game.relativePath);
        if (
          previous &&
          previous.id === game.id &&
          previous.name === game.name &&
          previous.system === game.system &&
          previous.system_id === id &&
          previous.extension === game.extension &&
          previous.bytes === game.bytes
        ) {
          continue;
        }
        this.executor.execute(
          'roms.upsertRom',
          result.source,
          game.relativePath,
          game.id,
          game.name,
          game.system,
          id,
          game.extension,
          game.bytes
        );
      }
      // An unreadable directory could conceal files. Never erase them on a partial scan.
      if (!result.warnings?.length) {
        for (const relativePath of old.keys()) {
          this.executor.execute('roms.deleteRom', result.source, relativePath);
        }
      }
    });
  }

  public listCollections(): CollectionInfo[] {
    const rows = this.executor.findAll<CollectionListRow>('collections.listCollections');
    return rows.map((row) => ({
      rootPath: row.rootPath,
      label: row.label || path.basename(row.rootPath) || row.rootPath,
      scannedAt: row.scannedAt,
      gameCount: row.gameCount,
      ignored: row.ignored,
      warningCount: (JSON.parse(row.warningsJson) as ScanWarning[]).length
    }));
  }

  public renameCollection(source: string, label: string): void {
    const newLabel = label.trim();
    if (!newLabel || newLabel.length > 120) {
      throw new Error('Collection name must be 1–120 characters.');
    }
    const changes = this.executor.execute('collections.renameCollection', newLabel, source);
    if (!changes) {
      throw new Error('Collection not found.');
    }
  }

  public removeCollection(source: string): void {
    const changes = this.executor.execute('collections.removeCollection', source);
    if (!changes) {
      throw new Error('Collection not found.');
    }
  }
}

export function createCollectionRepository(
  database: DatabaseConnection,
  catalogue: () => SystemCatalogue
): CollectionRepository {
  return new SqliteCollectionRepository(DatabaseConnection.executorFor(database), catalogue);
}
