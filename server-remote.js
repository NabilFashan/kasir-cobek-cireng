// Kasir Cobek Cireng — sync backend (zero deps, JSON store, CORS)
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const PORT = process.env.PORT || 8095;
const DBF = path.join(__dirname, 'db.json');

let db = { penjualan: {}, batal: {} };
try { db = JSON.parse(fs.readFileSync(DBF, 'utf8')); } catch {}
db.penjualan ||= {};
db.batal ||= {};

let saveTimer = null;
function snapshot() {
  try {
    const d = new Date();
    const tag = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const f = path.join(__dirname, 'backup-' + tag + '.json');
    if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(db));
    const olds = fs.readdirSync(__dirname).filter(x => /^backup-.*\.json$/.test(x)).sort();
    while (olds.length > 14) { try { fs.unlinkSync(path.join(__dirname, olds.shift())); } catch {} }
  } catch {}
}
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DBF + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DBF);
    snapshot();
  }, 120);
}

function json(res, code, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'content-length': Buffer.byteLength(b)
  });
  res.end(b);
}
function body(req) {
  return new Promise((ok, no) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 2e6) { no(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(e); } });
    req.on('error', no);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = decodeURIComponent(u.pathname);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type'
    });
    return res.end();
  }
  try {
    if (p === '/api/health') return json(res, 200, { ok: true, t: Date.now(), counts: { penjualan: Object.keys(db.penjualan).length, batal: Object.keys(db.batal).length } });

    // GET /api/coll/:coll?from=YYYY-MM-DD&to=YYYY-MM-DD  -> [{id, data}]
    let m = p.match(/^\/api\/coll\/([a-zA-Z0-9_]+)$/);
    if (m && req.method === 'GET') {
      const coll = m[1];
      const from = u.searchParams.get('from'), to = u.searchParams.get('to');
      const out = [];
      for (const id of Object.keys(db[coll] || {})) {
        const d = db[coll][id];
        if (!d || typeof d !== 'object') continue;
        if (from || to) {
          if (typeof d.tgl !== 'string') continue;
          if (from && d.tgl < from) continue;
          if (to && d.tgl > to) continue;
        }
        out.push({ id, data: d });
      }
      return json(res, 200, out);
    }

    // PUT/DELETE /api/doc/:coll/:id
    m = p.match(/^\/api\/doc\/([a-zA-Z0-9_]+)\/(.+)$/);
    if (m) {
      const [, coll, id] = m;
      db[coll] ||= {};
      if (req.method === 'GET') {
        const d = db[coll][id];
        return json(res, 200, d === undefined ? { exists: false } : { exists: true, data: d });
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const data = await body(req);
        db[coll][id] = data;
        persist();
        return json(res, 200, { ok: true });
      }
      if (req.method === 'DELETE') {
        delete db[coll][id];
        persist();
        return json(res, 200, { ok: true });
      }
    }

    if (p.startsWith('/api/')) return json(res, 404, { error: 'no route' });

    // static app files from repo dir
    const ROOT = path.join(__dirname, 'repo');
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT)) return json(res, 403, { error: 'no' });
    if (f.endsWith('/') || p === '/') f = path.join(ROOT, 'index.html');
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('404'); }
      const ext = path.extname(f).toLowerCase();
      res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': ext === '.html' || ext === '.js' || ext === '.json' ? 'no-cache' : 'public, max-age=600' });
      res.end(buf);
    });
  } catch (e) {
    json(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('kasir-cobek api on http://127.0.0.1:' + PORT);
});
