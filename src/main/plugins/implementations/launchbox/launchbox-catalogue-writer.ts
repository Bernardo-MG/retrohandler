import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseConnection, QueryRegistry, type DatabaseFactory } from '../../../components/sqlite';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { CatalogueOperationControl } from '../../capabilities';
import type { LaunchBoxGame } from './launchbox-game';
import type { LaunchBoxValidator } from './launchbox-refresh-info';
import { LaunchBoxSearch } from './launchbox-search';
import { LaunchBoxStorage, LAUNCHBOX_SCHEMA_VERSION, LAUNCHBOX_SIDECAR_SUFFIXES } from './launchbox-storage';

/** Builds and publishes a complete replacement without modifying the live catalogue. */
export class LaunchBoxCatalogueWriter {
  private writing = false;
  private registry?: QueryRegistry;

  constructor(
    private readonly filePath: string,
    private readonly createDatabase?: DatabaseFactory
  ) {}

  public async write(
    games: AsyncIterable<LaunchBoxGame> | Iterable<LaunchBoxGame>,
    control: CatalogueOperationControl,
    validator: LaunchBoxValidator | null = null
  ): Promise<number> {
    throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
    if (this.writing) {
      throw new Error('LaunchBox import already in progress.');
    }
    this.writing = true;
    try {
      LaunchBoxStorage.checkCatalogueFile(this.filePath);
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const file = `${this.filePath}.${randomUUID()}.tmp`;
      writeFileSync(file, '', { flag: 'wx' });
      try {
        const count = await this.build(file, games, control, validator);
        throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        if (!LaunchBoxStorage.checkCatalogueFile(file)) {
          throw new Error('Temporary LaunchBox catalogue is missing.');
        }
        LaunchBoxStorage.assertStandalone(file);
        LaunchBoxStorage.checkCatalogueFile(this.filePath);
        renameSync(file, this.filePath);
        return count;
      } finally {
        rmSync(file, { force: true });
        for (const suffix of LAUNCHBOX_SIDECAR_SUFFIXES) {
          rmSync(`${file}${suffix}`, { force: true });
        }
      }
    } finally {
      this.writing = false;
    }
  }

  private async build(
    file: string,
    games: AsyncIterable<LaunchBoxGame> | Iterable<LaunchBoxGame>,
    control: CatalogueOperationControl,
    validator: LaunchBoxValidator | null
  ): Promise<number> {
    const registry = (this.registry ??= this.createRegistry());
    const connection = DatabaseConnection.open(file, registry, this.createDatabase, 'delete');
    try {
      const executor = DatabaseConnection.executorFor(connection);
      executor.transaction(() => {
        executor.executeBatch('launchbox.create');
        executor.setUserVersion(LAUNCHBOX_SCHEMA_VERSION);
      });
      executor.executeBatch('launchbox.beginImport');
      let processed = 0;
      const reportProgress = () =>
        control.reportProgress({ phase: 'import', processed, total: null, unit: 'records' });
      for await (const game of games) {
        throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        executor.execute(
          'launchbox.insertGame',
          game.id,
          game.title,
          game.platform,
          game.released,
          game.description,
          game.developer,
          game.publisher,
          game.genre,
          LaunchBoxSearch.normalizeTitle(game.title),
          LaunchBoxSearch.normalizePlatform(game.platform)
        );
        processed++;
        if (processed % 500 === 0) {
          reportProgress();
        }
      }
      const count = executor.findRequired<{ n: number }>('launchbox.countGames').n;
      if (!count) {
        throw new Error('No LaunchBox games found: no usable game records.');
      }
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      reportProgress();
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      executor.execute(
        'launchbox.saveRefreshInfo',
        count,
        validator?.url ?? null,
        validator?.etag ?? null,
        validator?.lastModified ?? null
      );
      executor.executeBatch('launchbox.commitImport');
      const integrity = executor.findAll<{ quick_check: string }>('launchbox.checkIntegrity');
      if (integrity.length !== 1 || integrity[0].quick_check !== 'ok') {
        throw new Error('LaunchBox catalogue integrity check failed.');
      }
      return count;
    } finally {
      connection.close();
    }
  }

  private createRegistry(): QueryRegistry {
    const registry = new QueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'write.sql'));
    registry.load('launchbox', path.join(__dirname, 'sql', 'schema.sql'));
    return registry;
  }
}
