/**
 * config: the one place that knows which game this is. Everything stored on the device goes
 * through `ownKey()`, because several games share the origin (<account>.github.io).
 */
import config from '../../game.config.json';

export const GAME = config;

/** localStorage key (or cache name) with this game's prefix: ownKey('save') -> 'gyupon-save'. */
export function ownKey(name: string): string {
  return name.startsWith(GAME.prefix) ? name : GAME.prefix + name;
}

/** True only with ?dbg=1 in the URL: the only switch that creates window.__dbg. */
export function isDebug(): boolean {
  try {
    return new URLSearchParams(location.search).get('dbg') === '1';
  } catch {
    return false;
  }
}
