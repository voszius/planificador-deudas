/*
 * calc.js — Lógica pura del planificador (sin DOM).
 * En el navegador queda disponible como window.Calc; en Node como module.exports.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_MONTHS = 600; // 50 años
  const EPS = 1e-6;       // saldos por debajo de esto se consideran saldados

  const STRATEGIES = ['avalancha', 'bolanieve', 'minimos'];
  const STRATEGY_NAMES = {
    avalancha: 'Avalancha',
    bolanieve: 'Bola de nieve',
    minimos: 'Solo mínimos'
  };

  /* ---------- Entrada de números ---------- */

  /**
   * Convierte texto de dinero a número. Acepta "1.500.000", "1,500,000",
   * "1 500 000", "$ 1.500.000" y decimales como "1.500.000,50" o "1500000.5".
   * Devuelve NaN si no hay un número válido.
   */
  function parseMoney(input) {
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    if (input == null) return NaN;
    let s = String(input).trim().replace(/[\s$ ]|COP/gi, '');
    if (s === '' || /[^0-9.,-]/.test(s)) return NaN;
    if (s.indexOf('-') > 0) return NaN;
    const neg = s.startsWith('-');
    s = s.replace('-', '');
    if (s === '') return NaN;
    // Un separador final seguido de 1 o 2 dígitos es decimal; el resto son miles.
    const m = s.match(/^(.*)[.,](\d{1,2})$/);
    let intPart = s, dec = '';
    if (m && /[0-9]/.test(m[1])) { intPart = m[1]; dec = m[2]; }
    intPart = intPart.replace(/[.,]/g, '');
    if (!/^\d+$/.test(intPart)) return NaN;
    const n = parseFloat(intPart + (dec ? '.' + dec : ''));
    return neg ? -n : n;
  }

  /** Convierte texto de tasa (porcentaje) a número: "2,5" → 2.5, "26.82" → 26.82. */
  function parseRate(input) {
    if (typeof input === 'number') return isFinite(input) ? input : NaN;
    if (input == null) return NaN;
    const s = String(input).trim().replace(/%/g, '').replace(/\s/g, '').replace(',', '.');
    if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
    return parseFloat(s);
  }

  /* ---------- Tasas ---------- */

  /** Efectiva anual (fracción, ej. 0.2682) → tasa mensual equivalente (fracción). */
  function eaToMonthly(ea) {
    return Math.pow(1 + ea, 1 / 12) - 1;
  }

  /** Tasa mensual (fracción) → efectiva anual (fracción). */
  function monthlyToEa(m) {
    return Math.pow(1 + m, 12) - 1;
  }

  /** Tasa mensual (fracción) de una deuda { rate: %, rateType: 'mensual' | 'ea' }. */
  function monthlyRate(debt) {
    const pct = Number(debt.rate) / 100;
    return debt.rateType === 'ea' ? eaToMonthly(pct) : pct;
  }

  /* ---------- Validación ---------- */

  /** Devuelve un objeto { campo: mensaje } con los errores de una deuda (vacío si está bien). */
  function validateDebt(d) {
    const e = {};
    if (!d || typeof d !== 'object') return { name: 'Deuda inválida.' };
    if (!String(d.name || '').trim()) e.name = 'Ponle un nombre (por ejemplo, "Tarjeta Visa").';
    else if (String(d.name).trim().length > 40) e.name = 'Usa un nombre de máximo 40 caracteres.';
    if (!isFinite(d.balance) || d.balance <= 0) e.balance = 'Escribe el saldo actual, mayor que cero.';
    else if (d.balance > 1e13) e.balance = 'Ese saldo parece demasiado grande. Revísalo.';
    if (!isFinite(d.rate) || d.rate < 0) e.rate = 'Escribe la tasa de interés (puede ser 0).';
    else if (d.rateType === 'ea' ? d.rate > 1000 : d.rate > 30) {
      e.rate = d.rateType === 'ea'
        ? 'Esa tasa EA parece demasiado alta. Revísala.'
        : 'Más de 30 % mensual parece un error. ¿Era efectiva anual?';
    }
    if (d.rateType !== 'mensual' && d.rateType !== 'ea') e.rateType = 'Elige el tipo de tasa.';
    if (!isFinite(d.minPayment) || d.minPayment <= 0) e.minPayment = 'Escribe el pago mínimo mensual, mayor que cero.';
    return e;
  }

  function sumMinimums(debts) {
    return debts.reduce((s, d) => s + d.minPayment, 0);
  }

  /**
   * Revisa si el presupuesto alcanza para los mínimos.
   * { ok, minSum, shortfall }
   */
  function checkBudget(debts, budget) {
    const minSum = sumMinimums(debts);
    if (!isFinite(budget) || budget <= 0) return { ok: false, minSum, shortfall: minSum, reason: 'vacio' };
    const shortfall = Math.max(0, minSum - budget);
    return { ok: shortfall < 0.005, minSum, shortfall, reason: shortfall < 0.005 ? null : 'bajo' };
  }

  /* ---------- Simulación ---------- */

  /** Orden de prioridad (índices) para una estrategia. El orden se fija al inicio. */
  function priorityOrder(debts, strategy) {
    const idx = debts.map((_, i) => i);
    if (strategy === 'avalancha') {
      idx.sort((a, b) => (monthlyRate(debts[b]) - monthlyRate(debts[a])) || (debts[a].balance - debts[b].balance) || (a - b));
    } else if (strategy === 'bolanieve') {
      idx.sort((a, b) => (debts[a].balance - debts[b].balance) || (monthlyRate(debts[b]) - monthlyRate(debts[a])) || (a - b));
    }
    return idx;
  }

  /**
   * Simula mes a mes.
   * Cada mes: se suma el interés a cada saldo, se paga el mínimo de cada deuda
   * (sin pasarse del saldo) y todo lo que sobre del presupuesto va a la deuda
   * prioritaria (y si se salda, a la siguiente). Los mínimos liberados se
   * reasignan: el presupuesto se mantiene constante.
   * "minimos" paga solo los mínimos, sin reasignar nada.
   *
   * @param {Array<{name, balance, rate, rateType, minPayment}>} debts
   * @param {number} budget  presupuesto mensual total (se ignora en "minimos")
   * @param {'avalancha'|'bolanieve'|'minimos'} strategy
   */
  function simulate(debts, budget, strategy) {
    if (!Array.isArray(debts) || debts.length === 0) throw new RangeError('No hay deudas para simular.');
    if (STRATEGIES.indexOf(strategy) < 0) throw new RangeError('Estrategia desconocida: ' + strategy);
    debts.forEach((d, i) => {
      const e = validateDebt(d);
      if (Object.keys(e).length) throw new RangeError('Deuda ' + (i + 1) + ' inválida: ' + Object.values(e)[0]);
    });
    const minSum = sumMinimums(debts);
    if (strategy === 'minimos') budget = minSum;
    const chk = checkBudget(debts, budget);
    if (!chk.ok) {
      const err = new RangeError('El presupuesto no alcanza para los pagos mínimos.');
      err.shortfall = chk.shortfall;
      throw err;
    }

    const rates = debts.map(monthlyRate);
    const bal = debts.map(d => d.balance);
    const initialTotal = bal.reduce((a, b) => a + b, 0);
    const order = strategy === 'minimos' ? [] : priorityOrder(debts, strategy);
    const paidOff = debts.map(() => 0);
    const debtInterest = debts.map(() => 0);
    const schedule = [];
    let totalInterest = 0, totalPaid = 0, month = 0;

    while (month < MAX_MONTHS && bal.some(b => b > 0)) {
      month++;
      let mInterest = 0, mPayment = 0;
      const pay = bal.map(() => 0);
      // 1. intereses
      for (let i = 0; i < bal.length; i++) {
        if (bal[i] <= 0) continue;
        const it = bal[i] * rates[i];
        bal[i] += it;
        mInterest += it;
        debtInterest[i] += it;
      }
      // 2. mínimos
      for (let i = 0; i < bal.length; i++) {
        if (bal[i] <= 0) continue;
        const p = Math.min(debts[i].minPayment, bal[i]);
        bal[i] -= p; pay[i] += p; mPayment += p;
      }
      // 3. el resto del presupuesto, en orden de prioridad
      let extra = budget - mPayment;
      for (const i of order) {
        if (extra <= EPS) break;
        if (bal[i] <= 0) continue;
        const p = Math.min(extra, bal[i]);
        bal[i] -= p; pay[i] += p; mPayment += p; extra -= p;
      }
      // 4. limpiar residuos de coma flotante y registrar deudas saldadas
      for (let i = 0; i < bal.length; i++) {
        if (bal[i] > 0 && bal[i] < EPS) { pay[i] += bal[i]; mPayment += bal[i]; bal[i] = 0; }
        if (bal[i] <= 0 && !paidOff[i] && (pay[i] > 0 || debts[i].balance > 0)) { bal[i] = 0; paidOff[i] = month; }
      }
      totalInterest += mInterest;
      totalPaid += mPayment;
      schedule.push({
        month,
        payment: mPayment,
        interest: mInterest,
        principal: mPayment - mInterest,
        remaining: bal.reduce((a, b) => a + b, 0),
        balances: bal.slice(),
        payments: pay
      });
    }

    const finished = bal.every(b => b <= 0);
    const payoffs = debts
      .map((d, i) => ({ index: i, name: d.name, month: paidOff[i], interest: debtInterest[i] }))
      .filter(p => p.month > 0)
      .sort((a, b) => a.month - b.month || a.index - b.index);

    return {
      strategy,
      name: STRATEGY_NAMES[strategy],
      budget,
      finished,
      months: finished ? month : null,
      simulatedMonths: month,
      initialTotal,
      totalInterest,
      totalPaid,
      finalTotal: bal.reduce((a, b) => a + b, 0),
      order: order.map(i => ({ index: i, name: debts[i].name })),
      payoffs,
      firstPayoffMonth: payoffs.length ? payoffs[0].month : null,
      schedule
    };
  }

  /**
   * Corre las tres estrategias y compara.
   * Si el presupuesto no alcanza devuelve { ok: false, minSum, shortfall }.
   */
  function plan(debts, budget) {
    if (!Array.isArray(debts) || debts.length === 0) return { ok: false, reason: 'sin-deudas' };
    const chk = checkBudget(debts, budget);
    if (!chk.ok) return { ok: false, reason: chk.reason, minSum: chk.minSum, shortfall: chk.shortfall };

    const res = {
      avalancha: simulate(debts, budget, 'avalancha'),
      bolanieve: simulate(debts, budget, 'bolanieve'),
      minimos: simulate(debts, budget, 'minimos')
    };
    const av = res.avalancha, bn = res.bolanieve, mn = res.minimos;

    let recommended = null;
    if (av.finished && bn.finished) recommended = bn.totalInterest + 0.5 < av.totalInterest ? 'bolanieve' : 'avalancha';
    else if (av.finished) recommended = 'avalancha';
    else if (bn.finished) recommended = 'bolanieve';

    return {
      ok: true,
      minSum: chk.minSum,
      budget,
      extra: budget - chk.minSum,
      results: res,
      recommended,
      sameResult: Math.abs(av.totalInterest - bn.totalInterest) < 0.5 && av.months === bn.months,
      savedVsMinimos: {
        avalancha: mn.totalInterest - av.totalInterest,
        bolanieve: mn.totalInterest - bn.totalInterest
      },
      avalanchaVsBolanieve: bn.totalInterest - av.totalInterest, // > 0: avalancha ahorra eso
      monthsVsMinimos: {
        avalancha: mn.finished && av.finished ? mn.months - av.months : null,
        bolanieve: mn.finished && bn.finished ? mn.months - bn.months : null
      }
    };
  }

  /* ---------- Fechas y textos ---------- */

  /** Mes n (1 = mes de inicio) a partir de una fecha. Devuelve { year, month (0-11) }. */
  function addMonths(start, n) {
    const y = start.getFullYear(), m = start.getMonth() + (n - 1);
    return { year: y + Math.floor(m / 12), month: ((m % 12) + 12) % 12 };
  }

  const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  /** "marzo de 2028" para el mes n contado desde start (mes 1 = mes de start). */
  function monthLabel(start, n) {
    const d = addMonths(start, n);
    return MONTHS_ES[d.month] + ' de ' + d.year;
  }

  /** 1 → "1 mes", 14 → "1 año y 2 meses", 24 → "2 años". */
  function durationText(months) {
    if (months == null) return 'más de 50 años';
    const y = Math.floor(months / 12), m = months % 12;
    const ys = y ? y + (y === 1 ? ' año' : ' años') : '';
    const ms = m ? m + (m === 1 ? ' mes' : ' meses') : '';
    if (ys && ms) return ys + ' y ' + ms;
    return ys || ms || '0 meses';
  }

  return {
    MAX_MONTHS, STRATEGIES, STRATEGY_NAMES, MONTHS_ES,
    parseMoney, parseRate, eaToMonthly, monthlyToEa, monthlyRate,
    validateDebt, sumMinimums, checkBudget, priorityOrder,
    simulate, plan, addMonths, monthLabel, durationText
  };
});
