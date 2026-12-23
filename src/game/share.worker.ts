/** Draws and packs the picture of a run beside the page, so that no frame of the result waits for it. */
import { drawShot, type Raw, type Shot } from './shot';

self.onmessage = (e: MessageEvent<{ shot: Shot; king: Raw; rest: Raw }>): void => {
  const { shot, king, rest } = e.data;
  void (async () => {
    try {
      const cv = drawShot((w, h) => new OffscreenCanvas(w, h), shot, king, rest) as OffscreenCanvas;
      self.postMessage(await cv.convertToBlob({ type: 'image/png' }));
    } catch {
      self.postMessage(null); // the page does it itself
    }
  })();
};
