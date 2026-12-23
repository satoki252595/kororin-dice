/**
 * The picture of a run, to show to someone. No name of a person and no address stands on it, and
 * it goes nowhere by itself: the share sheet of the phone opens, and the player decides.
 */
import { button, el } from './dom';
import ShotWorker from './share.worker?worker&inline';
import { drawShot, type Raw, type Shot } from './shot';

export class Share {
  private file: File | null = null;
  private url = '';
  private sharing = false;
  /** Number of the picture that is wanted; an older one that arrives late is dropped. */
  private turn = 0;
  private worker: Worker | null = null;
  private readonly parent: HTMLElement;
  private readonly onReady: () => void;
  constructor(parent: HTMLElement, onReady: () => void) {
    this.parent = parent;
    this.onReady = onReady;
  }
  clear(): void {
    this.turn++;
    if (this.url) URL.revokeObjectURL(this.url);
    this.file = null;
    this.url = '';
  }
  /** Made as soon as the result shows, so that a tap can open the share sheet without waiting. */
  prepare(shot: Shot, king: Promise<Raw>, rest: Promise<Raw>): void {
    const turn = this.turn;
    void this.draw(shot, king, rest).then((b) => {
      if (!b || turn !== this.turn) return;
      this.file = new File([b], 'hanakoro.png', { type: 'image/png' });
      this.url = URL.createObjectURL(b);
      this.onReady();
    }, () => undefined);
  }
  /** The finished picture as an address, for looking at it. */
  async picture(shot: Shot, king: Promise<Raw>, rest: Promise<Raw>): Promise<string> {
    return URL.createObjectURL((await this.draw(shot, king, rest))!);
  }
  /** Drawn and packed beside the page; a browser that cannot (iOS before 16.4) does it here. */
  private async draw(shot: Shot, king_: Promise<Raw>, rest_: Promise<Raw>): Promise<Blob | null> {
    const [king, rest] = await Promise.all([king_, rest_]);
    const aside = await this.beside({ shot, king, rest });
    if (aside) return aside;
    const cv = drawShot((w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), shot, king, rest) as HTMLCanvasElement;
    return new Promise((ok) => cv.toBlob(ok, 'image/png'));
  }
  private beside(job: { shot: Shot; king: Raw; rest: Raw }): Promise<Blob | null> {
    if (typeof OffscreenCanvas === 'undefined') return Promise.resolve(null);
    return new Promise((ok) => {
      try {
        const w = (this.worker ??= new ShotWorker());
        w.onmessage = (e: MessageEvent<Blob | null>) => ok(e.data);
        w.onerror = () => ok(null);
        w.postMessage(job);
      } catch {
        ok(null);
      }
    });
  }
  get ready(): boolean {
    return !!this.file;
  }
  /** Inside the tap, and nothing awaited before `share`: Safari would refuse it. */
  open(): void {
    const { file } = this;
    if (!file || this.sharing) return;
    const data = { files: [file] };
    let can = false;
    try {
      can = !!navigator.canShare?.(data);
    } catch {
      /* an old browser: show the picture */
    }
    if (!can) return this.show();
    this.sharing = true; // a second tap while the sheet comes up would be refused
    navigator.share(data).catch((e: unknown) => {
      if ((e as Error)?.name !== 'AbortError') this.show(); // AbortError = the player closed the sheet
    }).finally(() => (this.sharing = false));
  }
  private show(): void {
    const box = el('div', 'k-shot', this.parent);
    el('img', '', box).src = this.url;
    el('div', 'say', box, 'ながおしで ほぞん');
    button('k-btn white', box, 'とじる', () => box.remove());
  }
}
