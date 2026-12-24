/**
 * No test and no tool may play through the speakers of the machine it runs on (a headless WebKit
 * does). This goes into every page before its own scripts: the sound is made as always, and dies
 * in a gain of 0 right before the speakers. It is never part of the game.
 */
function silence() {
  if (window.__silent) return;
  window.__silent = true;
  const { connect, disconnect } = AudioNode.prototype, ends = new WeakMap();
  const real = (d) => d instanceof AudioDestinationNode && !(d.context instanceof OfflineAudioContext);
  const end = (d) => {
    let g = ends.get(d);
    if (!g) {
      g = d.context.createGain();
      g.gain.value = 0;
      connect.call(g, d);
      ends.set(d, g);
    }
    return g;
  };
  AudioNode.prototype.connect = function (to, ...more) {
    if (!real(to)) return connect.call(this, to, ...more);
    connect.call(this, end(to), ...more);
    return to;
  };
  AudioNode.prototype.disconnect = function (...to) {
    if (to.length && real(to[0])) to[0] = end(to[0]);
    return disconnect.apply(this, to);
  };
  const { play } = HTMLMediaElement.prototype;
  HTMLMediaElement.prototype.play = function () {
    this.muted = true;
    return play.call(this);
  };
}
export const SILENCE = `(${silence})()`;

/** Every page this browser opens from now on is silent. */
export function hush(browser) {
  const { newContext, newPage } = browser;
  browser.newContext = async function (...a) {
    const ctx = await newContext.apply(this, a);
    await ctx.addInitScript(SILENCE);
    return ctx;
  };
  browser.newPage = async function (...a) {
    const page = await newPage.apply(this, a);
    await page.addInitScript(SILENCE);
    return page;
  };
  return browser;
}
