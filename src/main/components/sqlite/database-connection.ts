import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { QueryExecutor } from './query-executor';
import type { QueryRegistry } from './query-registry';
import type { DatabaseFactory, DatabaseHandle } from './types';

type ConnectionMode = 'wal' | 'delete' | 'readonly';

/** Owns one connection; the public API exposes only its lifecycle. */
export class DatabaseConnection {
  private constructor(
    private readonly handle: DatabaseHandle,
    private readonly executor: QueryExecutor
  ) {}

  public static open(
    filePath: string,
    registry: QueryRegistry,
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

  public static executorFor(connection: DatabaseConnection): QueryExecutor {
    return connection.executor;
  }

  public close(): void {
    this.handle.close();
  }

  private static openHandle(
    filePath: string,
    mode: ConnectionMode,
    createDatabase?: DatabaseFactory
  ): DatabaseHandle {
    const readOnly = mode === 'readonly';
    if (!readOnly) {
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
