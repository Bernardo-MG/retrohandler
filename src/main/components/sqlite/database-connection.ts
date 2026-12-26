import { closeSync, mkdirSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { QueryExecutor } from './query-executor';
import type { SqlQueryRegistry } from './sql-query-registry';
import type { DatabaseFactory, DatabaseHandle } from './types';
import { UnsupportedJournalModeError } from './unsupported-journal-mode-error';

type ConnectionMode = 'wal' | 'delete' | 'readonly';

/** Owns one connection; exposes its associated query executor and lifecycle. */
export class DatabaseConnection {

  private constructor(
    private readonly handle: DatabaseHandle,
    public readonly executor: QueryExecutor
  ) {}

  // Lifecycle hooks

  public close(): void {
    this.handle.close();
  }

  public static open(
    filePath: string,
    registry: SqlQueryRegistry,
    createDatabase?: DatabaseFactory,
    mode: ConnectionMode = 'wal'
  ): DatabaseConnection {
    const handle = this.openHandle(filePath, mode, createDatabase);

    try {
      const executor = new QueryExecutor(handle, registry);
      return new DatabaseConnection(handle, executor);
    } catch (error) {
      handle.close();
      throw error;
    }
  }

  // Private methods

  /** A read-only open can create WAL sidecars. Reject that mode before opening the driver. */
  private static assertReadOnlyJournalMode(filePath: string): void {
    const fd = openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(20);
      if (
        readSync(fd, header, 0, header.length, 0) === header.length &&
        header.toString('utf8', 0, 16) === 'SQLite format 3\0' &&
        (header[18] === 2 || header[19] === 2)
      ) {
        throw new UnsupportedJournalModeError();
      }
    } finally {
      closeSync(fd);
    }
  }

  private static openHandle(
    filePath: string,
    mode: ConnectionMode,
    createDatabase?: DatabaseFactory
  ): DatabaseHandle {
    const readOnly = mode === 'readonly';
    if (readOnly) {
      this.assertReadOnlyJournalMode(filePath);
    } else {
      mkdirSync(path.dirname(filePath), { recursive: true });
    }

    const db = createDatabase
      ? createDatabase(filePath, readOnly)
      : this.openNativeDatabase(filePath, readOnly);

    try {
      if (mode !== 'readonly') {
        db.pragma(mode === 'wal' ? 'journal_mode = WAL' : 'journal_mode = DELETE');
      }
      db.pragma('foreign_keys = ON');
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  private static openNativeDatabase(filePath: string, readOnly: boolean): DatabaseHandle {
    const Database = require('better-sqlite3') as new (
      filename: string,
      options: { readonly: boolean; fileMustExist: boolean }
    ) => DatabaseHandle;

    return new Database(filePath, { readonly: readOnly, fileMustExist: readOnly });
  }

}
