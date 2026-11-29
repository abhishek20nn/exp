import { DatabaseSync } from 'node:sqlite';
import { getPersistenceRegistry } from './persistenceRegistry';

type SqlitePrimitive = null | number | bigint | string | Uint8Array;
type BindValue = SqlitePrimitive | boolean | undefined | Date;

export interface SQLiteRunResult {
  changes: number;
  lastInsertRowId: number;
}

function coerceValue(value: unknown): SqlitePrimitive {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'string' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  return String(value);
}

function normalizeBindArgs(params: unknown[]): unknown[] {
  if (params.length === 0) {
    return [];
  }
  if (params.length === 1) {
    const first = params[0];
    if (Array.isArray(first)) {
      return first.map(coerceValue);
    }
    if (
      first !== null &&
      typeof first === 'object' &&
      !(first instanceof Uint8Array) &&
      !(first instanceof Date)
    ) {
      const normalizedObj: Record<string, SqlitePrimitive> = {};
      for (const [k, v] of Object.entries(first as Record<string, unknown>)) {
        normalizedObj[k] = coerceValue(v);
      }
      return [normalizedObj];
    }
    return [coerceValue(first)];
  }
  return params.map(coerceValue);
}

function normalizeRow<T>(row: unknown): T | null {
  if (!row || typeof row !== 'object') {
    return null;
  }
  return { ...(row as Record<string, unknown>) } as T;
}

function normalizeRows<T>(rows: unknown[]): T[] {
  return rows.map((row) => ({ ...(row as Record<string, unknown>) }) as T);
}

function consumeInjectedErrorIfAny(): void {
  const registry = getPersistenceRegistry();
  if (registry.sqliteNextError !== null) {
    const msg = registry.sqliteNextError;
    registry.sqliteNextError = null;
    throw new Error(msg);
  }
}

export function injectNextSqliteError(
  message = 'Simulated SQLite constraint/IO failure',
): void {
  const registry = getPersistenceRegistry();
  registry.sqliteNextError = message;
}

export function clearInjectedSqliteError(): void {
  const registry = getPersistenceRegistry();
  registry.sqliteNextError = null;
}

export class MockSQLiteStatement {
  private readonly db: DatabaseSync;
  private readonly source: string;

  constructor(db: DatabaseSync, source: string) {
    this.db = db;
    this.source = source;
  }

  executeSync(...params: BindValue[]) {
    consumeInjectedErrorIfAny();
    const stmt = this.db.prepare(this.source);
    const args = normalizeBindArgs(params);
    const isRead = /^\s*(SELECT|PRAGMA|WITH|EXPLAIN)\b/i.test(this.source);
    if (isRead) {
      const rows = normalizeRows<Record<string, unknown>>(
        stmt.all(...(args as never[])),
      );
      return {
        changes: 0,
        lastInsertRowId: 0,
        getFirstSync: () => rows[0] ?? null,
        getAllSync: () => rows,
        resetSync: () => undefined,
      };
    }
    const res = stmt.run(...(args as never[]));
    return {
      changes: Number(res.changes),
      lastInsertRowId: Number(res.lastInsertRowid),
      getFirstSync: () => null,
      getAllSync: () => [],
      resetSync: () => undefined,
    };
  }

  async executeAsync(...params: BindValue[]) {
    const syncRes = this.executeSync(...params);
    return {
      changes: syncRes.changes,
      lastInsertRowId: syncRes.lastInsertRowId,
      getFirstAsync: async () => syncRes.getFirstSync(),
      getAllAsync: async () => syncRes.getAllSync(),
      resetAsync: async () => undefined,
    };
  }

  finalizeSync(): void {
    // StatementSync is garbage-collected automatically in node:sqlite
  }

  async finalizeAsync(): Promise<void> {
    // No-op
  }
}

export class MockSQLiteDatabase {
  readonly databasePath: string;
  private readonly dbName: string;
  private readonly nativeDb: DatabaseSync;

  constructor(dbName: string, nativeDb: DatabaseSync) {
    this.dbName = dbName;
    this.databasePath = `:memory:${dbName}`;
    this.nativeDb = nativeDb;
  }

  async isInTransactionAsync(): Promise<boolean> {
    return this.isInTransactionSync();
  }

  isInTransactionSync(): boolean {
    return getPersistenceRegistry().sqliteInTx.has(this.dbName);
  }

  async closeAsync(): Promise<void> {
    this.closeSync();
  }

  closeSync(): void {
    // Keep handle alive in registry across simulated restarts unless resetDeviceState() is called
  }

  async execAsync(source: string): Promise<void> {
    this.execSync(source);
  }

  execSync(source: string): void {
    consumeInjectedErrorIfAny();
    this.nativeDb.exec(source);
  }

  async prepareAsync(source: string): Promise<MockSQLiteStatement> {
    return this.prepareSync(source);
  }

  prepareSync(source: string): MockSQLiteStatement {
    return new MockSQLiteStatement(this.nativeDb, source);
  }

  async runAsync(source: string, ...params: unknown[]): Promise<SQLiteRunResult> {
    return this.runSync(source, ...params);
  }

  runSync(source: string, ...params: unknown[]): SQLiteRunResult {
    consumeInjectedErrorIfAny();
    const stmt = this.nativeDb.prepare(source);
    const args = normalizeBindArgs(params);
    const res = stmt.run(...(args as never[]));
    return {
      changes: Number(res.changes),
      lastInsertRowId: Number(res.lastInsertRowid),
    };
  }

  async getFirstAsync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): Promise<T | null> {
    return this.getFirstSync<T>(source, ...params);
  }

  getFirstSync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): T | null {
    const stmt = this.nativeDb.prepare(source);
    const args = normalizeBindArgs(params);
    const row = stmt.get(...(args as never[]));
    return normalizeRow<T>(row);
  }

  async getAllAsync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): Promise<T[]> {
    return this.getAllSync<T>(source, ...params);
  }

  getAllSync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): T[] {
    const stmt = this.nativeDb.prepare(source);
    const args = normalizeBindArgs(params);
    const rows = stmt.all(...(args as never[]));
    return normalizeRows<T>(rows);
  }

  async *getEachAsync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): AsyncIterableIterator<T> {
    const rows = this.getAllSync<T>(source, ...params);
    for (const row of rows) {
      yield row;
    }
  }

  *getEachSync<T = Record<string, unknown>>(
    source: string,
    ...params: unknown[]
  ): IterableIterator<T> {
    const rows = this.getAllSync<T>(source, ...params);
    for (const row of rows) {
      yield row;
    }
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    const registry = getPersistenceRegistry();
    const prevQueue = registry.sqliteTxQueues.get(this.dbName) ?? Promise.resolve();

    let release!: () => void;
    const nextQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    registry.sqliteTxQueues.set(this.dbName, nextQueue);

    await prevQueue;
    registry.sqliteInTx.add(this.dbName);
    this.nativeDb.exec('BEGIN IMMEDIATE');
    try {
      await task();
      this.nativeDb.exec('COMMIT');
    } catch (error) {
      try {
        this.nativeDb.exec('ROLLBACK');
      } catch {
        // Ignore if SQLite already rolled back due to constraint/abort
      }
      throw error;
    } finally {
      registry.sqliteInTx.delete(this.dbName);
      release();
    }
  }

  async withExclusiveTransactionAsync(
    task: (txn: MockSQLiteDatabase) => Promise<void>,
  ): Promise<void> {
    await this.withTransactionAsync(async () => {
      await task(this);
    });
  }

  withTransactionSync(task: () => void): void {
    const registry = getPersistenceRegistry();
    registry.sqliteInTx.add(this.dbName);
    this.nativeDb.exec('BEGIN IMMEDIATE');
    try {
      task();
      this.nativeDb.exec('COMMIT');
    } catch (error) {
      try {
        this.nativeDb.exec('ROLLBACK');
      } catch {
        // Ignore
      }
      throw error;
    } finally {
      registry.sqliteInTx.delete(this.dbName);
    }
  }

  async serializeAsync(): Promise<Uint8Array> {
    return new Uint8Array();
  }

  serializeSync(): Uint8Array {
    return new Uint8Array();
  }
}

function getOrCreateNativeDb(databaseName: string): DatabaseSync {
  const registry = getPersistenceRegistry();
  let db = registry.sqliteDbs.get(databaseName);
  if (!db) {
    db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    registry.sqliteDbs.set(databaseName, db);
  }
  return db;
}

export async function openDatabaseAsync(
  databaseName: string,
): Promise<MockSQLiteDatabase> {
  return new MockSQLiteDatabase(databaseName, getOrCreateNativeDb(databaseName));
}

export function openDatabaseSync(databaseName: string): MockSQLiteDatabase {
  return new MockSQLiteDatabase(databaseName, getOrCreateNativeDb(databaseName));
}

export async function deleteDatabaseAsync(databaseName: string): Promise<void> {
  deleteDatabaseSync(databaseName);
}

export function deleteDatabaseSync(databaseName: string): void {
  const registry = getPersistenceRegistry();
  const db = registry.sqliteDbs.get(databaseName);
  if (db) {
    try {
      db.close();
    } catch {
      // Ignore
    }
    registry.sqliteDbs.delete(databaseName);
  }
}

export function addDatabaseChangeListener() {
  return { remove: () => undefined };
}

export const defaultDatabaseDirectory = ':memory:';
export const bundledExtensions = {};
