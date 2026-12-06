// Pruebas: node test.js
'use strict';
const assert = require('assert');
const C = require('./calc.js');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n    ' + (e && e.message)); }
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ` esperado ${b}, obtuvo ${a}`);
const debt = (name, balance, rate, minPayment, rateType = 'mensual') => ({ name, balance, rate, rateType, minPayment });

console.log('Planificador de deudas — pruebas\n');

test('una deuda: 1.000.000 al 2 % mensual pagando 100.000', () => {
  // Bucle independiente y directo
  let b = 1000000, months = 0, interest = 0, paid = 0;
  while (b > 0) {
    const i = b * 0.02; b += i; interest += i;
    const p = Math.min(100000, b); b -= p; paid += p; months++;
  }
  // Verificación a mano: n = -ln(1 - 0.02·1.000.000/100.000) / ln(1.02) = 11,27 → 12 meses
  // Saldo tras 11 pagos: 1.000.000·1,02^11 − 100.000·(1,02^11 − 1)/0,02 ≈ 26.502,77
  // Mes 12: 26.502,77·1,02 = 27.032,82 → total pagado 1.127.032,82 → interés 127.032,82
  assert.strictEqual(months, 12);
  close(interest, 127032.82, 0.01, 'interés del bucle independiente:');
  const r = C.simulate([debt('Tarjeta', 1000000, 2, 100000)], 100000, 'avalancha');
  assert.strictEqual(r.finished, true);
  assert.strictEqual(r.months, months);
  close(r.totalInterest, interest, 1e-6);
  close(r.totalPaid, paid, 1e-6);
  close(r.totalPaid, 1000000 + interest, 1e-6);
});

test('conversión EA → mensual: 26,82 % EA ≈ 2 % mensual', () => {
  close(C.eaToMonthly(0.2682418), 0.02, 1e-3);
  close(C.eaToMonthly(0.2682418), 0.02, 1e-6); // de hecho es exacta: 1,02^12 = 1,2682418
  close(C.monthlyRate({ rate: 26.82418, rateType: 'ea' }), 0.02, 1e-6);
  close(C.monthlyRate({ rate: 2, rateType: 'mensual' }), 0.02, 1e-12);
  close(C.monthlyToEa(0.02), 0.2682418, 1e-6);
});

// Escenario de dos deudas: la más pequeña tiene la tasa más baja.
const two = [debt('Libre inversión', 500000, 1, 20000), debt('Tarjeta', 2000000, 3, 80000)];
const twoBudget = 200000;

test('dos deudas: avalancha ahorra intereses frente a bola de nieve', () => {
  const av = C.simulate(two, twoBudget, 'avalancha');
  const bn = C.simulate(two, twoBudget, 'bolanieve');
  assert.ok(av.finished && bn.finished);
  assert.deepStrictEqual(av.order.map(o => o.name), ['Tarjeta', 'Libre inversión']);
  assert.deepStrictEqual(bn.order.map(o => o.name), ['Libre inversión', 'Tarjeta']);
  assert.ok(av.totalInterest < bn.totalInterest, `avalancha ${av.totalInterest} < bola ${bn.totalInterest}`);
  const p = C.plan(two, twoBudget);
  assert.strictEqual(p.recommended, 'avalancha');
  assert.ok(p.avalanchaVsBolanieve > 0);
});

test('dos deudas: bola de nieve salda la primera deuda antes', () => {
  const av = C.simulate(two, twoBudget, 'avalancha');
  const bn = C.simulate(two, twoBudget, 'bolanieve');
  assert.strictEqual(bn.payoffs[0].name, 'Libre inversión');
  assert.ok(bn.firstPayoffMonth < av.firstPayoffMonth, `bola ${bn.firstPayoffMonth} < avalancha ${av.firstPayoffMonth}`);
  // Mes a mano: la deuda pequeña recibe 120.000 al mes y crece 1 %: 500.000 → 0 en el mes 5
  assert.strictEqual(bn.firstPayoffMonth, 5);
});

test('presupuesto por debajo de los mínimos se rechaza', () => {
  const p = C.plan(two, 90000);
  assert.strictEqual(p.ok, false);
  assert.strictEqual(p.minSum, 100000);
  assert.strictEqual(p.shortfall, 10000);
  assert.throws(() => C.simulate(two, 90000, 'avalancha'), RangeError);
  assert.strictEqual(C.plan(two, 100000).ok, true); // exactamente los mínimos sí sirve
});

test('caso sin fin se detecta (el pago no cubre los intereses)', () => {
  const d = [debt('Gota a gota', 1000000, 5, 40000)];
  const r = C.simulate(d, 40000, 'avalancha');
  assert.strictEqual(r.finished, false);
  assert.strictEqual(r.months, null);
  assert.strictEqual(r.simulatedMonths, C.MAX_MONTHS);
  const p = C.plan(d, 40000);
  assert.strictEqual(p.ok, true);
  assert.strictEqual(p.recommended, null);
  assert.strictEqual(C.durationText(null), 'más de 50 años');
  // Solo mínimos tampoco termina, pero un presupuesto mayor sí
  assert.strictEqual(C.plan([debt('X', 1000000, 3, 20000)], 100000).results.minimos.finished, false);
  assert.strictEqual(C.plan([debt('X', 1000000, 3, 20000)], 100000).results.avalancha.finished, true);
});

const cases = [
  { debts: [debt('Tarjeta', 1000000, 2, 100000)], budget: 100000 },
  { debts: two, budget: twoBudget },
  { debts: two, budget: 100000 },
  {
    debts: [debt('Visa', 3200000, 2.3, 160000), debt('Crédito', 8500000, 24, 310000, 'ea'),
      debt('Celular', 650000, 1.8, 90000), debt('Familiar', 1200000, 0, 100000)],
    budget: 900000
  }
];

test('invariante: suma de capital pagado = deuda inicial', () => {
  for (const c of cases) for (const s of C.STRATEGIES) {
    const r = C.simulate(c.debts, c.budget, s);
    if (!r.finished) continue;
    const principal = r.schedule.reduce((a, m) => a + m.principal, 0);
    close(principal, r.initialTotal, 1e-4, `${s}:`);
    close(r.totalPaid - r.totalInterest, r.initialTotal, 1e-4, `${s} pagado−interés:`);
  }
});

test('los saldos nunca son negativos y el pago mensual no supera el presupuesto', () => {
  for (const c of cases) for (const s of C.STRATEGIES) {
    const r = C.simulate(c.debts, c.budget, s);
    for (const m of r.schedule) {
      for (const b of m.balances) assert.ok(b >= 0, `${s} mes ${m.month}: saldo ${b}`);
      assert.ok(m.remaining >= 0);
      assert.ok(m.payment <= r.budget + 1e-6, `${s} mes ${m.month}: pago ${m.payment} > ${r.budget}`);
    }
    if (r.finished) assert.strictEqual(r.schedule[r.schedule.length - 1].remaining, 0);
  }
});

test('intereses ahorrados frente a solo mínimos son ≥ 0', () => {
  for (const c of cases) {
    const p = C.plan(c.debts, c.budget);
    assert.ok(p.savedVsMinimos.avalancha >= -1e-6, 'avalancha');
    assert.ok(p.savedVsMinimos.bolanieve >= -1e-6, 'bola de nieve');
  }
});

test('lectura de montos y tasas en formato colombiano', () => {
  assert.strictEqual(C.parseMoney('1.500.000'), 1500000);
  assert.strictEqual(C.parseMoney('1,500,000'), 1500000);
  assert.strictEqual(C.parseMoney('$ 1.500.000'), 1500000);
  assert.strictEqual(C.parseMoney('1.500.000,50'), 1500000.5);
  assert.strictEqual(C.parseMoney('250000'), 250000);
  assert.ok(isNaN(C.parseMoney('abc')));
  assert.ok(isNaN(C.parseMoney('')));
  assert.strictEqual(C.parseRate('2,5'), 2.5);
  assert.strictEqual(C.parseRate('26.82 %'), 26.82);
  assert.ok(isNaN(C.parseRate('dos')));
});

test('validación de deudas y textos de duración y fecha', () => {
  assert.deepStrictEqual(C.validateDebt(debt('Visa', 1000, 2, 100)), {});
  const e = C.validateDebt(debt('', -1, NaN, 0));
  assert.ok(e.name && e.balance && e.rate && e.minPayment);
  assert.ok(C.validateDebt(debt('X', 1000, 40, 100)).rate); // 40 % mensual: probable error
  assert.strictEqual(C.durationText(14), '1 año y 2 meses');
  assert.strictEqual(C.durationText(24), '2 años');
  assert.strictEqual(C.durationText(1), '1 mes');
  assert.strictEqual(C.monthLabel(new Date(2026, 11, 6), 1), 'diciembre de 2026');
  assert.strictEqual(C.monthLabel(new Date(2026, 11, 6), 3), 'febrero de 2027');
});

console.log(`\n${passed} pasaron, ${failed} fallaron`);
if (failed) process.exit(1);
