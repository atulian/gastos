/* Datos de ejemplo: imita al script de la planilla sin conectarse a nada. */
window.demoServer = (() => {
  const KEY = 'gastos-demo';
  const base = { d: 50000, rows: [
    { id: 'e1', desc: 'Supermercado', monto: 32000, pago: 1, div: 'H', dias: 1 },
    { id: 'e2', desc: 'Delivery', monto: 18500, pago: 2, div: 'H', dias: 2 },
    { id: 'e3', desc: 'Verdulería', monto: 9400, pago: 1, div: 'H', dias: 3 }] };
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  s = s || base;
  const PCT = 0.6, part = { P: PCT, H: 0.5, S1: 1, S2: 0 };
  const eff = r => r.pay ? r.pay : r.pago === 1 ? r.monto * (1 - part[r.div]) : -r.monto * part[r.div];
  const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  return async b => {
    if (b.op === 'gasto' && !s.rows.some(r => r.id === b.id)) { s.rows.unshift({ ...b }); s.d += eff(b); }
    if (b.op === 'saldar' && !s.rows.some(r => r.id === b.id)) { const pay = s.d > 0 ? -b.monto : b.monto; s.rows.unshift({ id: b.id, desc: 'Transferencia', monto: b.monto, pago: s.d > 0 ? 2 : 1, pay, dias: 0 }); s.d += pay; }
    if (b.op === 'borrar') { const r = s.rows.find(r => r.id === b.id); if (r) { s.rows = s.rows.filter(x => x !== r); s.d -= eff(r); } }
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    return { ok: true, personas: ['Leo', 'Ana'], pct: PCT, deuda: s.d, proximos: 0, medios: ['Efectivo', 'Débito', 'Transferencia', 'Mercado Pago'],
      top: ['Supermercado', 'Verdulería y carnicería', 'Delivery y salidas', 'Mascotas', 'Salud y farmacia'],
      cats: ['Supermercado', 'Verdulería y carnicería', 'Delivery y salidas', 'Mascotas', 'Salud y farmacia', 'Transporte y combustible', 'Limpieza y hogar', 'Suscripciones', 'Regalos', 'Viajes', 'Otros'],
      ultimos: s.rows.slice(0, 8).map(r => ({ desc: r.desc, monto: r.monto, pago: r.pago, fecha: r.fecha || iso(r.dias || 0) })) };
  };
})();
