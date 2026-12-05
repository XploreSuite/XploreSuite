/** The storage adapter for tests: real SQLite with FTS5 through node:sqlite. */

import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { runTransaction, type SqlRow, type SqlValue, type StorageAdapter } from '../../storage';

// Not an import: Vite refuses node:sqlite in the jsdom tests of lib/offline.
const sqlite = process.getBuiltinModule('node:sqlite');

export function openMemoryStore(): StorageAdapter {
  return adapterFor(new sqlite.DatabaseSync(':memory:'));
}

export function openFileStore(file: string): StorageAdapter {
  return adapterFor(new sqlite.DatabaseSync(file));
}

function adapterFor(db: DatabaseSync): StorageAdapter {
  const tx = { depth: 0 };
  const prepared = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const statement = (sql: string) => {
    let stmt = prepared.get(sql);
    if (!stmt) {
      stmt = db.prepare(sql);
      prepared.set(sql, stmt);
    }
    return stmt;
  };
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, params = []) => {
      // Read the counters as BigInt, then narrow them, as the wasm adapter does with
      // sqlite3_last_insert_rowid. Without this, newer node:sqlite throws "Value is too large"
      // on any statement once FTS5 has left one of its internal rowids (above 2^53) as the
      // connection's last insert rowid: a DELETE from our contentless_delete FTS5 tables writes
      // a tombstone page to %_data at rowid (segid + 2^16) << 37, e.g. 9009535716950016.
      const stmt = statement(sql);
      stmt.setReadBigInts(true);
      try {
        const result = stmt.run(...(params as SQLInputValue[]));
        return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
      } finally {
        stmt.setReadBigInts(false);
      }
    },
    all: <T extends object = SqlRow>(sql: string, params: readonly SqlValue[] = []) => statement(sql).all(...(params as SQLInputValue[])) as T[],
    get: <T extends object = SqlRow>(sql: string, params: readonly SqlValue[] = []) => statement(sql).get(...(params as SQLInputValue[])) as T | undefined,
    transaction: (fn) => runTransaction(tx, (sql) => db.exec(sql), fn),
    close: () => db.close(),
  };
}
