/**
 * pointer: one Pointer Events path for touch and mouse.
 *
 * - Tap vs drag is decided by DISTANCE, not time: a press becomes a drag once it has moved
 *   more than `threshold` (8) CSS px from where it went down; otherwise its release is a tap.
 * - Pointer capture: moves and the release keep coming even if the finger leaves the canvas.
 * - One active pointer at a time; extra fingers are ignored.
 * - Edge band: a press that starts within `edgeBand` (16) px of the left or right edge of the
 *   visible page may still be a TAP, but if it moves past the threshold it is cancelled
 *   (`cancel('edge')`) instead of becoming a drag, because on iOS that is the back swipe.
 *   This applies to mouse as well, so touch and mouse behave the same.
 *
 * `GestureTracker` is the pure state machine (unit-tested, client coordinates);
 * `attachPointer` wires it to DOM events and converts points to canvas CSS px.
 */

export interface GestureOptions {
  /** Movement in CSS px that turns a press into a drag. Default 8. */
  threshold?: number;
  /** Width of the ignore band at the left and right page edges, CSS px. Default 16. */
  edgeBand?: number;
}

export type GestureEvent =
  | { type: 'down'; x: number; y: number; edge: boolean }
  | { type: 'tap'; x: number; y: number }
  | { type: 'dragstart'; x: number; y: number; startX: number; startY: number }
  | { type: 'dragmove'; x: number; y: number; startX: number; startY: number }
  | { type: 'dragend'; x: number; y: number; startX: number; startY: number }
  | { type: 'cancel'; reason: 'edge' | 'cancel'; wasDragging: boolean };

export class GestureTracker {
  readonly threshold: number;
  readonly edgeBand: number;
  private id: number | null = null;
  private sx = 0;
  private sy = 0;
  private dragging = false;
  private edge = false;
  private dead = false;

  constructor(opts: GestureOptions = {}) {
    this.threshold = opts.threshold ?? 8;
    this.edgeBand = opts.edgeBand ?? 16;
  }

  get active(): boolean {
    return this.id !== null;
  }

  get isDragging(): boolean {
    return this.dragging;
  }

  /** `pageLeft`/`pageWidth`: the visible page's left edge and width in client px. */
  down(id: number, x: number, y: number, pageLeft: number, pageWidth: number): GestureEvent[] {
    if (this.id !== null) return [];
    this.id = id;
    this.sx = x;
    this.sy = y;
    this.dragging = false;
    this.dead = false;
    const rel = x - pageLeft;
    this.edge = rel < this.edgeBand || rel > pageWidth - this.edgeBand;
    return [{ type: 'down', x, y, edge: this.edge }];
  }

  move(id: number, x: number, y: number): GestureEvent[] {
    if (id !== this.id || this.dead) return [];
    const base = { x, y, startX: this.sx, startY: this.sy };
    if (this.dragging) return [{ type: 'dragmove', ...base }];
    if (Math.hypot(x - this.sx, y - this.sy) <= this.threshold) return [];
    if (this.edge) {
      this.dead = true;
      return [{ type: 'cancel', reason: 'edge', wasDragging: false }];
    }
    this.dragging = true;
    return [{ type: 'dragstart', ...base }, { type: 'dragmove', ...base }];
  }

  up(id: number, x: number, y: number): GestureEvent[] {
    if (id !== this.id) return [];
    const out: GestureEvent[] = this.move(id, x, y).filter((e) => e.type !== 'dragmove');
    const wasDead = this.dead;
    const wasDragging = this.dragging;
    this.reset();
    if (wasDead) return out;
    if (wasDragging) return [...out, { type: 'dragend', x, y, startX: this.sx, startY: this.sy }];
    return [...out, { type: 'tap', x, y }];
  }

  cancel(id: number): GestureEvent[] {
    if (id !== this.id) return [];
    const wasDead = this.dead;
    const wasDragging = this.dragging;
    this.reset();
    return wasDead ? [] : [{ type: 'cancel', reason: 'cancel', wasDragging }];
  }

  private reset(): void {
    this.id = null;
    this.dragging = false;
    this.edge = false;
    this.dead = false;
  }
}

// ---------------------------------------------------------------- DOM part

export interface LocalPoint {
  x: number;
  y: number;
}

export interface PointerHandlers {
  /** Every press. `edge` = started in the edge band (can only become a tap). */
  down?(p: LocalPoint, edge: boolean, e: PointerEvent): void;
  tap?(p: LocalPoint, e: PointerEvent): void;
  dragStart?(p: LocalPoint, start: LocalPoint, e: PointerEvent): void;
  dragMove?(p: LocalPoint, start: LocalPoint, e: PointerEvent): void;
  dragEnd?(p: LocalPoint, start: LocalPoint, e: PointerEvent): void;
  /** Gesture abandoned: `edge` (moved from the edge band) or `cancel` (system took it). */
  cancel?(reason: 'edge' | 'cancel', wasDragging: boolean, e: PointerEvent): void;
}

export interface PointerOptions extends GestureOptions {
  /** Client px to game px. Default: relative to the element's bounding box. */
  toLocal?: (clientX: number, clientY: number) => LocalPoint;
}

export interface PointerStats {
  taps: number;
  drags: number;
  edgeIgnored: number;
}

export interface PointerBinding {
  readonly stats: PointerStats;
  readonly tracker: GestureTracker;
  detach(): void;
}

export function attachPointer(el: HTMLElement, h: PointerHandlers, opts: PointerOptions = {}): PointerBinding {
  const tracker = new GestureTracker(opts);
  const stats: PointerStats = { taps: 0, drags: 0, edgeIgnored: 0 };
  const toLocal =
    opts.toLocal ??
    ((cx: number, cy: number): LocalPoint => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    });
  let start: LocalPoint = { x: 0, y: 0 };

  const dispatch = (events: GestureEvent[], e: PointerEvent): void => {
    for (const ev of events) {
      switch (ev.type) {
        case 'down':
          start = toLocal(ev.x, ev.y);
          h.down?.(start, ev.edge, e);
          break;
        case 'tap':
          stats.taps++;
          h.tap?.(toLocal(ev.x, ev.y), e);
          break;
        case 'dragstart':
          stats.drags++;
          h.dragStart?.(toLocal(ev.x, ev.y), start, e);
          break;
        case 'dragmove':
          h.dragMove?.(toLocal(ev.x, ev.y), start, e);
          break;
        case 'dragend':
          h.dragEnd?.(toLocal(ev.x, ev.y), start, e);
          break;
        case 'cancel':
          if (ev.reason === 'edge') stats.edgeIgnored++;
          h.cancel?.(ev.reason, ev.wasDragging, e);
          break;
      }
    }
  };

  const onDown = (e: PointerEvent): void => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const vv = window.visualViewport;
    const left = vv ? vv.offsetLeft : 0;
    const width = vv ? vv.width : window.innerWidth;
    const evs = tracker.down(e.pointerId, e.clientX, e.clientY, left, width);
    if (evs.length === 0) return;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best effort */
    }
    dispatch(evs, e);
  };
  const onMove = (e: PointerEvent): void => {
    if (!tracker.active) return;
    // Coalesced events give the full path on iOS/Chrome; the last one is enough for games.
    dispatch(tracker.move(e.pointerId, e.clientX, e.clientY), e);
  };
  const onUp = (e: PointerEvent): void => dispatch(tracker.up(e.pointerId, e.clientX, e.clientY), e);
  const onCancel = (e: PointerEvent): void => dispatch(tracker.cancel(e.pointerId), e);

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
  el.addEventListener('lostpointercapture', onCancel);

  return {
    stats,
    tracker,
    detach: () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onCancel);
      el.removeEventListener('lostpointercapture', onCancel);
    },
  };
}
