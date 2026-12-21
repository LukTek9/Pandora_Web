// Petit serveur statique sans dépendance : node serve.mjs [port]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url)), port = +(process.argv[2] ?? 3000);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
createServer((q, r) => {
  try {
    const p = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!(p + sep).startsWith(root)) throw 0;
    const f = p.endsWith(sep) ? p + 'index.html' : p; if (!statSync(f).isFile()) throw 0;
    r.writeHead(200, { 'Content-Type': types[extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }); createReadStream(f).pipe(r);
  } catch { r.writeHead(404).end('404'); }
}).listen(port, '127.0.0.1', () => console.log(`Velunor : http://localhost:${port}/`));
