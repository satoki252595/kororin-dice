#!/usr/bin/env node
/**
 * Tiny static server, no dependencies.
 *
 *   node tools/serve.mjs <port> <folder> [base]
 *   node tools/serve.mjs 8080 dist            -> http://<this-mac>:8080/
 *   node tools/serve.mjs 8080 dist /td/       -> http://<this-mac>:8080/td/
 *
 * Listens on all interfaces (IPv4 and IPv6) so a phone on the same Wi-Fi or the iOS
 * Simulator can open it. Sends correct content types and no-cache headers. GET/HEAD only.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [portArg, folderArg, baseArg = '/'] = process.argv.slice(2);
if (!portArg || !folderArg) {
  console.error('usage: node tools/serve.mjs <port> <folder> [base]');
  process.exit(2);
}
const port = Number(portArg);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`bad port: ${portArg}`);
  process.exit(2);
}
const root = path.resolve(folderArg);
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  console.error(`not a folder: ${root}`);
  process.exit(2);
}
const trimmed = baseArg.replace(/^\/+|\/+$/g, '');
const base = trimmed ? `/${trimmed}/` : '/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

const NO_CACHE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...NO_CACHE, ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const done = (status) => console.log(`${status} ${req.method} ${req.url}`);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    done(405);
    return send(res, 405, 'method not allowed\n', { Allow: 'GET, HEAD' });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  } catch {
    done(400);
    return send(res, 400, 'bad request\n');
  }
  if (pathname === base.slice(0, -1) || (pathname === '/' && base !== '/')) {
    done(302);
    return send(res, 302, '', { Location: base });
  }
  if (!pathname.startsWith(base)) {
    done(404);
    return send(res, 404, 'not found\n');
  }
  let file = path.join(root, pathname.slice(base.length));
  if (file !== root && !file.startsWith(root + path.sep)) {
    done(403);
    return send(res, 403, 'forbidden\n');
  }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) {
      file = path.join(file, 'index.html');
      try {
        st = fs.statSync(file);
      } catch {
        err = new Error('no index');
      }
    }
    if (err || !st.isFile()) {
      done(404);
      return send(res, 404, 'not found\n');
    }
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, ...NO_CACHE });
    done(200);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

function printUrls() {
  console.log(`serving ${root}`);
  console.log(`  http://localhost:${port}${base}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${port}${base}`);
    }
  }
}

server.on('error', (e) => {
  if (e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL') {
    // No IPv6 on this machine: fall back to IPv4 only.
    server.listen(port, '0.0.0.0', printUrls);
    return;
  }
  console.error(e.code === 'EADDRINUSE' ? `port ${port} is already in use` : e.message);
  process.exit(1);
});
// '::' accepts IPv4 and IPv6 on macOS and Linux (dual stack).
server.listen(port, '::', printUrls);
