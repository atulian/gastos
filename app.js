{
const $ = i => document.getElementById(i);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem('gastos-' + k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { v == null ? localStorage.removeItem('gastos-' + k) : localStorage.setItem('gastos-' + k, JSON.stringify(v)); } catch (e) {} };
const cents = n => Math.round(n * 100) / 100;
const money = n => { const v = cents(Math.abs(n)), f = Number.isInteger(v) ? 0 : 2; return '$' + v.toLocaleString('es-AR', { minimumFractionDigits: f, maximumFractionDigits: f }); };
const pesos = n => money(Math.round(n));   // la deuda se muestra sin centavos
// "1.234,5", "1234.50" y "1.234" son 1234,5, 1234,5 y 1234
const parse = t => { const m = t.replace(/[^\d.,]/g, '').match(/^(.*?)(?:[.,](\d{1,2}))?$/); return +(m[1].replace(/\D/g, '') + '.' + (m[2] || 0)); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const back = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const day = s => s === back(0) ? 'hoy' : s === back(1) ? 'ayer' : 'el ' + s.split('-').reverse().slice(0, 2).map(Number).join('/');
const short = c => c.split(' y ')[0];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const make = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);

let cfg = load('cfg', null);      // { u: dirección, k: clave, yo: 1 | 2 } o { demo: true, yo: 1 }
let st = load('st', null);        // último estado que mandó la planilla
let q = load('q', []);            // operaciones sin enviar
let amt = '', by = 0, div = 'H', date = null, cat = null, note = '', seen = Date.now(), busy = false, lastId = null, timer;

const post = async body => {
  if (cfg.demo) return demoServer(body);
  // text/plain evita el pedido previo de CORS, que Apps Script no responde
  const r = await fetch(cfg.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: cfg.k, yo: cfg.yo, ...body }) });
  if (!r.ok) throw new Error('red');
  return r.json();
};

/* Deuda: positiva si la persona 2 le debe a la persona 1 */
const part = d => ({ P: st.pct, H: 0.5, S1: 1, S2: 0 })[d];
const eff = o => o.op === 'gasto' ? (o.fecha.slice(0, 7) > back(0).slice(0, 7) ? 0 : o.pago === 1 ? o.monto * (1 - part(o.div)) : -o.monto * part(o.div)) : o.op === 'saldar' ? o.signo * o.monto : 0;
const debt = () => st.deuda + q.reduce((t, o) => t + eff(o), 0);
const other = () => 3 - cfg.yo;
const name = n => st.personas[n - 1];
const mine = () => cfg.yo === 1 ? debt() : -debt();
const phrase = d => Math.round(d) === 0 ? 'Están al día' : d > 0 ? `${name(other())} te debe` : `Le debés a ${name(other())}`;

const DIVS = () => ['H', 'P', 'S' + cfg.yo, 'S' + other()];
const divText = d => d === 'H' ? '50/50' : d === 'P' ? 'Proporcional' : d === 'S' + cfg.yo ? 'Solo mío' : `Solo ${name(other())}`;
const cap = s => s[0].toUpperCase() + s.slice(1);

const typed = () => +amt.replace(',', '.') || 0;
const shown = () => { const [e, d] = amt.split(','); return money(+e || 0) + (d === undefined ? '' : ',' + d); };
const draw = () => {
  const d = mine(), n = typed();
  $('debtText').textContent = phrase(d) + (Math.round(d) ? ' ' + pesos(d) : '');
  const wait = cfg.demo ? 0 : q.length;
  $('queue').textContent = cfg.demo ? 'Datos de ejemplo' : wait ? `${wait} sin enviar` : 'Ver detalle';
  $('settleTop').hidden = !Math.round(d);
  $('num').textContent = shown();
  $('amount').classList.toggle('zero', !amt);
  $('amount').style.fontSize = Math.min(76, 520 / shown().length) + 'px';
  $('byT').textContent = by === cfg.yo ? 'Yo' : name(other());
  $('divT').textContent = divText(div);
  $('dateT').textContent = cap(day(date || back(0)));
  $('date').value = date || back(0);
  const top = st.top.slice(0, 5);
  document.querySelectorAll('#cats button, #all button').forEach(b => b.setAttribute('aria-pressed', b.id === 'moreB' ? !!cat && !top.includes(cat) : b.dataset.cat === cat));
  $('moreB').textContent = cat && !top.includes(cat) ? short(cat) : 'Más';
  $('save').textContent = note ? `Guardar “${note}”` : 'Guardar gasto';
};
const reset = () => { amt = note = ''; cat = null; by = cfg.yo; div = 'H'; };

const tell = (text, id) => {
  lastId = id || null; $('msg').textContent = text; $('undo').hidden = !id; $('toast').hidden = false; $('say').hidden = true;
  clearTimeout(timer); timer = setTimeout(quiet, 7000);
};
const quiet = () => { clearTimeout(timer); $('toast').hidden = true; $('say').hidden = false; };
const nudge = (id, text) => { const e = $(id); tell(text); e.classList.remove('nudge'); void e.offsetWidth; e.classList.add('nudge'); };

/* Cola: guarda primero en el teléfono y después envía, en orden */
const push = o => { q.push(o); save('q', q); draw(); send(); };
const send = async () => {
  if (busy || !cfg) return;
  busy = true;
  try {
    while (q.length) {
      const o = q[0]; o.going = true;
      const r = await post(o);
      q = q.filter(x => x !== o); save('q', q);
      if (r.error) { if (r.clave) return lost(); tell(r.error); }
      else { st = r; save('st', st); }
      draw();
    }
  } catch (e) { q.forEach(o => delete o.going); draw(); }
  finally { busy = false; }
};
const refresh = async () => {
  if (q.length) return send();
  try { const r = await post({ op: 'estado' }); if (r.error) { if (r.clave) lost(); return; } if (!q.length) { st = r; save('st', st); paint(); } } catch (e) {}
};
const lost = () => { cfg = null; save('cfg', null); boot(); $('linkErr').textContent = 'La clave cambió. Pegá el enlace y la clave nueva.'; };

const pick = c => { quiet(); cat = c; draw(); };
const add = () => {
  const monto = typed();
  if (!monto) return nudge('amount', 'Primero escribí el monto');
  if (!cat) return nudge('cats', 'Elegí qué fue');
  const o = { op: 'gasto', id: uid(), fecha: date || back(0), desc: note || short(cat), cat, monto, pago: by, div, medio: by === cfg.yo ? load('medio', '') : '' };
  reset(); push(o);
  if (navigator.vibrate) navigator.vibrate(12);
  tell(`Guardado: ${o.desc} ${money(monto)}`, o.id);
};
const undo = () => {
  if (!lastId) return;
  const o = q.find(x => x.id === lastId);
  if (o && !o.going) { q = q.filter(x => x !== o); save('q', q); draw(); }
  else push({ op: 'borrar', id: lastId });
  quiet();
};

const catBtn = (c, onclick) => { const b = make('button', short(c), { title: c, onclick }); b.dataset.cat = c; return b; };
const paint = () => {
  $('cats').replaceChildren(...st.top.slice(0, 5).map(c => catBtn(c, () => pick(c))),
    make('button', 'Más', { id: 'moreB', onclick: () => { $('note').value = note; $('more').showModal(); } }));
  $('all').replaceChildren(...st.cats.map(c => catBtn(c, () => { $('more').close(); pick(c); })));
  const m = load('medio', '');
  $('medio').replaceChildren(...['', ...st.medios].map(x => make('option', x || 'Sin elegir', { value: x, selected: x === m })));
  draw();
};
const info = () => {
  const d = mine(), soon = cfg.yo === 1 ? st.proximos : -st.proximos;
  $('infoT').textContent = phrase(d); $('big').textContent = pesos(d);
  $('soon').textContent = Math.round(soon) ? `En los próximos meses: ${phrase(soon).toLowerCase().replace(name(other()).toLowerCase(), name(other()))} ${pesos(soon)} más` : '';
  $('settle').hidden = !Math.round(d); $('pay').hidden = true;
  $('last').replaceChildren(...st.ultimos.map(u => { const li = document.createElement('li'), l = make('span', u.desc); l.append(make('small', `${u.pago === cfg.yo ? 'Pagaste vos' : 'Pagó ' + name(u.pago)}, ${day(u.fecha)}`)); li.append(l, make('b', money(u.monto))); return li; }));
  pushState(); $('info').showModal();
};

/* Avisos */
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const sub = async () => { const r = await navigator.serviceWorker?.getRegistration(); return r?.pushManager ? r.pushManager.getSubscription() : null; };
const pushState = async () => { let on = false; try { on = !!await sub(); } catch (e) {} $('push').textContent = on ? 'Desactivar' : 'Activar'; $('pushErr').textContent = ''; };
const togglePush = async () => {
  const fail = t => { $('pushErr').textContent = t; };
  try {
    if (cfg.demo) return fail('En la prueba no hay avisos. Funcionan al conectar la planilla.');
    const now = await sub();
    if (now) { await post({ op: 'desuscribir', endpoint: now.endpoint }); await now.unsubscribe(); return pushState(); }
    if (!('PushManager' in window)) return fail('Primero agregá la app a la pantalla de inicio y abrila desde ahí.');
    if (await Notification.requestPermission() !== 'granted') return fail('El teléfono tiene los avisos bloqueados para esta app.');
    const reg = await navigator.serviceWorker.ready;
    const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(st.vapid) });
    const c = await caches.open('conexion-gastos'); await c.put('cfg', new Response(JSON.stringify(cfg)));
    const r = await post({ op: 'suscribir', endpoint: s.endpoint });
    if (r.error) { await s.unsubscribe(); return fail(r.error); }
    pushState();
  } catch (e) { fail('No se pudieron cambiar los avisos. Probá de nuevo.'); }
};

/* Conexión */
const connect = async e => {
  e.preventDefault();
  const t = $('code').value, u = t.match(/https:\/\/script\.google\.com\/[^\s"]+\/exec/), k = t.match(/clave-[a-f0-9]{32,}/);
  if (!u || !k) { $('linkErr').textContent = u ? 'Falta la clave. Empieza con "clave-".' : k ? 'Falta el enlace. Termina en "/exec".' : 'Pegá el enlace del script y la clave.'; return; }
  $('linkErr').textContent = ''; $('linkGo').disabled = true;
  cfg = { u: u[0], k: k[0], yo: 1 };
  try {
    const r = await post({ op: 'estado' });
    if (r.error) throw new Error(r.error);
    st = r; $('link').hidden = $('demo').hidden = true; $('whoami').hidden = false;
    $('names').replaceChildren(...st.personas.map((p, i) => make('button', p, { className: 'main', onclick: () => { cfg.yo = i + 1; save('cfg', cfg); save('st', st); save('q', q = []); boot(); } })));
  } catch (err) { cfg = null; $('linkErr').textContent = err.message && err.message !== 'red' && !(err instanceof TypeError) && !(err instanceof SyntaxError) ? err.message : 'No responde. Revisá que el script esté implementado con acceso para "Cualquier persona".'; }
  $('linkGo').disabled = false;
};
const boot = async () => {
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const on = !!(cfg && (st || cfg.demo));
  $('app').hidden = !on; $('start').hidden = on;
  if (!on) { $('link').hidden = $('demo').hidden = false; $('whoami').hidden = true; $('code').value = ''; return; }
  if (cfg.demo) st = await demoServer({ op: 'estado' });
  reset(); paint(); refresh();
};

$('pad').append(...['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map(k => make('button', k, { ariaLabel: { '⌫': 'Borrar', ',': 'Coma' }[k] || k, onclick: () => key(k) })));
const key = k => {
  const [e, d] = amt.split(',');
  quiet();
  if (k === '⌫') amt = amt.slice(0, -1);
  else if (k === ',') amt = d === undefined ? (e || '0') + ',' : amt;
  else if (d === undefined ? e.length < 9 : d.length < 2) amt += k;
  if (amt === '0') amt = '';
  draw();
};
addEventListener('keydown', e => { if ($('app').hidden || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey) return; if (/^\d$/.test(e.key)) key(e.key); else if (e.key === ',' || e.key === '.') key(','); else if (e.key === 'Backspace') key('⌫'); else if (e.key === 'Enter' && !e.repeat && (!e.target.closest('button, input') || e.target.closest('#cats [aria-pressed=true]:not(#moreB)'))) { e.preventDefault(); add(); } });
$('by').onclick = () => { by = 3 - by; draw(); };
$('div').onclick = () => { const l = DIVS(); div = l[(l.indexOf(div) + 1) % 4]; draw(); };
$('date').onchange = e => { date = e.target.value && e.target.value !== back(0) ? e.target.value : null; draw(); };
$('date').onclick = e => { try { e.target.showPicker(); } catch (x) {} };
$('undo').onclick = undo;
$('save').onclick = add;
$('more').addEventListener('close', () => { note = $('note').value.trim(); if (cfg && st) draw(); });
$('debt').onclick = info;
$('settleTop').onclick = () => { info(); $('settle').click(); };
$('settle').onclick = () => { $('settle').hidden = true; $('pay').hidden = false; $('payL').textContent = mine() > 0 ? `${name(other())} te transfirió` : `Le transferiste a ${name(other())}`; $('payN').value = Math.round(Math.abs(debt())).toLocaleString('es-AR'); };
$('pay').onsubmit = e => { e.preventDefault(); const monto = parse($('payN').value); if (!monto) return; const o = { op: 'saldar', id: uid(), monto, signo: debt() > 0 ? -1 : 1 }; $('info').close(); push(o); tell(`Anotada: transferencia ${money(monto)}`, o.id); };
$('medio').onchange = e => save('medio', e.target.value);
$('push').onclick = togglePush;
$('out').onclick = async () => { try { const s = await sub(); if (s) { await post({ op: 'desuscribir', endpoint: s.endpoint }); await s.unsubscribe(); } await caches.delete('conexion-gastos'); } catch (e) {} cfg = st = null; q = []; ['cfg', 'st', 'q', 'medio'].forEach(k => save(k, null)); boot(); };
$('link').onsubmit = connect;
$('demo').onclick = () => { cfg = { demo: true, yo: 1 }; save('cfg', cfg); boot(); };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.onclick = e => { if (e.target === d) d.close(); });
addEventListener('online', send);
document.addEventListener('visibilitychange', () => { if (document.hidden) { seen = Date.now(); return; } if (!cfg || !st) return; if (Date.now() - seen > 6e5) date = null; draw(); refresh(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
}
