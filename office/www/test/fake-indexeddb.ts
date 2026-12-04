// SPDX-License-Identifier: AGPL-3.0-only
// A small in-memory IndexedDB for the tests of storage-migrate.ts (node has none): the parts the move uses, with the behaviour
// it depends on: requests answer later (a task each), a transaction commits once no request is pending, add() of a key that is
// there fails with ConstraintError and aborts the transaction unless the error event is cancelled, an abort undoes the
// transaction's writes, a version upgrade runs in onupgradeneeded, databases() lists them, and deleteDatabase() waits
// (onblocked) for the connections still open. `failAfterAdds` makes the n+1th add abort its transaction (a tab closed half way).

type Key = number | string | Key[];
interface Rec { key: Key; value: unknown }
interface StoreData { keyPath: string | null; autoIncrement: boolean; indexes: Map<string, { keyPath: string | string[]; unique: boolean; multiEntry: boolean }>; recs: Rec[] }
interface DbData { version: number; stores: Map<string, StoreData>; connections: Set<FakeDatabase>; pendingDelete: (() => void)[] }

const later = (fn: () => void): void => void setTimeout(fn, 0);

function rank(k: Key): number {
  return typeof k === 'number' ? 0 : typeof k === 'string' ? 1 : 2;
}

export function compareKeys(a: Key, b: Key): number {
  if (rank(a) !== rank(b)) {
    return rank(a) - rank(b);
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compareKeys(a[i], b[i]);
      if (c !== 0) {
        return c;
      }
    }
    return a.length - b.length;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

export class FakeKeyRange {
  constructor(readonly lower: Key, readonly lowerOpen: boolean) {}
  static lowerBound(key: Key, open = false): FakeKeyRange {
    return new FakeKeyRange(key, open);
  }
  includes(key: Key): boolean {
    const c = compareKeys(key, this.lower);
    return this.lowerOpen ? c > 0 : c >= 0;
  }
}

class NamedError extends Error {
  constructor(name: string, message: string) {
    super(message);
    this.name = name;
  }
}

class FakeEvent {
  defaultPrevented = false;
  propagationStopped = false;
  constructor(readonly oldVersion = 0) {}
  preventDefault(): void {
    this.defaultPrevented = true;
  }
  stopPropagation(): void {
    this.propagationStopped = true;
  }
}

export class FakeRequest<T = unknown> {
  result!: T;
  error: Error | null = null;
  transaction: FakeTransaction | null = null;
  onsuccess: ((e: FakeEvent) => void) | null = null;
  onerror: ((e: FakeEvent) => void) | null = null;
  onupgradeneeded: ((e: FakeEvent) => void) | null = null;
  onblocked: ((e: FakeEvent) => void) | null = null;
}

class NameList extends Array<string> {
  contains(name: string): boolean {
    return this.includes(name);
  }
}

class FakeIndex {
  constructor(readonly keyPath: string | string[], readonly unique: boolean, readonly multiEntry: boolean) {}
}

class FakeStore {
  constructor(private tx: FakeTransaction, private data: StoreData) {}
  get keyPath(): string | null {
    return this.data.keyPath;
  }
  get autoIncrement(): boolean {
    return this.data.autoIncrement;
  }
  get indexNames(): NameList {
    return NameList.from([...this.data.indexes.keys()].sort()) as NameList;
  }
  index(name: string): FakeIndex {
    const i = this.data.indexes.get(name)!;
    return new FakeIndex(i.keyPath, i.unique, i.multiEntry);
  }
  createIndex(name: string, keyPath: string | string[], options: { unique?: boolean; multiEntry?: boolean } = {}): FakeIndex {
    this.data.indexes.set(name, { keyPath, unique: options.unique ?? false, multiEntry: options.multiEntry ?? false });
    return this.index(name);
  }
  private select(range: FakeKeyRange | null | undefined, count?: number): Rec[] {
    const all = this.data.recs.filter((r) => !range || range.includes(r.key));
    return count ? all.slice(0, count) : all;
  }
  getAllKeys(range?: FakeKeyRange | null, count?: number): FakeRequest<Key[]> {
    return this.tx.ask(() => this.select(range, count).map((r) => r.key));
  }
  getAll(range?: FakeKeyRange | null, count?: number): FakeRequest<unknown[]> {
    return this.tx.ask(() => this.select(range, count).map((r) => structuredClone(r.value)));
  }
  get(key: Key): FakeRequest<unknown> {
    return this.tx.ask(() => structuredClone(this.data.recs.find((r) => compareKeys(r.key, key) === 0)?.value));
  }
  private write(value: unknown, key: Key | undefined, overwrite: boolean): FakeRequest<Key> {
    if (this.tx.mode !== 'readwrite') {
      throw new NamedError('ReadOnlyError', 'read-only transaction');
    }
    const k = (this.data.keyPath === null ? key : (value as Record<string, Key>)[this.data.keyPath]) as Key;
    return this.tx.ask(() => {
      if (!overwrite) {
        this.tx.factory.adds += 1;
        if (this.tx.factory.failAfterAdds !== null && this.tx.factory.adds > this.tx.factory.failAfterAdds) {
          this.tx.abort(new NamedError('AbortError', 'the tab was closed'));
          throw new NamedError('AbortError', 'the tab was closed');
        }
      }
      const at = this.data.recs.findIndex((r) => compareKeys(r.key, k) >= 0);
      const same = at >= 0 && compareKeys(this.data.recs[at].key, k) === 0;
      if (same && !overwrite) {
        throw new NamedError('ConstraintError', 'the key is there');
      }
      const before = this.data.recs.slice();
      this.tx.undo.push(() => (this.data.recs = before));
      const rec = { key: k, value: structuredClone(value) };
      if (same) {
        this.data.recs[at] = rec;
      } else if (at < 0) {
        this.data.recs.push(rec);
      } else {
        this.data.recs.splice(at, 0, rec);
      }
      return k;
    });
  }
  add(value: unknown, key?: Key): FakeRequest<Key> {
    return this.write(value, key, false);
  }
  put(value: unknown, key?: Key): FakeRequest<Key> {
    return this.write(value, key, true);
  }
}

export class FakeTransaction {
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: Error | null = null;
  undo: (() => void)[] = [];
  private pending = 0;
  private finished = false;
  constructor(readonly factory: FakeIndexedDB, private db: DbData, readonly mode: string) {
    later(() => this.check());
  }
  objectStore(name: string): FakeStore {
    const data = this.db.stores.get(name);
    if (!data) {
      throw new NamedError('NotFoundError', `no store ${name}`);
    }
    return new FakeStore(this, data);
  }
  ask<T>(run: () => T): FakeRequest<T> {
    if (this.finished) {
      throw new NamedError('TransactionInactiveError', 'the transaction has finished');
    }
    const req = new FakeRequest<T>();
    this.pending += 1;
    later(() => {
      this.pending -= 1;
      if (this.finished) {
        return;
      }
      try {
        req.result = run();
        req.onsuccess?.(new FakeEvent());
      } catch (error) {
        req.error = error as Error;
        const event = new FakeEvent();
        if (!this.finished) {
          req.onerror?.(event);
          if (!event.propagationStopped) {
            this.error = req.error;
            this.onerror?.();
          }
          if (!event.defaultPrevented) {
            this.abort(req.error);
          }
        }
      }
      later(() => this.check());
    });
    return req;
  }
  private check(): void {
    if (!this.finished && this.pending === 0) {
      this.finished = true;
      this.oncomplete?.();
    }
  }
  abort(error: Error | null = null): void {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.error = error;
    for (const undo of this.undo.reverse()) {
      undo();
    }
    later(() => this.onabort?.());
  }
}

export class FakeDatabase {
  closed = false;
  constructor(private factory: FakeIndexedDB, readonly name: string, private data: DbData) {}
  get version(): number {
    return this.data.version;
  }
  get objectStoreNames(): NameList {
    return NameList.from([...this.data.stores.keys()].sort()) as NameList;
  }
  createObjectStore(name: string, options: { keyPath?: string | null; autoIncrement?: boolean } = {}): FakeStore {
    const store: StoreData = { keyPath: options.keyPath ?? null, autoIncrement: options.autoIncrement ?? false, indexes: new Map(), recs: [] };
    this.data.stores.set(name, store);
    return new FakeStore(new FakeTransaction(this.factory, this.data, 'versionchange'), store);
  }
  transaction(names: string | string[], mode = 'readonly'): FakeTransaction {
    for (const name of typeof names === 'string' ? [names] : names) {
      if (!this.data.stores.has(name)) {
        throw new NamedError('NotFoundError', `no store ${name}`);
      }
    }
    return new FakeTransaction(this.factory, this.data, mode);
  }
  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.data.connections.delete(this);
    if (this.data.connections.size === 0) {
      for (const run of this.data.pendingDelete.splice(0)) {
        run();
      }
    }
  }
}

export class FakeIndexedDB {
  dbs = new Map<string, DbData>();
  adds = 0;
  failAfterAdds: number | null = null;
  /** Leave databases() out (an old browser). */
  noDatabases = false;

  get databases(): (() => Promise<{ name: string; version: number }[]>) | undefined {
    if (this.noDatabases) {
      return undefined;
    }
    return async () => [...this.dbs].map(([name, d]) => ({ name, version: d.version }));
  }

  open(name: string, version?: number): FakeRequest<FakeDatabase> {
    const req = new FakeRequest<FakeDatabase>();
    later(() => {
      let data = this.dbs.get(name);
      const created = !data;
      if (!data) {
        data = { version: 0, stores: new Map(), connections: new Set(), pendingDelete: [] };
        this.dbs.set(name, data);
      }
      const target = version ?? Math.max(1, data.version);
      if (target < data.version) {
        req.error = new NamedError('VersionError', `${name} is at version ${data.version}`);
        req.onerror?.(new FakeEvent());
        return;
      }
      const connection = new FakeDatabase(this, name, data);
      data.connections.add(connection);
      req.result = connection;
      if (target > data.version) {
        const oldVersion = data.version;
        const tx = new FakeTransaction(this, data, 'versionchange');
        let aborted = false;
        const abort = tx.abort.bind(tx);
        tx.abort = (error?: Error | null) => {
          aborted = true;
          abort(error ?? null);
        };
        req.transaction = tx;
        const before = new Map(data.stores);
        req.onupgradeneeded?.(new FakeEvent(oldVersion));
        if (aborted) {
          data.stores = before;
          data.connections.delete(connection);
          if (created) {
            this.dbs.delete(name);
          }
          req.error = new NamedError('AbortError', 'the upgrade was aborted');
          req.onerror?.(new FakeEvent());
          return;
        }
        data.version = target;
      }
      req.onsuccess?.(new FakeEvent());
    });
    return req;
  }

  deleteDatabase(name: string): FakeRequest<undefined> {
    const req = new FakeRequest<undefined>();
    later(() => {
      const data = this.dbs.get(name);
      const remove = () => {
        this.dbs.delete(name);
        later(() => req.onsuccess?.(new FakeEvent()));
      };
      if (data && data.connections.size > 0) {
        data.pendingDelete.push(remove);
        req.onblocked?.(new FakeEvent());
        return;
      }
      remove();
    });
    return req;
  }

  /** Records of a store, for the checks. */
  records(db: string, store: string): Rec[] {
    return this.dbs.get(db)?.stores.get(store)?.recs.map((r) => ({ key: r.key, value: r.value })) ?? [];
  }

  /** A database made directly, for the set-up of a test. */
  seed(name: string, version: number, stores: Record<string, { keyPath?: string; records: [Key | null, unknown][] }>): void {
    const data: DbData = { version, stores: new Map(), connections: new Set(), pendingDelete: [] };
    for (const [store, s] of Object.entries(stores)) {
      const recs = s.records.map(([key, value]) => ({ key: (s.keyPath ? (value as Record<string, Key>)[s.keyPath] : key) as Key, value }));
      recs.sort((a, b) => compareKeys(a.key, b.key));
      data.stores.set(store, { keyPath: s.keyPath ?? null, autoIncrement: false, indexes: new Map(), recs });
    }
    this.dbs.set(name, data);
  }
}

/** Web Locks with one queue per name. */
export class FakeLocks {
  private tails = new Map<string, Promise<unknown>>();
  request<T>(name: string, callback: () => Promise<T>): Promise<T> {
    const before = this.tails.get(name) ?? Promise.resolve();
    const run = before.then(() => callback());
    this.tails.set(name, run.catch(() => undefined));
    return run;
  }
}

/** localStorage over a Map; `full` makes setItem throw (QuotaExceededError). */
export class FakeStorage {
  map = new Map<string, string>();
  full = false;
  get length(): number {
    return this.map.size;
  }
  key(i: number): string | null {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.full) {
      throw new NamedError('QuotaExceededError', 'the storage is full');
    }
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}
