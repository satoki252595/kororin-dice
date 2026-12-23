import { describe, expect, it } from 'vitest';
import { GAME } from './config';
import { createSave, createTelemetry, loadJSON, saveJSON, type KV, type SaveOptions } from './save';

function memory(): KV & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

interface V1 {
  coins: number;
}
interface V2 {
  gold: number;
  hats: string[];
}
const v1 = (storage: KV): SaveOptions<V1> => ({ version: 1, defaults: () => ({ coins: 0 }), storage });
const v2 = (storage: KV): SaveOptions<V2> => ({ version: 2, defaults: () => ({ gold: 0, hats: [] }), migrations: { 1: (o) => ({ gold: o.coins }) }, storage });

describe('save', () => {
  it('is new, then keeps what was written, under the prefix of the game only', () => {
    const kv = memory();
    const a = createSave(v1(kv));
    expect(a.loaded).toBe('new');
    a.data.coins = 7;
    expect(a.write()).toBe(true);
    const b = createSave(v1(kv));
    expect(b.loaded).toBe('ok');
    expect(b.data.coins).toBe(7);
    createTelemetry({}, { storage: kv }).flush();
    expect([...kv.map.keys()].every((k) => k.startsWith(GAME.prefix))).toBe(true);
  });

  it('migrates an older save, fills new fields, keeps a backup', () => {
    const kv = memory();
    const old = createSave(v1(kv));
    old.data.coins = 7;
    old.write();
    const s = createSave(v2(kv));
    expect(s.loaded).toBe('migrated');
    expect(s.data).toEqual({ gold: 7, hats: [] });
    expect(loadJSON('save-bak-v1', kv)).toEqual({ v: 1, data: { coins: 7 } });
  });

  it('survives a rollback of the release and the way back', () => {
    const kv = memory();
    const a = createSave(v1(kv));
    a.data.coins = 7;
    a.write();
    const b = createSave(v2(kv));
    b.data.hats.push('red');
    b.write();
    const back = createSave(v1(kv)); // the older build again
    expect(back.loaded).toBe('from-backup');
    expect(back.data.coins).toBe(7);
    expect(loadJSON('save-bak-v2', kv)).toEqual({ v: 2, data: { gold: 7, hats: ['red'] } });
  });

  it('takes damage for a new player instead of crashing', () => {
    for (const junk of ['{', '[]', '{"v":1}', '{"v":"x","data":{}}']) {
      const kv = memory();
      kv.setItem(`${GAME.prefix}save`, junk);
      const s = createSave(v1(kv));
      expect(s.loaded, junk).toBe('broken');
      expect(s.data).toEqual({ coins: 0 });
    }
    const broken: SaveOptions<V2> = { ...v2(memory()), migrations: { 1: () => { throw new Error('bug'); } } };
    saveJSON('save', { v: 1, data: { coins: 3 } }, broken.storage);
    expect(createSave(broken).data).toEqual({ gold: 0, hats: [] });
    expect(loadJSON('save-bak-v1', broken.storage)).not.toBeNull();
  });

  it('plays on without storage or with a full one', () => {
    expect(createSave({ ...v1(memory()), storage: null }).write()).toBe(false);
    const full: KV = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
    expect(createSave(v1(full)).write()).toBe(false);
  });
});

describe('telemetry', () => {
  it('is bounded, survives a reload and exports as JSON', () => {
    const kv = memory();
    const t = createTelemetry({ a: 1 }, { storage: kv, maxEvents: 3 });
    for (let i = 0; i < 5; i++) t.push({ i });
    t.flush();
    const again = createTelemetry({}, { storage: kv, maxEvents: 3 });
    expect(again.data().events.map((e) => e.i)).toEqual([2, 3, 4]);
    expect(again.data().dropped).toBe(2);
    expect(JSON.parse(again.exportJSON())).toMatchObject({ game: GAME.id });
  });
});
