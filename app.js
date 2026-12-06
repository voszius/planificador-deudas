/* app.js — Interfaz del planificador. La lógica de cálculo está en calc.js (window.Calc). */
(function () {
  'use strict';
  const C = window.Calc;
  const STORE_KEY = 'planificador-deudas:v1';
  const START = new Date(); // mes 1 = el mes actual

  /* ---------- utilidades ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const copFmt = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const numFmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
  const pctFmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
  const cop = n => copFmt.format(Math.round(n)).replace(/ /g, ' ');
  const plain = n => numFmt.format(Math.round(n));
  const compact = n => {
    const a = Math.abs(n);
    if (a >= 1e9) return '$' + pctFmt.format(n / 1e9) + ' mil M';
    if (a >= 1e6) return '$' + pctFmt.format(+(n / 1e6).toFixed(1)) + ' M';
    if (a >= 1e3) return '$' + numFmt.format(n / 1e3) + ' mil';
    return '$' + numFmt.format(n);
  };
  const meses = n => n + (n === 1 ? ' mes' : ' meses');
  const label = n => C.monthLabel(START, n);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- estado ---------- */
  let state = { debts: [], budget: null, strategy: 'avalancha' };
  let editingId = null;
  let current = null; // resultado de Calc.plan

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (Array.isArray(s.debts)) {
        state.debts = s.debts.filter(d => d && Object.keys(C.validateDebt(d)).length === 0)
          .map(d => ({ id: d.id || uid(), name: String(d.name).trim(), balance: +d.balance, rate: +d.rate, rateType: d.rateType, minPayment: +d.minPayment }));
      }
      if (isFinite(s.budget) && s.budget > 0) state.budget = +s.budget;
      if (s.strategy === 'avalancha' || s.strategy === 'bolanieve') state.strategy = s.strategy;
    } catch (e) { /* datos dañados o almacenamiento no disponible: empezamos de cero */ }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* modo privado */ }
  }

  function announce(text) {
    const live = $('#live');
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 30);
  }

  function rateText(d) {
    if (d.rateType === 'ea') return pctFmt.format(d.rate) + ' % EA (≈ ' + pctFmt.format(C.monthlyRate(d) * 100) + ' % mes)';
    return pctFmt.format(d.rate) + ' % mes';
  }

  /* ---------- formulario de deudas ---------- */
  const form = $('#debt-form');
  const f = {
    name: $('#d-name'), balance: $('#d-balance'), rate: $('#d-rate'), rateType: $('#d-rate-type'), min: $('#d-min'),
    submit: $('#d-submit'), cancel: $('#d-cancel')
  };
  const errEls = { name: $('#e-name'), balance: $('#e-balance'), rate: $('#e-rate'), minPayment: $('#e-min') };
  const inputFor = { name: f.name, balance: f.balance, rate: f.rate, minPayment: f.min };

  function readForm() {
    return {
      name: f.name.value.trim(),
      balance: C.parseMoney(f.balance.value),
      rate: C.parseRate(f.rate.value),
      rateType: f.rateType.value,
      minPayment: C.parseMoney(f.min.value)
    };
  }
  function showErrors(errs) {
    for (const k of Object.keys(errEls)) {
      errEls[k].textContent = errs[k] || '';
      inputFor[k].setAttribute('aria-invalid', errs[k] ? 'true' : 'false');
    }
  }
  function resetForm() {
    form.reset();
    editingId = null;
    f.submit.textContent = 'Agregar deuda';
    f.cancel.hidden = true;
    showErrors({});
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const d = readForm();
    const errs = C.validateDebt(d);
    // Un mínimo mayor que el saldo casi siempre es un error de digitación.
    if (!errs.minPayment && !errs.balance && d.minPayment > d.balance * 1.5) {
      errs.minPayment = 'El pago mínimo es mucho mayor que el saldo. Revísalo.';
    }
    showErrors(errs);
    const first = Object.keys(errEls).find(k => errs[k]);
    if (first) { inputFor[first].focus(); return; }

    if (editingId) {
      const i = state.debts.findIndex(x => x.id === editingId);
      if (i >= 0) state.debts[i] = Object.assign({ id: editingId }, d);
      announce('Cambios guardados en "' + d.name + '". Tu plan se actualizó.');
    } else {
      state.debts.push(Object.assign({ id: uid() }, d));
      announce('Deuda "' + d.name + '" agregada. Tu plan se actualizó.');
    }
    resetForm();
    save();
    render();
    f.name.focus();
  });
  f.cancel.addEventListener('click', () => { resetForm(); render(); f.name.focus(); });

  // Formatear montos con separador de miles al salir del campo
  function formatMoneyInput(input) {
    const n = C.parseMoney(input.value);
    if (isFinite(n) && n > 0) input.value = numFmt.format(n);
  }
  [f.balance, f.min].forEach(inp => inp.addEventListener('blur', () => formatMoneyInput(inp)));

  /* ---------- lista de deudas ---------- */
  const list = $('#debt-list');
  list.addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('li').dataset.id;
    const d = state.debts.find(x => x.id === id);
    if (!d) return;
    if (btn.dataset.act === 'edit') {
      editingId = id;
      f.name.value = d.name;
      f.balance.value = numFmt.format(d.balance);
      f.rate.value = pctFmt.format(d.rate);
      f.rateType.value = d.rateType;
      f.min.value = numFmt.format(d.minPayment);
      f.submit.textContent = 'Guardar cambios';
      f.cancel.hidden = false;
      showErrors({});
      render();
      form.scrollIntoView({ block: 'nearest' });
      f.name.focus();
      announce('Editando "' + d.name + '".');
    } else if (btn.dataset.act === 'remove') {
      if (!confirm('¿Quitar "' + d.name + '" de tu lista?')) return;
      state.debts = state.debts.filter(x => x.id !== id);
      if (editingId === id) resetForm();
      save();
      render();
      announce('"' + d.name + '" quitada de tu lista.');
      (list.querySelector('button') || f.name).focus();
    }
  });

  function renderDebts() {
    list.innerHTML = state.debts.map(d => `
      <li class="debt${d.id === editingId ? ' editing' : ''}" data-id="${esc(d.id)}">
        <span class="debt-name">${esc(d.name)}</span>
        <span class="actions">
          <button type="button" class="btn small" data-act="edit" aria-label="Editar ${esc(d.name)}">Editar</button>
          <button type="button" class="btn small danger" data-act="remove" aria-label="Quitar ${esc(d.name)}">Quitar</button>
        </span>
        <span class="debt-meta">
          <span>Saldo <b>${cop(d.balance)}</b></span>
          <span>Tasa <b>${rateText(d)}</b></span>
          <span>Mínimo <b>${cop(d.minPayment)}</b></span>
        </span>
      </li>`).join('');
    $('#debt-empty').hidden = state.debts.length > 0;
    const totals = $('#debt-totals');
    totals.hidden = state.debts.length === 0;
    if (state.debts.length) {
      const total = state.debts.reduce((s, d) => s + d.balance, 0);
      totals.innerHTML = `<span>Debes en total <b>${cop(total)}</b></span><span>Mínimos al mes <b>${cop(C.sumMinimums(state.debts))}</b></span>`;
    }
  }

  /* ---------- botones generales ---------- */
  const EXAMPLE = {
    debts: [
      { name: 'Tarjeta de crédito', balance: 3200000, rate: 2.3, rateType: 'mensual', minPayment: 160000 },
      { name: 'Crédito libre inversión', balance: 8500000, rate: 24, rateType: 'ea', minPayment: 310000 },
      { name: 'Celular a cuotas', balance: 650000, rate: 1.8, rateType: 'mensual', minPayment: 90000 },
      { name: 'Préstamo familiar', balance: 1200000, rate: 0, rateType: 'mensual', minPayment: 100000 }
    ],
    budget: 900000
  };
  $('#load-example').addEventListener('click', () => {
    if (state.debts.length && !confirm('Esto reemplaza tus deudas actuales por un ejemplo. ¿Continuar?')) return;
    state.debts = EXAMPLE.debts.map(d => Object.assign({ id: uid() }, d));
    state.budget = EXAMPLE.budget;
    budgetInput.value = numFmt.format(state.budget);
    resetForm();
    save();
    render();
    announce('Ejemplo cargado: cuatro deudas y un presupuesto de ' + cop(EXAMPLE.budget) + ' al mes.');
  });
  $('#clear-all').addEventListener('click', () => {
    if (!state.debts.length && !state.budget) { announce('No hay nada que limpiar.'); return; }
    if (!confirm('¿Borrar todas tus deudas y tu presupuesto de este dispositivo? No se puede deshacer.')) return;
    state = { debts: [], budget: null, strategy: 'avalancha' };
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* nada */ }
    budgetInput.value = '';
    resetForm();
    render();
    announce('Listo, borramos todo. Puedes empezar de nuevo.');
  });

  /* ---------- presupuesto ---------- */
  const budgetInput = $('#budget');
  let budgetTimer = null;
  budgetInput.addEventListener('input', () => {
    const n = C.parseMoney(budgetInput.value);
    state.budget = isFinite(n) && n > 0 ? n : null;
    save();
    clearTimeout(budgetTimer);
    budgetTimer = setTimeout(render, 250);
  });
  budgetInput.addEventListener('blur', () => { formatMoneyInput(budgetInput); clearTimeout(budgetTimer); render(); });

  /* ---------- selector de estrategia ---------- */
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
    state.strategy = b.dataset.strategy;
    save();
    renderStrategy();
    announce('Estrategia elegida: ' + C.STRATEGY_NAMES[state.strategy] + '.');
  }));

  /* ---------- render principal ---------- */
  function render() {
    renderDebts();
    const msg = $('#budget-msg');
    const show = on => { ['#results', '#detail', '#table-card'].forEach(s => { $(s).hidden = !on; }); };

    if (!state.debts.length) {
      msg.className = 'msg';
      msg.innerHTML = 'Anota tus deudas y tu presupuesto para ver tu plan.';
      current = null; show(false); return;
    }
    const p = C.plan(state.debts, state.budget);
    if (!p.ok) {
      current = null; show(false);
      if (p.reason === 'vacio') {
        msg.className = 'msg';
        msg.innerHTML = `Tus pagos mínimos suman <b>${cop(p.minSum)}</b> al mes. Escribe cuánto puedes pagar en total para ver tu plan.`;
      } else {
        msg.className = 'msg warn';
        msg.innerHTML = `<p>Te faltan <b>${cop(p.shortfall)}</b> al mes para cubrir los pagos mínimos, que suman <b>${cop(p.minSum)}</b>.</p>
          <p>Con menos de eso las deudas se atrasan y generan intereses de mora. Si puedes, sube un poco tu presupuesto; si no, vale la pena llamar a tu banco y preguntar por una reestructuración o refinanciación. Pedirla es un paso valiente y responsable.</p>`;
      }
      return;
    }
    current = p;
    if (p.extra > 0.5) {
      msg.className = 'msg ok';
      msg.innerHTML = `Cubres los mínimos (<b>${cop(p.minSum)}</b>) y te quedan <b>${cop(p.extra)}</b> extra cada mes para acelerar. ¡Bien!`;
    } else {
      msg.className = 'msg ok';
      msg.innerHTML = `Tu presupuesto cubre justo los mínimos (<b>${cop(p.minSum)}</b>). Aun así avanzas: cuando termines una deuda, lo que pagabas pasa a la siguiente.`;
    }
    show(true);
    renderTiles(p);
    renderStrategy();
  }

  function renderTiles(p) {
    const r = p.results;
    const cfg = [
      { key: 'avalancha', cls: 'av', c: 'var(--series-av)', desc: 'Pagas primero la deuda con la tasa más alta. Matemáticamente, la que menos intereses cobra.' },
      { key: 'bolanieve', cls: 'bn', c: 'var(--series-bn)', desc: 'Pagas primero la deuda más pequeña. Ves resultados rápido y eso ayuda a no soltar el plan.' },
      { key: 'minimos', cls: 'min', c: 'var(--series-min)', desc: 'Pagas solo el mínimo de cada deuda, sin abonos extra. Sirve como punto de comparación.' }
    ];
    $('#tiles').innerHTML = cfg.map(({ key, cls, c, desc }) => {
      const x = r[key];
      const best = p.recommended === key && !p.sameResult;
      const both = p.sameResult && key !== 'minimos' && x.finished;
      const saved = key !== 'minimos' ? p.savedVsMinimos[key] : null;
      return `<article class="tile ${cls}${best || both ? ' best' : ''}${x.finished ? '' : ' never'}" aria-labelledby="tile-${key}">
        <div class="tile-head">
          <h3 class="lbl" id="tile-${key}" style="margin:0"><i style="--c:${c}" aria-hidden="true"></i>${x.name}</h3>
          ${best ? '<span class="pill ok">Recomendada</span>' : ''}${both ? '<span class="pill ok">Igual de buena</span>' : ''}
        </div>
        <p class="num">${x.finished ? C.durationText(x.months) : 'Más de 50 años'}</p>
        <p class="when">${x.finished ? 'Libre de deudas en <b>' + label(x.months) + '</b>' : 'Con este ritmo no terminas en 50 años'}</p>
        <p class="desc">${desc}</p>
        <dl>
          <dt>Meses</dt><dd>${x.finished ? x.months : '600+'}</dd>
          <dt>Intereses totales</dt><dd>${cop(x.totalInterest)}${x.finished ? '' : '+'}</dd>
          <dt>Total pagado</dt><dd>${cop(x.totalPaid)}${x.finished ? '' : '+'}</dd>
          ${saved != null ? `<dt>Ahorro vs. solo mínimos</dt><dd class="save">${r.minimos.finished ? cop(saved) : 'Más de ' + cop(saved)}</dd>` : ''}
        </dl>
      </article>`;
    }).join('');

    // Mensajes de contexto
    const av = r.avalancha, bn = r.bolanieve, mn = r.minimos;
    const out = [];
    if (!av.finished && !bn.finished) {
      const interest1 = state.debts.reduce((s, d) => s + d.balance * C.monthlyRate(d), 0);
      out.push(`<div class="msg bad"><p><b>Con este presupuesto no sales de las deudas en 50 años.</b> Los intereses crecen más rápido de lo que alcanzas a pagar.</p>
        <p>Solo este mes tus deudas generan unos <b>${cop(interest1)}</b> de intereses. Prueba con un presupuesto mayor o pregunta a tu banco por una tasa más baja o una compra de cartera.</p></div>`);
    } else {
      if (p.sameResult) {
        out.push(`<div class="msg ok"><p>Con tus deudas, <b>Avalancha y Bola de nieve dan el mismo resultado</b>: terminas en ${label(av.months)} y pagas ${cop(av.totalInterest)} de intereses. Cualquiera de las dos es buena.</p></div>`);
      } else if (av.finished && bn.finished) {
        const cheap = p.recommended === 'avalancha' ? av : bn, other = p.recommended === 'avalancha' ? bn : av;
        const diff = other.totalInterest - cheap.totalInterest;
        const dm = other.months - cheap.months;
        let t = `<p><b>${cheap.name} es la opción más barata:</b> pagas <b>${cop(diff)}</b> menos de intereses que con ${other.name}`;
        t += dm > 0 ? ` y terminas ${meses(dm)} antes.` : dm < 0 ? `, aunque terminas ${meses(-dm)} después.` : ', y terminas el mismo mes.';
        t += '</p>';
        if (bn.firstPayoffMonth != null && av.firstPayoffMonth != null && bn.firstPayoffMonth < av.firstPayoffMonth) {
          t += `<p>Bola de nieve te da una primera victoria más rápida: saldas <b>${esc(bn.payoffs[0].name)}</b> en el mes ${bn.firstPayoffMonth}, frente al mes ${av.firstPayoffMonth} con Avalancha. Si ver deudas cerradas te ayuda a seguir, esa diferencia${diff < 1000 ? ' (casi nula)' : ''} puede valer la pena.</p>`;
        } else {
          t += '<p>Bola de nieve motiva con victorias rápidas, pero con tus deudas Avalancha también te da la primera victoria igual de pronto.</p>';
        }
        out.push(`<div class="msg">${t}</div>`);
      } else {
        const ok = av.finished ? av : bn, ko = av.finished ? bn : av;
        out.push(`<div class="msg warn"><p>Solo con <b>${ok.name}</b> terminas dentro de 50 años (en ${label(ok.months)}). Con ${ko.name} los intereses de la deuda grande no alcanzan a bajar.</p></div>`);
      }
      const best = p.recommended ? r[p.recommended] : av;
      if (!mn.finished) {
        out.push(`<div class="msg ok"><p>Pagando <b>solo los mínimos no terminarías en 50 años</b>: al menos un mínimo apenas cubre los intereses. Con tu plan quedas libre en <b>${C.durationText(best.months)}</b>. Ese es el poder de pagar con orden.</p></div>`);
      } else {
        const sv = p.savedVsMinimos[p.recommended || 'avalancha'];
        const dm = mn.months - best.months;
        out.push(`<div class="msg ok"><p>Frente a pagar solo los mínimos, con ${best.name} te ahorras <b>${cop(sv)}</b> en intereses${dm > 0 ? ` y quedas libre <b>${C.durationText(dm)} antes</b>` : ''}.</p></div>`);
      }
    }
    $('#insights').innerHTML = out.join('');
  }

  function renderStrategy() {
    if (!current) return;
    document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.strategy === state.strategy)));
    const res = current.results[state.strategy];

    // Intro y orden de pago
    const prio = res.order.map(o => esc(o.name)).join(' → ');
    $('#order-intro').innerHTML = (state.strategy === 'avalancha'
      ? 'Todo el dinero extra va a la deuda con la tasa más alta. Prioridad: '
      : 'Todo el dinero extra va a la deuda con el saldo más pequeño. Prioridad: ') + prio + '.';

    const byIdx = new Map(res.payoffs.map(p => [p.index, p]));
    const items = res.payoffs.map(p => ({ p, d: state.debts[p.index] }))
      .concat(state.debts.map((d, i) => ({ p: null, d, i })).filter(x => !byIdx.has(x.i)));
    $('#order-list').innerHTML = items.map(({ p, d }, k) => {
      if (!p) return `<li class="pending"><span class="n">${esc(d.name)}<span class="s">${rateText(d)} · ${cop(d.balance)}</span></span>
        <span class="m">Más de 50 años<small>los pagos no alcanzan</small></span></li>`;
      return `<li><span class="n">${esc(d.name)}<span class="s">${rateText(d)} · ${cop(d.balance)}</span></span>
        <span class="m">Mes ${p.month}<small>${label(p.month)}</small></span></li>`;
    }).join('');

    // Hito motivador
    const firstMsg = res.payoffs.length
      ? `Tu primera deuda (${res.payoffs[0].name}) queda saldada en el mes ${res.payoffs[0].month}, en ${label(res.payoffs[0].month)}.`
      : '';
    renderChart();
    renderTable();
    if (firstMsg) {
      const ins = $('#insights');
      let m = $('#milestone', ins);
      if (!m) { m = document.createElement('div'); m.id = 'milestone'; m.className = 'msg ok'; ins.prepend(m); }
      const half = res.finished ? halfwayMonth(res) : null;
      m.innerHTML = `<p><b>${esc(firstMsg)}</b> Cada deuda que cierras libera su cuota para la siguiente.</p>` +
        (half ? `<p>Con ${res.name}, en el mes ${half} (${label(half)}) ya habrás pagado la mitad de lo que debes hoy.</p>` : '');
    }
  }

  function halfwayMonth(res) {
    const target = res.initialTotal / 2;
    const row = res.schedule.find(m => m.remaining <= target);
    return row ? row.month : null;
  }

  /* ---------- gráfico SVG ---------- */
  const SERIES = [
    { key: 'avalancha', cls: 'av', name: 'Avalancha', color: 'var(--series-av)' },
    { key: 'bolanieve', cls: 'bn', name: 'Bola de nieve', color: 'var(--series-bn)' },
    { key: 'minimos', cls: 'min', name: 'Solo mínimos', color: 'var(--series-min)' }
  ];
  let chartAnimated = false;

  function niceStep(max, count) {
    const raw = max / count, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  function renderChart() {
    const r = current.results, el = $('#chart');
    const av = r.avalancha, bn = r.bolanieve, mn = r.minimos;
    const planMonths = Math.max(av.finished ? av.months : C.MAX_MONTHS, bn.finished ? bn.months : C.MAX_MONTHS);
    const xMax = Math.max(1, mn.finished ? Math.max(planMonths, mn.months) : Math.min(C.MAX_MONTHS, planMonths * 2));
    const values = k => [r[k].initialTotal].concat(r[k].schedule.map(m => m.remaining));
    const series = SERIES.map(s => ({ ...s, v: values(s.key).slice(0, xMax + 1) }));
    const initial = av.initialTotal;
    let yTop = Math.max(...series.flatMap(s => s.v));
    const yCap = initial * 3;
    const clipped = yTop > yCap;
    yTop = Math.min(yTop, yCap);
    const step = niceStep(yTop, 4), yMax = Math.ceil(yTop / step) * step || 1;

    const W = 640, H = 300, L = 66, R = 16, T = 14, B = 34;
    const x = m => L + (m / xMax) * (W - L - R);
    const y = v => T + (1 - Math.min(v, yMax) / yMax) * (H - T - B);

    let g = '';
    for (let v = 0; v <= yMax + 1e-6; v += step) {
      g += `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${compact(v)}</text>`;
    }
    const xStep = niceStep(xMax, 6) < 1 ? 1 : Math.max(1, Math.round(niceStep(xMax, 6)));
    for (let m = 0; m <= xMax; m += xStep) {
      g += `<text x="${x(m)}" y="${H - B + 18}" text-anchor="middle">${m}</text>`;
    }
    g += `<line class="axis" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>`;
    g += `<text x="${W - R}" y="${H - 2}" text-anchor="end">meses</text>`;

    const paths = series.slice().reverse().map(s => {
      const d = s.v.map((v, m) => (m ? 'L' : 'M') + x(m).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
      return `<path class="ln ${s.cls}" d="${d}" pathLength="1000" style="--len:1000"/>`;
    }).join('');

    // Etiquetas directas en el mes en que termina cada estrategia
    let labels = '';
    const ends = series.filter(s => r[s.key].finished && r[s.key].months <= xMax);
    ends.forEach((s, i) => {
      const m = r[s.key].months, px = x(m), py = y(0) - 14 - i * 16;
      const anchor = px > W - 120 ? 'end' : 'start';
      labels += `<circle class="dot" cx="${px}" cy="${y(0)}" r="4.5" fill="${s.color}"/>`;
      labels += `<text class="lab" x="${px + (anchor === 'end' ? -8 : 8)}" y="${py}" text-anchor="${anchor}">${s.name}: mes ${m}</text>`;
    });

    const desc = chartSummary(xMax, clipped);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(desc)}" tabindex="0" focusable="true">
      <title>Saldo total de tus deudas mes a mes</title>
      <defs><clipPath id="plot"><rect x="${L}" y="${T - 4}" width="${W - L - R + 4}" height="${H - T - B + 8}"/></clipPath></defs>
      ${g}<g clip-path="url(#plot)">${paths}</g>${labels}
      <g class="hover" visibility="hidden"><line class="cross" y1="${T}" y2="${y(0)}"/>${series.map(s => `<circle class="dot" r="5" fill="${s.color}" data-k="${s.key}"/>`).join('')}</g>
      <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
    </svg><div class="tip" hidden></div>`;
    $('#chart-summary').textContent = desc;

    if (!chartAnimated && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add('anim');
      chartAnimated = true;
    } else {
      el.classList.remove('anim');
    }
    wireChartHover(el, series, x, y, xMax, W);
  }

  function chartSummary(xMax, clipped) {
    const r = current.results;
    const parts = ['Deuda total hoy: ' + cop(r.avalancha.initialTotal) + '.'];
    for (const s of SERIES) {
      const x = r[s.key];
      parts.push(x.finished ? `${s.name} llega a cero en el mes ${x.months}.` : `${s.name} no llega a cero en 50 años.`);
    }
    if (!r.minimos.finished) parts.push(`El gráfico muestra los primeros ${xMax} meses.`);
    if (clipped) parts.push('La línea de solo mínimos sigue creciendo por encima del gráfico.');
    return parts.join(' ');
  }

  function wireChartHover(el, series, x, y, xMax, W) {
    const svg = $('svg', el), tip = $('.tip', el), hover = $('.hover', svg), cross = $('.cross', svg);
    let active = null;
    function show(m) {
      m = Math.max(0, Math.min(xMax, m));
      active = m;
      hover.setAttribute('visibility', 'visible');
      cross.setAttribute('x1', x(m)); cross.setAttribute('x2', x(m));
      series.forEach(s => {
        const c = hover.querySelector(`[data-k="${s.key}"]`);
        const v = s.v[Math.min(m, s.v.length - 1)];
        c.setAttribute('cx', x(m)); c.setAttribute('cy', y(v));
      });
      tip.hidden = false;
      tip.innerHTML = `<div class="t">${m === 0 ? 'Hoy' : 'Mes ' + m + ' · ' + label(m)}</div>` + series.map(s => {
        const v = s.v[Math.min(m, s.v.length - 1)];
        return `<div class="r"><span style="--c:${s.color}">${s.name}</span><b>${cop(v)}</b></div>`;
      }).join('');
      const box = svg.getBoundingClientRect(), scale = box.width / W;
      const px = x(m) * scale, tw = tip.offsetWidth;
      tip.style.transform = `translate(${Math.max(0, Math.min(box.width - tw, px > box.width / 2 ? px - tw - 12 : px + 12))}px, 8px)`;
    }
    function hide() { hover.setAttribute('visibility', 'hidden'); tip.hidden = true; active = null; }
    svg.addEventListener('pointermove', e => {
      const box = svg.getBoundingClientRect();
      const vx = (e.clientX - box.left) * (W / box.width);
      const m = Math.round(((vx - x(0)) / (x(xMax) - x(0))) * xMax);
      show(m);
    });
    svg.addEventListener('pointerleave', hide);
    svg.addEventListener('blur', hide);
    svg.addEventListener('keydown', e => {
      const big = Math.max(1, Math.round(xMax / 10));
      const keys = { ArrowRight: 1, ArrowLeft: -1, PageUp: big, PageDown: -big };
      if (e.key in keys) { e.preventDefault(); show((active == null ? 0 : active) + keys[e.key]); }
      else if (e.key === 'Home') { e.preventDefault(); show(0); }
      else if (e.key === 'End') { e.preventDefault(); show(xMax); }
      else if (e.key === 'Escape') hide();
    });
  }

  /* ---------- tabla mes a mes ---------- */
  const details = $('#table-details');
  details.addEventListener('toggle', () => { if (details.open) renderTable(); });
  $('#per-debt').addEventListener('change', renderTable);

  function renderTable() {
    if (!current) return;
    const res = current.results[state.strategy];
    $('#table-summary').textContent = `Ver la tabla mes a mes (${res.name}, ${res.finished ? meses(res.months) : '600 meses'})`;
    if (!details.open) return;
    const perDebt = $('#per-debt').checked;
    const table = $('#table');
    $('#table-caption').textContent = `Plan con ${res.name}. Presupuesto: ${cop(res.budget)} al mes.` + (res.finished ? '' : ' Se muestran 600 meses: con este presupuesto no terminas.');
    const names = state.debts.map(d => d.name);
    $('thead', table).innerHTML = `<tr><th scope="col">Mes</th><th scope="col">Pago</th><th scope="col">Interés</th><th scope="col">Abono a capital</th><th scope="col">Saldo total</th>${perDebt ? names.map(n => `<th scope="col">${esc(n)}</th>`).join('') : ''}</tr>`;
    const paidMonth = new Map(res.payoffs.map(p => [p.month, []]));
    res.payoffs.forEach(p => paidMonth.get(p.month).push(p.name));
    $('tbody', table).innerHTML = res.schedule.map(m => {
      const done = paidMonth.get(m.month);
      return `<tr${done ? ' class="milestone"' : ''}><th scope="row" style="font-weight:500;text-align:left">${m.month} · ${label(m.month)}${done ? ` <span class="pill ok">Saldas ${esc(done.join(', '))}</span>` : ''}</th>
        <td>${plain(m.payment)}</td><td>${plain(m.interest)}</td><td>${plain(m.principal)}</td><td>${plain(m.remaining)}</td>
        ${perDebt ? m.balances.map(b => `<td${b <= 0 ? ' class="paid"' : ''}>${b <= 0 ? '✓ 0' : plain(b)}</td>`).join('') : ''}</tr>`;
    }).join('');
  }

  /* ---------- inicio ---------- */
  load();
  if (state.budget) budgetInput.value = numFmt.format(state.budget);
  render();

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
