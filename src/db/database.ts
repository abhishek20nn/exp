import type { SQLiteBindParams, SQLiteRunResult } from 'expo-sqlite';
import { applySchema, SCHEMA_VERSION } from './schema';
import { seedDatabaseIfEmptyInTx } from './seed';

export interface SQLiteDatabaseAdapter {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SQLiteBindParams): Promise<SQLiteRunResult>;
  getFirstAsync<T>(source: string, params?: SQLiteBindParams): Promise<T | null>;
  getAllAsync<T>(source: string, params?: SQLiteBindParams): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync?: () => Promise<void>;
}

export const DATABASE_NAME = 'rently.db';

const operationQueues = new WeakMap<SQLiteDatabaseAdapter, Promise<void>>();
const initializedDatabases = new WeakSet<SQLiteDatabaseAdapter>();

let activeAdapter: SQLiteDatabaseAdapter | null = null;
let initPromise: Promise<SQLiteDatabaseAdapter> | null = null;

export async function runSerializedOperation<T>(
  db: SQLiteDatabaseAdapter,
  task: () => Promise<T>,
): Promise<T> {
  const previous = operationQueues.get(db) ?? Promise.resolve();
  let releaseQueue!: () => void;
  const currentLink = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  const chained = previous.catch(() => undefined).then(() => currentLink);
  operationQueues.set(db, chained);

  await previous.catch(() => undefined);

  try {
    return await task();
  } finally {
    releaseQueue();
  }
}

export async function runSerializedTransaction<T>(
  db: SQLiteDatabaseAdapter,
  task: () => Promise<T>,
): Promise<T> {
  return runSerializedOperation(db, async () => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result;
  });
}

async function openExpoDatabase(): Promise<SQLiteDatabaseAdapter> {
  const SQLite = require('expo-sqlite') as typeof import('expo-sqlite');
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  return db;
}

async function migrateAndSeedDatabase(db: SQLiteDatabaseAdapter): Promise<void> {
  if (initializedDatabases.has(db)) {
    return;
  }

  await db.execAsync('PRAGMA foreign_keys = ON;');
  await runSerializedTransaction(db, async () => {
    await applySchema(db);

    const versionRow = await db.getFirstAsync<{ user_version: number }>(
      'PRAGMA user_version;',
    );
    const currentVersion = versionRow?.user_version ?? 0;
    if (currentVersion < SCHEMA_VERSION) {
      await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
    }

    await seedDatabaseIfEmptyInTx(db);
  });

  initializedDatabases.add(db);
}

export async function initializeDatabase(
  adapter?: SQLiteDatabaseAdapter,
): Promise<SQLiteDatabaseAdapter> {
  if (adapter) {
    if (activeAdapter && activeAdapter !== adapter) {
      activeAdapter = adapter;
      initPromise = null;
    }
    if (!initPromise || activeAdapter !== adapter) {
      activeAdapter = adapter;
      let pending!: Promise<SQLiteDatabaseAdapter>;
      pending = (async () => {
        await migrateAndSeedDatabase(adapter);
        return adapter;
      })().catch((err) => {
        if (initPromise === pending) {
          initPromise = null;
          activeAdapter = null;
        }
        throw err;
      });
      initPromise = pending;
    }
    return initPromise;
  }

  if (!initPromise) {
    let pending!: Promise<SQLiteDatabaseAdapter>;
    pending = (async () => {
      const db = activeAdapter ?? (await openExpoDatabase());
      activeAdapter = db;
      await migrateAndSeedDatabase(db);
      return db;
    })().catch((err) => {
      if (initPromise === pending) {
        initPromise = null;
        activeAdapter = null;
      }
      throw err;
    });
    initPromise = pending;
  }

  return initPromise;
}

export async function getDatabase(): Promise<SQLiteDatabaseAdapter> {
  if (activeAdapter && initializedDatabases.has(activeAdapter)) {
    return activeAdapter;
  }
  return initializeDatabase(activeAdapter ?? undefined);
}

export async function resetDatabaseForTesting(): Promise<void> {
  const current = activeAdapter;
  activeAdapter = null;
  initPromise = null;
  if (current) {
    initializedDatabases.delete(current);
    if (current.closeAsync) {
      await current.closeAsync();
    }
  }
}
