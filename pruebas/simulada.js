/* Planilla simulada: mismas pestañas, columnas y cálculos que la real, con datos inventados. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const TZ = 'America/Cordoba';
const fmt = (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map(x => [x.type, x.value])); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day); };
const fecha = s => new Date(s + 'T00:00:00-03:00');
const signed = b => [...b].map(x => x > 127 ? x - 256 : x);

module.exports = () => {
  const metas = [], envios = [], store = {}, trabas = { n: 0 };
  const hoy = fmt(new Date(), TZ, 'yyyy-MM-dd'), mes = hoy.slice(0, 7);
  const mas = n => { const [a, m] = mes.split('-').map(Number), d = new Date(Date.UTC(a, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const col = l => [...l].reduce((t, c) => t * 26 + c.charCodeAt(0) - 64, 0);
  const hoja = (nombre, filas, max) => {
    const g = filas; while (g.length < max) g.push([]);
    const h = { getName: () => nombre, getMaxRows: () => max, g,
      getRange(a, c, nf = 1, nc = 1) {
        let r1, c1, r2, c2;
        if (typeof a === 'string') { const [x, y = x] = a.split(':'), p = s => s.match(/^([A-Z]*)(\d*)$/), m1 = p(x), m2 = p(y); r1 = +m1[2] || 1; c1 = m1[1] ? col(m1[1]) : 1; r2 = +m2[2] || max; c2 = m2[1] ? col(m2[1]) : 26; }
        else { r1 = a; c1 = c; r2 = a + nf - 1; c2 = c + nc - 1; }
        const each = f => { for (let r = r1; r <= r2; r++) for (let k = c1; k <= c2; k++) f(r, k); };
        const R = { getSheet: () => h, getRow: () => r1,
          getValues: () => { const v = h.calc ? h.calc() : g; return Array.from({ length: r2 - r1 + 1 }, (_, i) => Array.from({ length: c2 - c1 + 1 }, (_, j) => v[r1 - 1 + i]?.[c1 - 1 + j] ?? '')); },
          setValues(v) { if (v.length !== r2 - r1 + 1 || v[0].length !== c2 - c1 + 1) throw new Error('dimensiones'); each((r, k) => { if (h.formulas?.includes(k)) throw new Error(`Pisa fórmula en ${nombre} columna ${k}`); g[r - 1][k - 1] = v[r - r1][k - c1]; }); return R; },
          setValue: v => R.setValues([[v]]),
          clearContent() { each((r, k) => { if (h.formulas?.includes(k)) throw new Error(`Borra fórmula en ${nombre} columna ${k}`); g[r - 1][k - 1] = ''; }); },
          addDeveloperMetadata(k, v) { const m = { k, getValue: () => v, getLocation: () => ({ getRow: () => R }), remove: () => metas.splice(metas.indexOf(m), 1) }; metas.push(m); } };
        return R;
      } };
    return h;
  };
  const conf = hoja('Configuración', [], 40);
  const pon = (r, c, v) => { conf.g[r - 1][c - 1] = v; };
  ['Leo', 'Ana'].forEach((v, i) => pon(3 + i, 2, v));
  const M = ['Proporcional a ingresos', '50/50', 'Solo Leo', 'Solo Ana', 'Personalizado']; M.forEach((v, i) => pon(3 + i, 5, v));
  ['Efectivo', 'Débito', 'Transferencia', 'Mercado Pago'].forEach((v, i) => pon(3 + i, 9, v));
  ['Alquiler', 'Luz', 'Supermercado', 'Verdulería y carnicería', 'Delivery y salidas', 'Mascotas', 'Otros'].forEach((v, i) => pon(11 + i, 1, v));
  const fijos = hoja('Gastos fijos', [], 30); fijos.g[9][2] = 'Alquiler'; fijos.g[10][2] = 'Luz';
  const f = (d, desc, cat, m, cu, p, div) => [fecha(d), '', desc, cat, m, cu, p, div, '', '', '', '', '', '', '', 'Débito', '', '', fecha(d)];
  const gastos = hoja('Gastos', [[], f(mas(-1) + '-01', 'Alquiler', 'Alquiler', 100000, '', 'Leo', M[0]), f(mes + '-01', 'Alquiler', 'Alquiler', 100000, '', 'Leo', M[0]), f(mes + '-02', 'Verdulería', 'Verdulería y carnicería', 9000, '', 'Leo', M[1]), f(mas(1) + '-01', 'Campera', 'Otros', 40000, 2, 'Leo', M[3])], 60);
  gastos.formulas = [2, 10, 11, 12, 13, 14, 15];
  const liq = hoja('Liquidaciones', [[], [fecha(mas(-1) + '-06'), fecha(mas(-1) + '-06'), '', 'Ana', 'Leo', 30000]], 40); liq.formulas = [3];
  const bal = hoja('Balance mensual', [], 40), PCT = 0.6; bal.formulas = Array.from({ length: 17 }, (_, i) => i + 1);
  bal.calc = () => {
    let ac = 0; const out = [['Mes']], ym = d => fmt(d, TZ, 'yyyy-MM'), num = s => { const [a, m] = s.split('-').map(Number); return a * 12 + m; };
    for (let i = -1; i < 23; i++) { const k = mas(i); let saldo = 0;
      gastos.g.slice(1).forEach(r => { if (!r[4] || !r[0]) return; const n = r[5] || 1, de = num(ym(r[0])); if (num(k) < de || num(k) >= de + n) return;
        const v = r[4] / n, a = { [M[0]]: PCT, [M[1]]: .5, [M[2]]: 1, [M[3]]: 0 }[r[7]]; saldo += (r[6] === 'Leo' ? v : 0) - v * a; });
      liq.g.slice(1).forEach(r => { if (r[5] && ym(r[1]) === k) saldo += r[3] === 'Leo' ? r[5] : -r[5]; });
      ac += saldo; out.push([fecha(k + '-01'), '', '', PCT, '', '', '', '', '', '', '', saldo, '', '', ac]); }
    return out; };
  const hojas = { 'Configuración': conf, 'Gastos fijos': fijos, Gastos: gastos, Liquidaciones: liq, 'Balance mensual': bal };
  const ss = { getSheetByName: n => hojas[n], getSpreadsheetTimeZone: () => TZ, getName: () => 'Simulada',
    createDeveloperMetadataFinder: () => ({ withKey: k => ({ find: () => metas.filter(m => m.k === k) }) }) };
  const P = { getProperty: k => store[k] ?? null, setProperty: (k, v) => { store[k] = String(v); }, deleteProperty: k => { delete store[k]; } };
  const ctx = vm.createContext({ console, BigInt, Date, Math, JSON,
    SpreadsheetApp: { openById: () => ss, flush() {} }, PropertiesService: { getScriptProperties: () => P },
    LockService: { getScriptLock: () => ({ waitLock() { trabas.n++; }, releaseLock() { trabas.n--; } }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }), getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/PRUEBA/exec' }) },
    Logger: { log() {} }, UrlFetchApp: { getRequest() {}, fetch: (u, o) => { envios.push({ u, o }); return { getResponseCode: () => ctx.codigo || 201, getContentText: () => '' }; } },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => ({ texto: t }) }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: fmt, parseDate: s => fecha(s), DigestAlgorithm: { SHA_256: 1 },
      computeDigest: (_, t) => signed(crypto.createHash('sha256').update(t).digest()),
      base64EncodeWebSafe: v => Buffer.from(typeof v === 'string' ? v : v.map(x => (x + 256) % 256)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_') } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../planilla/Codigo.gs'), 'utf8'), ctx);
  ctx.configurar();
  const crudo = b => ctx.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } }).texto;
  return { ctx, gastos, liq, metas, envios, store, trabas, hoy, mes, mas, crudo, pedir: (b, yo = 1) => JSON.parse(crudo({ k: store.clave, yo, ...b })) };
};
