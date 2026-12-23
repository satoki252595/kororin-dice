/** Pictures for the screens, taken once from the meshes of the stage and kept as data URLs. */
import { ITEMS } from '../art/accessories';
import { type Raw, upright } from './shot';
import type { View } from './view';

const LAND = 220, HEAD = 128, ITEM = 104;
const CAST = [0, 1, 2, 3, 4, 5].map((v) => ({ v }));

export class Pics {
  private readonly view: View;
  private lands: string[] = [];
  private readonly sheets = new Map<number, string[]>();
  private readonly ones = new Map<string, string>();
  private worn: string[] = [];
  private wornFor = '';
  private readonly busy = new Set<string>();

  constructor(view: View) {
    this.view = view;
  }
  private cut(sheet: HTMLCanvasElement, size: number): string[] {
    const out: string[] = [];
    for (const one of this.cuts(sheet, size)) out.push(one);
    return out;
  }
  private *cuts(sheet: HTMLCanvasElement, size: number): Generator<string> {
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
    cv.width = cv.height = size;
    for (let y = 0; y < sheet.height; y += size) {
      for (let x = 0; x < sheet.width; x += size) {
        c.clearRect(0, 0, size, size);
        c.drawImage(sheet, -x, -y);
        yield cv.toDataURL();
      }
    }
  }
  /** From the pixels of the GPU, one picture in each turn of the page. */
  private async slowly(raw: Raw, size: number): Promise<string[]> {
    const rest = (): Promise<unknown> => new Promise((r) => setTimeout(r, 20)), cv = document.createElement('canvas'), out: string[] = [];
    cv.width = raw.w;
    cv.height = raw.h;
    const data = new ImageData(upright(raw), raw.w, raw.h);
    await rest();
    cv.getContext('2d')!.putImageData(data, 0, 0);
    for (const one of this.cuts(cv, size)) {
      out.push(one);
      await rest();
    }
    return out;
  }
  /** Take the pictures of the home (faces) or of the map (islets) before somebody looks. */
  async prepare(what: 'faces' | 'lands'): Promise<void> {
    const { view } = this, key = view.wardrobe.on.join();
    if (this.busy.has(what) || (what === 'faces' ? key === this.wornFor && this.worn.length : this.lands.length)) return;
    this.busy.add(what);
    try {
      if (what === 'lands') {
        const lands = await this.slowly(await view.landsLater(LAND), LAND);
        if (!this.lands.length) this.lands = lands;
      } else {
        const worn = await this.slowly(await view.headsLater(CAST, 6, HEAD), HEAD);
        // dressed anew in the meantime: these are old pictures
        if (view.wardrobe.on.join() === key && this.wornFor !== key) {
          this.wornFor = key;
          this.worn = worn;
        }
      }
    } catch {
      // then they are taken when they are needed
    }
    this.busy.delete(what);
  }
  /** The islet of an island picture (index in THEMES). */
  land(theme: number): string {
    if (!this.lands.length) this.lands = this.cut(this.view.lands(LAND), LAND);
    return this.lands[theme] ?? '';
  }
  /** One animal with one accessory. The picture book takes all of them at once, the result only the one it shows. */
  item(v: number, id: string, all = false): string {
    let s = this.sheets.get(v);
    if (!s && all) this.sheets.set(v, (s = this.cut(this.view.items(v, ITEM), ITEM)));
    if (s) return s[ITEMS.findIndex((i) => i.id === id)] ?? '';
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
