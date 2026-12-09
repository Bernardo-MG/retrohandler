import type { RomSourceInfo, ScanResult, ScanWarning } from '../../../shared';
import type { RomSourceRepository } from '../../contracts/persistence';
import { DatabaseConnection, type QueryExecutor } from '../../components/sqlite';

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
          if (previous && previous.bytes !== game.bytes) {
            this.executor.execute('roms.deleteIdentification', previous.id);
          }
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
      scannedAt: row.scannedAt,
      gameCount: row.gameCount,
      ignored: row.ignored,
      warningCount: (JSON.parse(row.warningsJson) as ScanWarning[]).length
    }));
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
