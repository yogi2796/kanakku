import initSqlJs from 'sql.js';
import type { Database, SqlValue } from 'sql.js';

// A stand-in for expo-sqlite's synchronous API, backed by real SQLite compiled to WebAssembly.
// It also refuses nested transactions, like the real library, so such bugs show up in tests.
const g = globalThis as unknown as { __SQL?: Awaited<ReturnType<typeof initSqlJs>>; __initialSql?: string };
g.__SQL ??= await initSqlJs();
const SQL = g.__SQL;

type Param = string | number | null;

class FakeDatabase {
  private d: Database = new SQL.Database();
  private inTransaction = false;

  constructor() {
    if (g.__initialSql) this.d.exec(g.__initialSql); // lets a test start from an older database
  }

  execSync(sql: string): void {
    this.d.exec(sql);
  }

  runSync(sql: string, ...params: Param[]): { changes: number; lastInsertRowId: number } {
    this.d.run(sql, params as SqlValue[]);
    const changes = this.d.getRowsModified();
    const id = this.d.exec('SELECT last_insert_rowid()')[0].values[0][0] as number;
    return { changes, lastInsertRowId: id };
  }

  getFirstSync<T>(sql: string, ...params: Param[]): T | null {
    const stmt = this.d.prepare(sql);
    try {
      stmt.bind(params as SqlValue[]);
      return stmt.step() ? (stmt.getAsObject() as T) : null;
    } finally {
      stmt.free();
    }
  }

  getAllSync<T>(sql: string, ...params: Param[]): T[] {
    const stmt = this.d.prepare(sql);
    const rows: T[] = [];
    try {
      stmt.bind(params as SqlValue[]);
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
    } finally {
      stmt.free();
    }
    return rows;
  }

  withTransactionSync(fn: () => void): void {
    if (this.inTransaction) throw new Error('Nested transactions are not supported');
    this.d.exec('BEGIN');
    this.inTransaction = true;
    try {
      fn();
      this.d.exec('COMMIT');
    } catch (e) {
      this.d.exec('ROLLBACK');
      throw e;
    } finally {
      this.inTransaction = false;
    }
  }
}

export function openDatabaseSync(): FakeDatabase {
  return new FakeDatabase();
}
