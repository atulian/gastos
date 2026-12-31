/**
 * Recibe los gastos de la app y los anota en la planilla.
 * Va en un proyecto de Apps Script propio: no toca el script que ya tiene la planilla.
 *
 * 1. Ejecutar "configurar" una vez y autorizar. La clave aparece en el registro.
 * 2. Implementar > Nueva implementación > Aplicación web.
 *    Ejecutar como: Yo. Acceso: Cualquier persona.
 * 3. En la app, pegar el enlace que da Google y la clave.
 */
const PLANILLA = 'PEGAR_ID_DE_LA_PLANILLA';
const APP = 'https://atulian.github.io/gastos/';
const HORA_RECORDATORIO = 21;

const props_ = () => PropertiesService.getScriptProperties();
const abrir_ = () => SpreadsheetApp.openById(PLANILLA);

function configurar() {
  const p = props_();
  if (!p.getProperty('clave')) p.setProperty('clave', nuevaClave_());
  if (!p.getProperty('vapid')) p.setProperty('vapid', azar_().toString(16).padStart(64, '0'));
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'recordatorio').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('recordatorio').timeBased().everyDays(1).atHour(HORA_RECORDATORIO).create();
  UrlFetchApp.getRequest(APP); // pide el permiso que usan los avisos
  Logger.log('Conectado a: ' + abrir_().getName());
  verClave();
}

/** Muestra la clave en el registro de ejecución. Va en la app junto con el enlace. */
function verClave() { Logger.log(props_().getProperty('clave')); }

/** Si se filtra la clave: ejecutar esto y volver a conectar los teléfonos. */
function cambiarClave() {
  props_().setProperty('clave', nuevaClave_());
  props_().deleteProperty('subs');
  verClave();
}

const nuevaClave_ = () => 'clave-' + (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');

function doGet() { return ContentService.createTextOutput('Este enlace solo lo usa la app.'); }

function doPost(e) {
  let r;
  try {
    const d = JSON.parse(e.postData.contents);
    const clave = props_().getProperty('clave');
    r = !clave || d.k !== clave ? { error: 'La clave no es correcta.', clave: true } : atender_(d);
  } catch (err) {
    // Los errores con "aviso" son para la persona; el resto se reintenta
    if (!err.aviso) throw err;
    r = { error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

const falla_ = texto => Object.assign(new Error(texto), { aviso: true });

function atender_(d) {
  const yo = Number(d.yo) === 2 ? 2 : 1;
  if (d.op === 'aviso') return JSON.parse(props_().getProperty('aviso' + yo) || '{}');
  if (d.op === 'suscribir') return suscribir_(yo, d.endpoint);
  if (d.op === 'desuscribir') return desuscribir_(d.endpoint);
  const ss = abrir_();
  if (d.op === 'estado') return estado_(ss);

  const cambios = { gasto: gasto_, saldar: saldar_, borrar: borrar_ };
  if (!cambios[d.op]) throw falla_('Operación desconocida.');
  if (!/^[a-z0-9]{8,40}$/.test(String(d.id))) throw falla_('Falta el identificador.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let nuevo, est;
  try {
    // Un reintento con el mismo identificador no se anota dos veces
    nuevo = d.op === 'borrar' || !marcas_(ss, d.id).length ? cambios[d.op](ss, d) : null;
    SpreadsheetApp.flush();
    est = estado_(ss);
  } finally { lock.releaseLock(); }
  if (nuevo) avisar_(3 - yo, nuevo, est);
  return est;
}

/* ---------- Lectura ---------- */

const mes_ = (ss, f) => Utilities.formatDate(f, ss.getSpreadsheetTimeZone(), 'yyyy-MM');
const lista_ = (h, rango) => h.getRange(rango).getValues().map(f => String(f[0]).trim()).filter(String);

function balance_(ss) {
  const hoy = mes_(ss, new Date());
  const filas = ss.getSheetByName('Balance mensual').getRange('A2:O25').getValues()
    .filter(f => f[0] instanceof Date).map(f => ({ fecha: f[0], mes: mes_(ss, f[0]), pct: Number(f[3]), saldo: Number(f[11]), acumulado: Number(f[14]) }));
  const actual = filas.find(f => f.mes === hoy);
  if (!actual) throw falla_('El mes actual no está en Balance mensual.');
  return { actual, hasta: filas.filter(f => f.mes <= hoy), proximos: filas.filter(f => f.mes > hoy).reduce((t, f) => t + f.saldo, 0) };
}

function estado_(ss) {
  const conf = ss.getSheetByName('Configuración'), b = balance_(ss);
  const personas = lista_(conf, 'B3:B4'), cats = lista_(conf, 'A11:A31');
  const fijas = lista_(ss.getSheetByName('Gastos fijos'), 'C10:C24');
  const filas = ss.getSheetByName('Gastos').getRange('A2:S').getValues().filter(f => f[2] !== '' && f[4] !== '');
  const usos = {};
  filas.forEach(f => { usos[f[3]] = (usos[f[3]] || 0) + 1; });
  // Primero lo que más se carga a mano; los fijos del mes quedan al final
  const peso = c => (fijas.includes(c) ? -1000 : 0) - (c === 'Otros' ? 500 : 0) + (usos[c] || 0);
  const orden = cats.slice().sort((x, y) => peso(y) - peso(x));
  const cuando = f => f[18] instanceof Date ? f[18].getTime() : f[0] instanceof Date ? f[0].getTime() : 0;
  const ultimos = filas.sort((x, y) => cuando(y) - cuando(x)).slice(0, 8).map(f => ({
    desc: String(f[2]).trim(), monto: Number(f[4]), pago: f[6] === personas[1] ? 2 : 1,
    fecha: Utilities.formatDate(f[0] instanceof Date ? f[0] : new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd') }));
  return { ok: true, personas, pct: b.actual.pct, deuda: b.actual.acumulado, proximos: b.proximos, medios: lista_(conf, 'I3:I8'),
    top: orden.slice(0, 5), cats: orden, ultimos, vapid: publica_() };
}

/* ---------- Escritura: solo celdas de carga, nunca las de fórmulas ---------- */

const marcas_ = (ss, id) => ss.createDeveloperMetadataFinder().withKey('app-' + id).find();
const centavos_ = n => Math.round(n * 100) / 100;
const monto_ = v => { const n = centavos_(Number(v)); if (!(n > 0 && n < 1e9)) throw falla_('El monto no es válido.'); return n; };

function filaLibre_(hoja, columnas) {
  const v = hoja.getRange(2, 1, hoja.getMaxRows() - 1, Math.max(...columnas)).getValues();
  const i = v.findIndex(f => columnas.every(c => f[c - 1] === ''));
  if (i < 0) throw falla_('No quedan filas libres en ' + hoja.getName() + '.');
  return i + 2;
}

function gasto_(ss, d) {
  const conf = ss.getSheetByName('Configuración'), hoja = ss.getSheetByName('Gastos');
  const personas = lista_(conf, 'B3:B4'), metodos = lista_(conf, 'E3:E7'), monto = monto_(d.monto);
  const division = { P: metodos[0], H: metodos[1], S1: metodos[2], S2: metodos[3] }[d.div];
  if (!division) throw falla_('La división no es válida.');
  if (!lista_(conf, 'A11:A31').includes(d.cat)) throw falla_('La categoría no existe en la planilla.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha)) throw falla_('La fecha no es válida.');
  const persona = personas[Number(d.pago) === 2 ? 1 : 0];
  const desc = String(d.desc || d.cat).replace(/^[\s=+@'-]+/, '').slice(0, 80) || d.cat;
  const medio = lista_(conf, 'I3:I8').includes(d.medio) ? d.medio : '';
  const fecha = Utilities.parseDate(d.fecha, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');

  const fila = filaLibre_(hoja, [1, 3, 5]);
  hoja.getRange(fila, 1).setValue(fecha);
  hoja.getRange(fila, 3, 1, 6).setValues([[desc, d.cat, monto, '', persona, division]]);
  hoja.getRange(fila, 16).setValue(medio);
  hoja.getRange(fila, 19).setValue(new Date());
  hoja.getRange(fila + ':' + fila).addDeveloperMetadata('app-' + d.id, JSON.stringify([desc, monto]));
  return persona + ' pagó ' + desc + ' ' + plata_(monto);
}

/** Reparte la transferencia entre los meses con deuda, del más viejo al actual. */
function saldar_(ss, d) {
  const b = balance_(ss), deuda = b.actual.acumulado, signo = deuda > 0 ? 1 : -1;
  if (Math.round(deuda) === 0) throw falla_('No hay deuda para saldar.');
  const personas = lista_(ss.getSheetByName('Configuración'), 'B3:B4'), hoja = ss.getSheetByName('Liquidaciones');
  const de = personas[signo > 0 ? 1 : 0], para = personas[signo > 0 ? 0 : 1], total = monto_(d.monto);
  let resta = total;
  const partes = [];
  b.hasta.forEach(m => {
    const va = m === b.actual ? resta : Math.min(resta, Math.max(0, Math.round(m.saldo * signo)));
    if (va > 0) partes.push([m.fecha, va]);
    resta = centavos_(resta - va);
  });
  const hoy = Utilities.parseDate(Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd'), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  partes.forEach(([mes, va]) => {
    const fila = filaLibre_(hoja, [1, 2, 6]);
    hoja.getRange(fila, 1, 1, 2).setValues([[hoy, mes]]);
    hoja.getRange(fila, 4, 1, 3).setValues([[de, para, va]]);
    hoja.getRange(fila + ':' + fila).addDeveloperMetadata('app-' + d.id, JSON.stringify([de, va]));
  });
  return de + ' transfirió ' + plata_(total);
}

/** Deshace algo cargado desde la app. Si la fila ya cambió, no la toca. */
function borrar_(ss, d) {
  const filas = marcas_(ss, d.id).map(m => { const r = m.getLocation().getRow(); return { m, hoja: r.getSheet(), fila: r.getRow() }; });
  filas.forEach(x => {
    x.gasto = x.hoja.getName() === 'Gastos';
    const v = x.hoja.getRange(x.fila, 1, 1, 8).getValues()[0];
    if (JSON.stringify(x.gasto ? [v[2], v[4]] : [v[3], v[5]]) !== x.m.getValue()) throw falla_('Esa fila cambió en la planilla. Corregila ahí.');
  });
  filas.forEach(x => {
    (x.gasto ? ['A#', 'C#:H#', 'P#', 'S#'] : ['A#:B#', 'D#:F#']).forEach(r => x.hoja.getRange(r.replace(/#/g, x.fila)).clearContent());
    x.m.remove();
  });
  return null;
}

/* ---------- Avisos ---------- */

const plata_ = n => { const [e, d] = centavos_(Math.abs(n)).toFixed(2).split('.'); return '$' + e.replace(/\B(?=(\d{3})+$)/g, '.') + (d === '00' ? '' : ',' + d); };
const subs_ = () => JSON.parse(props_().getProperty('subs') || '[]');
const SERVICIOS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

function suscribir_(yo, endpoint) {
  if (!SERVICIOS.test(endpoint)) throw falla_('Este navegador no permite avisos.');
  props_().setProperty('subs', JSON.stringify(subs_().filter(s => s.e !== endpoint).concat({ q: yo, e: endpoint }).slice(-8)));
  return { ok: true };
}
function desuscribir_(endpoint) {
  props_().setProperty('subs', JSON.stringify(subs_().filter(s => s.e !== endpoint)));
  return { ok: true };
}

function avisar_(quien, titulo, est) {
  const d = quien === 1 ? est.deuda : -est.deuda, otra = est.personas[2 - quien];
  enviar_(quien, titulo, Math.round(d) === 0 ? 'Están al día.' : (d > 0 ? otra + ' te debe ' : 'Le debés a ' + otra + ' ') + plata_(Math.round(d)) + '.');
}

/** Corre una vez por día. Solo avisa si ese día no se cargó nada. */
function recordatorio() {
  const ss = abrir_(), dia = f => Utilities.formatDate(f, ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd'), hoy = dia(new Date());
  if (ss.getSheetByName('Gastos').getRange('S2:S').getValues().some(f => f[0] instanceof Date && dia(f[0]) === hoy)) return;
  [1, 2].forEach(q => enviar_(q, '¿Hubo gastos hoy?', 'Tocá para cargarlos.'));
}

function enviar_(quien, titulo, texto) {
  const para = subs_().filter(s => s.q === quien);
  if (!para.length) return;
  try {
    props_().setProperty('aviso' + quien, JSON.stringify({ titulo, texto }));
    para.forEach(s => {
      const r = UrlFetchApp.fetch(s.e, { method: 'post', muteHttpExceptions: true, headers: { TTL: '43200', Urgency: 'normal', Authorization: 'vapid t=' + permiso_(s.e.match(/^https:\/\/[^/]+/)[0]) + ', k=' + publica_() } });
      if ([404, 410].includes(r.getResponseCode())) desuscribir_(s.e);
      else if (r.getResponseCode() >= 400) console.warn('Aviso rechazado: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
    });
  } catch (err) { console.warn('No se pudo avisar: ' + err.message); } // un aviso fallido no frena la carga
}

/* Firma ES256 (curva P-256) para identificar los avisos. Apps Script no la trae. */
// Se usa BigInt(1) y no "1n": el editor de Apps Script puede marcarlo como error de sintaxis
const B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3);
const P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
const G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
const mod_ = (a, m) => ((a % m) + m) % m;
function inv_(a, m) { let [x, y, u, v] = [mod_(a, m), m, B1, B0]; while (x > B1) { const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u]; } return mod_(u, m); }
function sumar_(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (a[0] === b[0] && mod_(a[1] + b[1], P) === B0) return null;
  const l = a[0] === b[0] ? mod_((B3 * a[0] * a[0] - B3) * inv_(B2 * a[1], P), P) : mod_((b[1] - a[1]) * inv_(b[0] - a[0], P), P);
  const x = mod_(l * l - a[0] - b[0], P);
  return [x, mod_(l * (a[0] - x) - a[1], P)];
}
function por_(k, p) { let r = null; for (; k > B0; k = k / B2) { if (k % B2 === B1) r = sumar_(r, p); p = sumar_(p, p); } return r; }

const hex_ = bytes => bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
const bytes_ = h => h.match(/../g).map(x => { const n = parseInt(x, 16); return n > 127 ? n - 256 : n; });
const h64_ = n => n.toString(16).padStart(64, '0');
const web64_ = v => Utilities.base64EncodeWebSafe(v).replace(/=+$/, '');
const sha_ = t => BigInt('0x' + hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t)));
const azar_ = () => sha_(Array.from({ length: 4 }, () => Utilities.getUuid()).join('')) % (N - B1) + B1;

function publica_() {
  const p = props_(), lista = p.getProperty('vapidPub');
  if (lista) return lista;
  const q = por_(BigInt('0x' + p.getProperty('vapid')), G), t = web64_(bytes_('04' + h64_(q[0]) + h64_(q[1])));
  p.setProperty('vapidPub', t);
  return t;
}
function permiso_(aud) {
  const t = web64_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + web64_(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 43200, sub: APP }));
  const k = azar_(), r = por_(k, G)[0] % N, s = mod_(inv_(k, N) * (sha_(t) + r * BigInt('0x' + props_().getProperty('vapid'))), N);
  return t + '.' + web64_(bytes_(h64_(r) + h64_(s)));
}
