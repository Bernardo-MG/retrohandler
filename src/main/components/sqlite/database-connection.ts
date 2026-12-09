import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { QueryExecutor } from './query-executor';
import type { QueryRegistry } from './query-registry';
import type { DatabaseFactory, DatabaseHandle } from './types';

/** Owns one connection; the public API exposes only its lifecycle. */
export class DatabaseConnection {
  private constructor(
    private readonly handle: DatabaseHandle,
    private readonly executor: QueryExecutor
  ) {}

  public static open(
    filePath: string,
    registry: QueryRegistry,
    createDatabase?: DatabaseFactory
  ): DatabaseConnection {
    const handle = this.openHandle(filePath, createDatabase);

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

  private static openHandle(filePath: string, createDatabase?: DatabaseFactory): DatabaseHandle {
    mkdirSync(path.dirname(filePath), { recursive: true });

    const db = createDatabase ? createDatabase(filePath) : this.openNativeDatabase(filePath);

    try {
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  private static openNativeDatabase(filePath: string): DatabaseHandle {
    const Database = require('better-sqlite3') as new (filename: string) => DatabaseHandle;

    return new Database(filePath);
  }
}
