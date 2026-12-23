/** Pictures for the screens, taken once from the meshes of the stage and kept as data URLs. */
import { ITEMS } from '../art/accessories';
import type { View } from './view';

const LAND = 220, HEAD = 128, ITEM = 104;

export class Pics {
  private readonly view: View;
  private lands: string[] = [];
  private readonly sheets = new Map<number, string[]>();
  private readonly ones = new Map<string, string>();
  private worn: string[] = [];
  private wornFor = '';

  constructor(view: View) {
    this.view = view;
  }
  private cut(sheet: HTMLCanvasElement, size: number): string[] {
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!, out: string[] = [];
    cv.width = cv.height = size;
    for (let y = 0; y < sheet.height; y += size) {
      for (let x = 0; x < sheet.width; x += size) {
        c.clearRect(0, 0, size, size);
        c.drawImage(sheet, -x, -y);
        out.push(cv.toDataURL());
      }
    }
    return out;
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
      this.worn = this.cut(this.view.heads([0, 1, 2, 3, 4, 5].map((k) => ({ v: k })), 6, HEAD), HEAD);
    }
    return this.worn[v] ?? '';
  }
}
