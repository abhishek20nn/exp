import type { SQLiteBindParams, SQLiteRunResult } from 'expo-sqlite';
import type { SQLiteDatabaseAdapter } from '../database';

interface NodeStatementSync {
  run(...params: unknown[]): { lastInsertRowid: number | bigint; changes: number };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
}

interface NodeDatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): NodeStatementSync;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (path: string) => NodeDatabaseSync;
}

declare const require: (id: string) => unknown;

function loadNodeSqlite(): NodeSqliteModule {
  return require('node:sqlite') as NodeSqliteModule;
}

function normalizeBindValue(value: unknown): unknown {
  if (value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  return value;
}

function normalizeParams(params?: SQLiteBindParams): unknown[] {
  if (params === undefined) {
    return [];
  }
  if (Array.isArray(params)) {
    return params.map(normalizeBindValue);
  }
  const normalizedObj: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(params)) {
    normalizedObj[key] = normalizeBindValue(val);
  }
  return [normalizedObj];
}

function toPlainRow<T>(row: Record<string, unknown>): T {
  const plain: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    plain[key] = row[key];
  }
  return plain as T;
}

export function createNodeSqliteAdapter(
  path = ':memory:',
): SQLiteDatabaseAdapter {
  const { DatabaseSync } = loadNodeSqlite();
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');

  let closed = false;

  return {
    async execAsync(source: string): Promise<void> {
      db.exec(source);
    },
    async runAsync(
      source: string,
      params?: SQLiteBindParams,
    ): Promise<SQLiteRunResult> {
      const stmt = db.prepare(source);
      const args = normalizeParams(params);
      const res = stmt.run(...args);
      return {
        lastInsertRowId: Number(res.lastInsertRowid ?? 0),
        changes: Number(res.changes ?? 0),
      };
    },
    async getFirstAsync<T>(
      source: string,
      params?: SQLiteBindParams,
    ): Promise<T | null> {
      const stmt = db.prepare(source);
      const args = normalizeParams(params);
      const row = stmt.get(...args);
      if (row === undefined) {
        return null;
      }
      return toPlainRow<T>(row);
    },
    async getAllAsync<T>(
      source: string,
      params?: SQLiteBindParams,
    ): Promise<T[]> {
      const stmt = db.prepare(source);
      const args = normalizeParams(params);
      const rows = stmt.all(...args);
      return rows.map((row) => toPlainRow<T>(row));
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore rollback failure if no transaction is active
        }
        throw err;
      }
    },
    async closeAsync(): Promise<void> {
      if (!closed) {
        closed = true;
        db.close();
      }
    },
  };
}

describe('createNodeSqliteAdapter', () => {
  it('normalizes booleans, undefined->null, lastInsertRowId, and transaction rollbacks', async () => {
    const adapter = createNodeSqliteAdapter(':memory:');
    await adapter.execAsync(
      'CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, flag INTEGER);',
    );
    const res = await adapter.runAsync(
      'INSERT INTO items (name, flag) VALUES (?, ?);',
      ['alpha', true],
    );
    expect(res.lastInsertRowId).toBe(1);
    expect(res.changes).toBe(1);

    const missing = await adapter.getFirstAsync<{ id: number }>(
      'SELECT id FROM items WHERE id = ?;',
      [999],
    );
    expect(missing).toBeNull();

    await expect(
      adapter.withTransactionAsync(async () => {
        await adapter.runAsync(
          'INSERT INTO items (name, flag) VALUES (?, ?);',
          ['rolled-back', false],
        );
        throw new Error('force rollback');
      }),
    ).rejects.toThrow('force rollback');

    const rows = await adapter.getAllAsync<{ name: string; flag: number }>(
      'SELECT name, flag FROM items;',
    );
    expect(rows).toEqual([{ name: 'alpha', flag: 1 }]);
    await adapter.closeAsync?.();
  });
});
