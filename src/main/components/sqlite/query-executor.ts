import type { SqlQueryRegistry } from './sql-query-registry';
import type { DatabaseHandle, Statement } from './types';

/** A name from a registered catalog, or SQL rendered by an internal query builder. */
type Query = string | { readonly sql: string };

/** Executes parameterized queries without exposing driver-specific statements to repositories. */
export class QueryExecutor {

  private readonly statements = new Map<string, Statement>();

  constructor(
    private readonly db: DatabaseHandle,
    public readonly queries: Pick<SqlQueryRegistry, 'sql' | 'render'>
  ) {}

  // Public methods

  public execute(query: Query, ...params: unknown[]): number {
    return this.prepare(query).run(...params).changes;
  }

  /** Only trusted, registered, parameter-free SQL scripts are allowed here. */
  public executeBatch(name: string): void {
    const text = this.queries.sql(name);
    if (/\{\{|\}\}/.test(text)) {
      throw new Error(`SQL script requires explicit fragments: ${name}`);
    }
    this.db.exec(text);
  }

  public findAll<T>(query: Query, ...params: unknown[]): T[] {
    return this.prepare(query).all(...params) as T[];
  }

  public findOne<T>(query: Query, ...params: unknown[]): T | null {
    return (this.prepare(query).get(...params) as T | undefined) ?? null;
  }

  public findRequired<T>(query: Query, ...params: unknown[]): T {
    const result = this.findOne<T>(query, ...params);
    if (result === null) {
      throw new Error('Expected a database record.');
    }
    return result;
  }

  /** Each database owner controls its own SQLite schema version. */
  public setUserVersion(version: number): void {
    if (!Number.isInteger(version) || version < 0 || version > 0x7fffffff) {
      throw new Error('Invalid SQLite schema version.');
    }
    this.db.pragma(`user_version = ${version}`);
  }

  public transaction<T>(operation: () => T): T {
    return this.db.transaction(operation)();
  }

  // Private methods

  private prepare(query: Query): Statement {
    // Dynamic statements are intentionally not cached: arbitrary filter combinations
    // must not grow a connection-wide cache of prepared statements.
    if (typeof query !== 'string') {
      return this.db.prepare(query.sql);
    }
    let statement = this.statements.get(query);
    if (!statement) {
      const sql = this.queries.sql(query);
      if (/\{\{|\}\}/.test(sql)) {
        throw new Error(`SQL template requires explicit fragments: ${query}`);
      }
      statement = this.db.prepare(sql);
      this.statements.set(query, statement);
    }
    return statement;
  }

}
