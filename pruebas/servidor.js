/* node pruebas/servidor.js: sirve la app y responde /exec con la planilla simulada. */
const http = require('http'), fs = require('fs'), path = require('path');
const s = require('./simulada')(), root = path.join(__dirname, '..');
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
http.createServer((q, r) => {
  if (q.url === '/clave') return r.end(s.store.clave);
  if (q.url === '/hoja') return r.end(JSON.stringify({ gastos: s.gastos.g.filter(f => f[2]).map(f => f.slice(0, 19)), liq: s.liq.g.filter(f => f[5]) }));
  if (q.method === 'POST') { let b = ''; q.on('data', c => b += c).on('end', () => { try { const t = s.crudo(b); r.setHeader('Content-Type', 'application/json'); r.end(t); } catch (e) { console.error(e); r.statusCode = 500; r.end(); } }); return; }
  const f = path.join(root, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', T[f.split('.').pop()] || 'text/plain'); r.setHeader('Cache-Control', 'no-store'); fs.createReadStream(f).pipe(r);
}).listen(8791, '127.0.0.1', () => console.log('http://127.0.0.1:8791'));
