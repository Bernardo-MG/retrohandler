import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';

export function sqliteTestAdapter(file: string, readOnly = false): DatabaseHandle {
  const db = new DatabaseSync(file, { readOnly });
  let depth = 0;
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      const nested = depth > 0;
      const savepoint = `test_transaction_${depth}`;
      db.exec(nested ? `SAVEPOINT ${savepoint}` : 'BEGIN IMMEDIATE');
      depth++;
      try {
        const result = fn();
        db.exec(nested ? `RELEASE ${savepoint}` : 'COMMIT');
        return result;
      } catch (e) {
        if (nested) {
          db.exec(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
        } else {
          db.exec('ROLLBACK');
        }
        throw e;
      } finally {
        depth--;
      }
    },
    close: () => db.close()
  };
}
