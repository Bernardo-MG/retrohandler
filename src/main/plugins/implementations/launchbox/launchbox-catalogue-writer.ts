import { randomUUID } from 'node:crypto';
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, type Stats } from 'node:fs';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { resolveSafeDirectorySync } from '../../../components/filesystem/paths';
import { DirectoryIdentity } from '../../../components/filesystem/directory-identity';
import { RegularFileIdentity } from '../../../components/filesystem/regular-file-identity';
import { DatabaseConnection, QueryRegistry, type DatabaseFactory } from '../../../components/sqlite';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { CatalogueOperationControl } from '../../capabilities';
import type { LaunchBoxGame } from './launchbox-game';
import type { LaunchBoxValidator } from './launchbox-refresh-info';
import { LaunchBoxSearch } from './launchbox-search';
import { LaunchBoxStorage, LAUNCHBOX_SCHEMA_VERSION, LAUNCHBOX_SIDECAR_SUFFIXES } from './launchbox-storage';

// Only names produced by randomUUID(), including SQLite's temporary sidecars.
const TEMPORARY_SUFFIX = new RegExp(
  `^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\.tmp(?:${LAUNCHBOX_SIDECAR_SUFFIXES.join('|')})?$`
);

/** Builds and publishes a complete replacement without modifying the live catalogue. */
export class LaunchBoxCatalogueWriter {
  private writing = false;
  private registry?: QueryRegistry;

  constructor(
    private readonly filePath: string,
    private readonly createDatabase?: DatabaseFactory
  ) {}

  /** Call only at startup while the application exclusively owns this storage directory. */
  public recoverAbandonedFiles(): void {
    if (this.writing) {
      throw new Error('Cannot recover LaunchBox files during an active import.');
    }
    const directory = resolveSafeDirectorySync(path.dirname(this.filePath));
    if (!lstatSync(directory, { throwIfNoEntry: false })) {
      return;
    }
    const prefix = `${path.basename(this.filePath)}.`;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        entry.isFile() &&
        entry.name.startsWith(prefix) &&
        TEMPORARY_SUFFIX.test(entry.name.slice(prefix.length))
      ) {
        const file = path.join(resolveSafeDirectorySync(directory), entry.name);
        if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
          rmSync(file, { force: true });
        }
      }
    }
  }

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
      const directory = DirectoryIdentity.observe(path.dirname(this.filePath));
      const destination = path.join(directory.canonical, path.basename(this.filePath));
      const file = `${destination}.${randomUUID()}.tmp`;
      const fd = openSync(file, 'wx', 0o600);
      let identity: Stats;
      try {
        identity = fstatSync(fd);
      } finally {
        closeSync(fd);
      }
      let published = false;
      try {
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        const count = await this.build(file, games, control, validator);
        // Observe queued cancellation before publishing, even if integrity checking blocked the loop.
        await setImmediate();
        throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        if (!LaunchBoxStorage.checkCatalogueFile(file)) {
          throw new Error('Temporary LaunchBox catalogue is missing.');
        }
        LaunchBoxStorage.assertStandalone(file);
        LaunchBoxStorage.checkCatalogueFile(destination);
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        renameSync(file, destination);
        published = true;
        return count;
      } finally {
        // Never remove a temporary filename from a directory that no longer belongs to this import.
        if (!published) {
          directory.assertUnchanged();
          // SQLite normally removes its own journals on close. Leave unexpected sidecars
          // and their database for exclusive startup recovery rather than unlink unknown files.
          if (
            RegularFileIdentity.assertOwnedSync(file, identity, true) &&
            LAUNCHBOX_SIDECAR_SUFFIXES.every(
              (suffix) => !lstatSync(`${file}${suffix}`, { throwIfNoEntry: false })
            )
          ) {
            rmSync(file, { force: true });
          }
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
          // Async iterables can resolve entirely through microtasks. Let IPC and timers run.
          await setImmediate();
          throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        }
      }
      const count = executor.findRequired<{ n: number }>('launchbox.countGames').n;
      if (!count) {
        throw new Error('No LaunchBox games found: no usable game records.');
      }
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      reportProgress();
      await setImmediate();
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      executor.execute(
        'launchbox.saveRefreshInfo',
        count,
        validator?.url ?? null,
        validator?.etag ?? null,
        validator?.lastModified ?? null
      );
      executor.executeBatch('launchbox.commitImport');
      await setImmediate();
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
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
