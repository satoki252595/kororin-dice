/**
 * save: everything this game keeps on the device. Every key gets the game's prefix (several
 * games share one origin), and nothing here throws: without storage (private mode, quota) the
 * game plays on and simply forgets.
 *
 * - `createSave()`: one versioned document with migrations. Before a migration the old document
 *   is copied to `<prefix>save-bak-v<old>`. If the stored version is NEWER than this build (the
 *   release was rolled back), it is copied to `save-bak-v<new>` too and the newest backup this
 *   build can read is used, so neither direction loses a save.
 * - `createTelemetry()`: a bounded list of local events for tuning. It is never sent anywhere;
 *   `exportJSON()` gives the text and `download()` saves it as a file when a tester asks.
 */

import { GAME, ownKey } from './config';

export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function saveJSON(name: string, value: unknown, storage: KV | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(ownKey(name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadJSON<T>(name: string, storage: KV | null = defaultStorage()): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ownKey(name));
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function removeKey(name: string, storage: KV | null = defaultStorage()): void {
  try {
    storage?.removeItem(ownKey(name));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- versioned save

interface SaveDoc {
  v: number;
  data: Record<string, unknown>;
}

/** Turns the data of version `n` into the data of version `n + 1`. */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

export interface SaveOptions<T extends object> {
  version: number;
  /** A complete save for a new player. Fields missing in a loaded save are taken from here. */
  defaults: () => T;
  /** `migrations[1]` goes from version 1 to 2, and so on; needed for every older version. */
  migrations?: Record<number, Migration>;
  storage?: KV | null;
  name?: string;
}

export interface Save<T extends object> {
  /** The live save; change it, then call `write()`. */
  data: T;
  write(): boolean;
  /** Back to defaults (a "erase my data" button). */
  reset(): void;
  /** What happened on load, for telemetry. */
  readonly loaded: 'new' | 'ok' | 'migrated' | 'from-backup' | 'broken';
}

export function createSave<T extends object>(opts: SaveOptions<T>): Save<T> {
  const name = opts.name ?? 'save';
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const backupName = (v: number): string => `${name}-bak-v${v}`;

  const upgrade = (doc: SaveDoc): T | null => {
    let { v, data } = doc;
    try {
      while (v < opts.version) {
        const m = opts.migrations?.[v];
        if (!m) return null;
        data = m(structuredClone(data));
        v++;
      }
    } catch {
      return null;
    }
    return { ...opts.defaults(), ...data } as T;
  };

  const load = (): { data: T; loaded: Save<T>['loaded'] } => {
    const raw = loadJSON<unknown>(name, storage);
    if (raw === null) {
      // absent, or present but not JSON
      let present = false;
      try {
        present = !!storage?.getItem(ownKey(name));
      } catch {
        /* no storage */
      }
      return { data: opts.defaults(), loaded: present ? 'broken' : 'new' };
    }
    if (!isDoc(raw)) return { data: opts.defaults(), loaded: 'broken' };
    if (raw.v === opts.version) return { data: { ...opts.defaults(), ...raw.data } as T, loaded: 'ok' };
    saveJSON(backupName(raw.v), raw, storage);
    if (raw.v < opts.version) {
      const data = upgrade(raw);
      return data ? { data, loaded: 'migrated' } : { data: opts.defaults(), loaded: 'broken' };
    }
    for (let v = opts.version; v >= 1; v--) {
      const b = loadJSON<unknown>(backupName(v), storage);
      const data = isDoc(b) ? upgrade(b) : null;
      if (data) return { data, loaded: 'from-backup' };
    }
    return { data: opts.defaults(), loaded: 'new' };
  };

  const first = load();
  const save: Save<T> = {
    data: first.data,
    loaded: first.loaded,
    write: () => saveJSON(name, { v: opts.version, data: save.data }, storage),
    reset: () => {
      save.data = opts.defaults();
      removeKey(name, storage);
    },
  };
  return save;
}

function isDoc(x: unknown): x is SaveDoc {
  const d = x as SaveDoc | null;
  return !!d && typeof d === 'object' && Number.isInteger(d.v) && d.v >= 1 && !!d.data && typeof d.data === 'object' && !Array.isArray(d.data);
}

// ---------------------------------------------------------------- telemetry (local only)

export interface TelemetryDoc {
  game: string;
  build: string;
  meta: Record<string, unknown>;
  /** Newest last; the oldest are dropped after `maxEvents`. */
  events: Record<string, unknown>[];
  dropped: number;
}

export interface Telemetry {
  push(event: Record<string, unknown>): void;
  set(field: string, value: unknown): void;
  data(): TelemetryDoc;
  flush(): boolean;
  clear(): void;
  /** The whole document as text. */
  exportJSON(): string;
  /** Save it as a file on this device (needs a tap on iOS). */
  download(): void;
}

export function createTelemetry(
  meta: Record<string, unknown> = {},
  opts: { build?: string; maxEvents?: number; storage?: KV | null; name?: string } = {},
): Telemetry {
  const name = opts.name ?? 'telemetry';
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const max = opts.maxEvents ?? 1000;
  const old = loadJSON<Partial<TelemetryDoc>>(name, storage);
  const doc: TelemetryDoc = {
    game: GAME.id,
    build: opts.build ?? '',
    meta: { ...meta },
    events: old && Array.isArray(old.events) ? old.events.slice(-max) : [],
    dropped: old && typeof old.dropped === 'number' ? old.dropped : 0,
  };
  const flush = (): boolean => saveJSON(name, doc, storage);
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }
  const exportJSON = (): string => JSON.stringify(doc, null, 1);
  return {
    push: (event) => {
      doc.events.push(event);
      if (doc.events.length > max) {
        doc.events.shift();
        doc.dropped++;
      }
    },
    set: (field, value) => {
      doc.meta[field] = value;
    },
    data: () => doc,
    flush,
    clear: () => {
      doc.events.length = 0;
      doc.dropped = 0;
      removeKey(name, storage);
    },
    exportJSON,
    download: () => {
      const url = URL.createObjectURL(new Blob([exportJSON()], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${GAME.id}-telemetry.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  };
}
