/* Service worker. The tokens below are filled in by tools/release/vite-sw.ts at build time.
 *
 * The origin (<account>.github.io) is shared by several games: this worker touches only caches
 * that start with its own PREFIX, and only requests inside its own scope.
 *
 * - install: the whole shell or nothing. One missing file, or an index.html of another build (the
 *   host is still spreading a release), fails the install: the old worker and its complete cache
 *   stay, and the browser tries again on the next visit.
 * - A new worker waits. The page lets it take over on a safe screen ({type:'take-over'}), so an
 *   update can never replace files under a game in play.
 * - Every page is served from the cache of ONE build, never a mixture.
 * - Should the shell be gone (the games of this origin share one storage), the next visit online
 *   brings it back.
 * - Audio is not part of the install. It fills in after the activation, and file by file when it
 *   is used. Its URLs carry a content hash (?v=...), so unchanged files survive an update and
 *   changed ones can never be mistaken for old ones.
 */
const PREFIX = '__PREFIX__';
const BUILD_ID = '__BUILD_ID__';
const PRECACHE = /*__PRECACHE__*/ [];
const AUDIO = /*__AUDIO__*/ [];

const SHELL_CACHE = PREFIX + 'shell-' + BUILD_ID;
const AUDIO_CACHE = PREFIX + 'audio';
const SCOPE = self.registration.scope;
const abs = (p) => new URL(p, SCOPE).href;
const INDEX = abs('./index.html');
const SHELL_URLS = new Set(PRECACHE.map(abs));
const AUDIO_URLS = AUDIO.map(abs);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SHELL_CACHE);
        await Promise.all(
          PRECACHE.map(async (p) => cache.put(abs(p), await fresh(p))),
        );
      } catch (e) {
        await caches.delete(SHELL_CACHE);
        throw e;
      }
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) {
        if (k.startsWith(PREFIX + 'shell-') && k !== SHELL_CACHE) await caches.delete(k);
      }
      await self.clients.claim();
    })(),
  );
  // Not awaited by the activation: requests wait until that ends.
  void fillAudio();
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'take-over') event.waitUntil(self.skipWaiting());
  // A page is open: go on filling (the message keeps the worker alive). A waiting worker does not
  // start before it is in charge.
  if (type === 'hello' && self.registration.active && self.registration.active.state === 'activated') event.waitUntil(Promise.all([fillShell(), fillAudio()]));
});

/** A file of the shell, straight from the host; throws when it is missing or of another build. */
async function fresh(p) {
  const res = await fetch(new Request(abs(p), { cache: 'reload' }));
  if (!res.ok || res.redirected) throw new Error(`${p}: HTTP ${res.status}`);
  if (abs(p) === INDEX && !(await res.clone().text()).includes(BUILD_ID)) throw new Error('index.html is of another build');
  return res;
}

let mending = null;
/**
 * Another game on this origin, or the browser, may have thrown the shell away: bring back what is
 * missing. All of it or nothing, and what is still there stays. When the host already has another
 * build this fails, the pages come from the network, and the update brings the next shell.
 */
function fillShell() {
  mending ??= (async () => {
    const cache = await caches.open(SHELL_CACHE), gone = [];
    for (const p of PRECACHE) if (!(await cache.match(abs(p)))) gone.push(p);
    if (!gone.length) return;
    const files = await Promise.all(gone.map(fresh));
    await Promise.all(gone.map((p, i) => cache.put(abs(p), files[i])));
  })()
    .catch(() => undefined)
    .finally(() => {
      mending = null;
    });
  return mending;
}

let filling = null;
function fillAudio() {
  filling ??= (async () => {
    const cache = await caches.open(AUDIO_CACHE);
    let complete = true;
    for (const url of AUDIO_URLS) {
      try {
        if (await cache.match(url)) continue;
        const res = await fetch(new Request(url, { cache: 'no-cache' }));
        if (!res.ok) throw new Error(String(res.status));
        await cache.put(url, res);
      } catch {
        complete = false; // offline or full: on use, or at the next hello
      }
    }
    // Files of older releases go only when this release has everything.
    if (complete) {
      const mine = new Set(AUDIO_URLS);
      for (const req of await cache.keys()) if (!mine.has(req.url)) await cache.delete(req);
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      filling = null;
    });
  return filling;
}

/** A cache that cannot be read is a miss, never an error. */
async function cached(name, url) {
  try {
    return (await (await caches.open(name)).match(url)) || null;
  } catch {
    return null;
  }
}

async function shell(req, url) {
  return (await cached(SHELL_CACHE, url)) || fetch(req);
}

async function audio(req) {
  const hit = await cached(AUDIO_CACHE, req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && AUDIO_URLS.includes(req.url)) {
    try {
      await (await caches.open(AUDIO_CACHE)).put(req.url, res.clone());
    } catch {
      /* full: serve it anyway */
    }
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE) || req.headers.has('range')) return;
  const u = new URL(req.url);
  const bare = u.origin + u.pathname;
  if (u.pathname.includes('/audio/')) {
    event.respondWith(audio(req));
    return;
  }
  // './' and './?dbg=1' are index.html; anything this build does not know goes to the network
  const key = bare === SCOPE ? INDEX : bare;
  if (SHELL_URLS.has(key)) event.respondWith(shell(req, key));
});
