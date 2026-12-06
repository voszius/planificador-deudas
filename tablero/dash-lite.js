/*
 * dash-lite.js — motor mínimo del tablero.
 * Carga los CSV de la carpeta data/, calcula los datos derivados (dash.calc)
 * y dibuja cada bloque (dash.draw) en los elementos con data-draw="nombre".
 */
(() => {
  // Archivos CSV que lee el tablero (data/<nombre>.csv)
  const RAW = ['deudas', 'saldos', 'tarjetas', 'cuentas', 'cupos', 'facturas', 'deuda_mes', 'presupuesto_mes', 'presupuesto_excluir'];
  const raw = {}, calcs = {}, cache = {}, draws = {};
  let status = 'loading';

  const data = (id) => {
    if (status !== 'ok') return {status, data: []};
    if (id in raw) return {status: 'ok', data: raw[id]};
    if (id in cache) return cache[id];
    const c = calcs[id];
    if (!c) return {status: 'error', data: []};
    try {
      const ins = (c.inputs || []).map((i) => data(i));
      if (ins.some((x) => x.status !== 'ok')) return (cache[id] = {status: 'error', data: []});
      return (cache[id] = {status: 'ok', data: c.fn(...ins.map((x) => x.data))});
    } catch (e) {
      console.error('Error calculando', id, e);
      return (cache[id] = {status: 'error', data: []});
    }
  };

  const run = (name) => {
    const d = draws[name];
    if (!d) return;
    for (const el of document.querySelectorAll(`[data-draw="${name}"]`)) {
      try {
        if (typeof d === 'function') d(el);
        else {
          if (!el._st) el._st = d.mount ? d.mount(el) : {};
          if (d.update) d.update(el, el._st);
        }
      } catch (e) { console.error('Error dibujando', name, e); }
    }
  };

  window.dash = {
    calc: (name, def) => { calcs[name] = def; },
    draw: (name, fn) => { if (fn) { draws[name] = fn; if (status === 'ok') run(name); } else run(name); },
    data,
  };

  const load = (n) => fetch(`data/${n}.csv`, {cache: 'no-store'})
    .then((r) => (r.ok ? r.text() : ''))
    .then((t) => { raw[n] = t.trim() ? d3.csvParse(t) : []; })
    .catch(() => { raw[n] = []; });

  Promise.all(RAW.map(load)).then(() => {
    status = 'ok';
    for (const n in draws) run(n);
  });

  let rt;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { for (const n in draws) run(n); }, 250);
  });
})();
