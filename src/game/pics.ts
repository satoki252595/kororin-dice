/** Pictures for the screens, taken once from the meshes of the stage and kept as data URLs. */
import { ITEMS } from '../art/accessories';
import { type Raw, upright } from './shot';
import type { View } from './view';

const LAND = 220, HEAD = 128, ITEM = 104, PART = 4;
const CAST = [0, 1, 2, 3, 4, 5].map((v) => ({ v }));

/** Stands in an image until its picture has come. */
const NONE = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
/** Canvases that are only read: kept in memory, not on the GPU. */
const SOFT: CanvasRenderingContext2DSettings = { willReadFrequently: true };
/** All 28 accessories on one animal, seven in a row. */
const dressed = (v: number): { v: number; id: string }[] => ITEMS.map((i) => ({ v, id: i.id }));
export type Sheet = 'faces' | 'lands' | 'items';

export class Pics {
  private readonly view: View;
  private lands: string[] = [];
  private readonly sheets = new Map<number, string[]>();
  private readonly ones = new Map<string, string>();
  private worn: string[] = [];
  private wornFor = '';
  private readonly busy = new Set<string>();
  /** Images on a screen whose picture is still being made. */
  private waiting = new Set<HTMLImageElement>();

  constructor(view: View) {
    this.view = view;
  }
  private cut(sheet: HTMLCanvasElement, size: number): string[] {
    const out: string[] = [];
    for (const one of this.cuts(sheet, size)) out.push(one);
    return out;
  }
  private *cuts(sheet: HTMLCanvasElement, size: number): Generator<string> {
    const cv = document.createElement('canvas'), c = cv.getContext('2d', SOFT)!;
    cv.width = cv.height = size;
    for (let y = 0; y < sheet.height; y += size) {
      for (let x = 0; x < sheet.width; x += size) {
        c.clearRect(0, 0, size, size);
        c.drawImage(sheet, -x, -y);
        yield cv.toDataURL();
      }
    }
  }
  /** From the pixels of the GPU, a few milliseconds of work in each turn of the page; quicker while empty cells are looked at. */
  private async slowly(raw: Raw, size: number): Promise<string[]> {
    const rest = (): Promise<unknown> => new Promise((r) => setTimeout(r, this.waiting.size ? 0 : 20)), cv = document.createElement('canvas'), out: string[] = [];
    cv.width = raw.w;
    cv.height = raw.h;
    const data = new ImageData(upright(raw), raw.w, raw.h);
    await rest();
    cv.getContext('2d', SOFT)!.putImageData(data, 0, 0);
    let t = performance.now();
    for (const one of this.cuts(cv, size)) {
      out.push(one);
      if (performance.now() - t < (this.waiting.size ? 10 : 5)) continue;
      await rest();
      t = performance.now();
    }
    return out;
  }
  private has(what: Sheet, v: number): boolean {
    if (what === 'faces') return this.worn.length > 0 && this.wornFor === this.view.wardrobe.on.join();
    return what === 'lands' ? this.lands.length > 0 : this.sheets.get(v)?.length === ITEMS.length;
  }
  /** Take a sheet of pictures before somebody looks, or while they do: no frame waits for it. `v` = the animal of the items. */
  async prepare(what: Sheet, v = 0): Promise<void> {
    const { view } = this, key = view.wardrobe.on.join(), name = what + v;
    if (this.busy.has(name) || this.has(what, v)) return;
    this.busy.add(name);
    try {
      if (what === 'lands') {
        const lands = await this.slowly(await view.landsLater(LAND), LAND);
        if (!this.lands.length) this.lands = lands;
      } else if (what === 'items') {
        // a few at a time: all 28 at once would be one long frame
        const all: string[] = [], list = dressed(v);
        this.sheets.set(v, all);
        while (all.length < list.length) {
          all.push(...(await this.slowly(await view.headsLater(list.slice(all.length, all.length + PART), PART, ITEM), ITEM)));
          this.arrived();
          await new Promise((r) => setTimeout(r, 0));
        }
      } else {
        const worn = await this.slowly(await view.headsLater(CAST, 6, HEAD), HEAD);
        // dressed anew in the meantime: these are old pictures
        if (view.wardrobe.on.join() === key && this.wornFor !== key) {
          this.wornFor = key;
          this.worn = worn;
        }
      }
    } catch {
      // then all at once, with one long frame
      try {
        if (this.waiting.size) this.now(what, v);
      } catch {
        this.waiting.clear(); // no picture at all: the cells stay as they are
      }
    }
    this.busy.delete(name);
    this.arrived();
  }
  private arrived(): void {
    const list = [...this.waiting];
    this.waiting.clear();
    for (const img of list) if (img.isConnected) this.put(img);
  }
  /** The same at once: the page waits for the GPU. Only while nobody plays. */
  now(what: Sheet, v = 0): void {
    if (this.has(what, v)) return;
    if (what === 'faces') this.face(v);
    else if (what === 'lands') this.land(v);
    else this.sheets.set(v, this.cut(this.view.heads(dressed(v), 7, ITEM), ITEM));
  }
  /** Sets every `<img data-pic="faces:2">` (also `lands:3`, `items:0:ribon`): now, or as soon as its picture has come. */
  fill(root: HTMLElement): void {
    for (const img of root.querySelectorAll<HTMLImageElement>('img[data-pic]')) this.put(img);
  }
  private put(img: HTMLImageElement): void {
    const [what, n, id] = img.dataset.pic!.split(':') as [Sheet, string, string?], v = Number(n);
    // faces in the clothes of a moment ago are better than none
    const src = what === 'faces' ? this.worn[v] : what === 'lands' ? this.lands[v] : this.sheets.get(v)?.[ITEMS.findIndex((i) => i.id === id)];
    img.src = src || NONE;
    const sheet = what === 'items' ? v : 0;
    if (this.has(what, sheet)) return;
    this.waiting.add(img);
    void this.prepare(what, sheet);
  }
  /** The islet of an island picture (index in THEMES). */
  land(theme: number): string {
    if (!this.lands.length) this.lands = this.cut(this.view.lands(LAND), LAND);
    return this.lands[theme] ?? '';
  }
  /** One animal with one accessory, for the result: only the one it shows. */
  item(v: number, id: string): string {
    const s = this.sheets.get(v);
    const ready = s?.[ITEMS.findIndex((i) => i.id === id)];
    if (ready) return ready;
    const key = `${v}${id}`;
    let one = this.ones.get(key);
    if (!one) this.ones.set(key, (one = this.view.heads([{ v, id }], 1, ITEM).toDataURL()));
    return one;
  }
  /** An animal in what it wears now. */
  face(v: number): string {
    const { on } = this.view.wardrobe, key = on.join();
    if (key !== this.wornFor || !this.worn.length) {
      this.wornFor = key;
      this.worn = this.cut(this.view.heads(CAST, 6, HEAD), HEAD);
    }
    return this.worn[v] ?? '';
  }
}
