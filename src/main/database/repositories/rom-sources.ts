import path from 'node:path';
import type { RomSourceInfo, ScanResult, ScanWarning } from '../../../shared';
import type { RomSourceRepository } from '../../contracts/persistence';
import { DatabaseConnection } from '../database-connection';
import { QueryExecutor } from '../sql/query-executor';

type RomSourceListRow = Omit<RomSourceInfo, 'warningCount'> & {
  warningsJson: string;
};

type RomRow = {
  id: string;
  name: string;
  folder: string;
  filename: string;
  bytes: number;
};

class SqliteRomSourceRepository implements RomSourceRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public saveScan(result: ScanResult): void {
    this.executor.transaction(() => {
      const registered = this.executor.execute(
        'rom-sources.upsertRomSource',
        result.source,
        result.systemId,
        result.system,
        result.scannedAt,
        result.ignored,
        JSON.stringify(result.warnings ?? [])
      );
      if (!registered) {
        throw new Error('ROM directory is already registered for another system.');
      }
      const old = new Map(
        this.executor
          .findAll<RomRow>('roms.existingRows', result.source)
          .map((row) => [JSON.stringify([row.folder, row.filename]), row])
      );
      for (const game of result.games) {
        const key = JSON.stringify([game.folder, game.filename]);
        const previous = old.get(key);
        old.delete(key);
        if (!previous || previous.name !== game.name || previous.bytes !== game.bytes) {
          this.executor.execute(
            'roms.upsertRom',
            result.source,
            game.folder,
            game.filename,
            game.id,
            game.name,
            game.bytes
          );
        }
      }
      // An unreadable directory could conceal files. Never erase them on a partial scan.
      if (!result.warnings?.length) {
        for (const row of old.values()) {
          this.executor.execute('roms.deleteRom', row.id);
        }
      }
    });
  }

  public listRomSources(): RomSourceInfo[] {
    const rows = this.executor.findAll<RomSourceListRow>('rom-sources.listRomSources');
    return rows.map((row) => ({
      rootPath: row.rootPath,
      systemId: row.systemId,
      system: row.system,
      label: row.label || path.basename(row.rootPath) || row.rootPath,
      scannedAt: row.scannedAt,
      gameCount: row.gameCount,
      ignored: row.ignored,
      warningCount: (JSON.parse(row.warningsJson) as ScanWarning[]).length
    }));
  }

  public renameRomSource(source: string, label: string): void {
    const newLabel = label.trim();
    if (!newLabel || newLabel.length > 120) {
      throw new Error('ROM source name must be 1–120 characters.');
    }
    const changes = this.executor.execute('rom-sources.renameRomSource', newLabel, source);
    if (!changes) {
      throw new Error('ROM source not found.');
    }
  }

  public removeRomSource(source: string): void {
    const changes = this.executor.execute('rom-sources.removeRomSource', source);
    if (!changes) {
      throw new Error('ROM source not found.');
    }
  }
}

export function createRomSourceRepository(database: DatabaseConnection): RomSourceRepository {
  return new SqliteRomSourceRepository(DatabaseConnection.executorFor(database));
}
