import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExtraPayCents, withExtraPay, salaryPeriod } from '../src/manualSalary.js';
import { closedMonthlyAverage } from '../src/closedMonthlyAverage.js';

test('Dos pagas íntegras por año incluso sin jornales, sin duplicar al recargar', () => {
  const history = [{key: '2025-01', items: [], total: 0}];
  const months = withExtraPay(history, '2027-03');
  assert.deepEqual(withExtraPay(months, '2027-03'), months);
  assert.deepEqual(months.filter(m => m.extraPay).map(m => m.key), ['2027-12','2027-06','2025-12','2025-06']);
  assert.equal(history.length, 1);
  const empty = withExtraPay([], '2026-01');
  assert.equal(empty.length, 2);
  assert.equal(empty[0].total + empty[1].total, 5524.30);
  for (const month of empty) {
    assert.equal(month.items.length, 0);
    assert.equal(salaryPeriod(month.items, 'first', month.extraPay).total, 2762.15);
    assert.equal(salaryPeriod(month.items, 'second', month.extraPay).total, 0);
  }
});

test('La extra se suma solo a la primera quincena sin modificar jornales ni primas', () => {
  const items = ['15', '16'].map(day => ({payroll: {date: '2026-06-' + day, total: 101.11, prima: 5}}));
  const june = withExtraPay([{key:'2026-06', items, total:202.22}], '2026-06').find(m => m.key === '2026-06');
  const first = salaryPeriod(june.items, 'first', june.extraPay);
  assert.equal(first.total, 2863.26);
  assert.equal(first.items.length, 1);
  assert.equal(first.premiums, 5);
  assert.equal(salaryPeriod(june.items, 'second', june.extraPay).total, 101.11);
  assert.equal(salaryPeriod(june.items, 'month', june.extraPay).total, 2964.37);
  assert.equal(june.total, 2964.37);
});

test('La media incluye las pagas solo en meses cerrados', () => {
  const entries = [6,12].map(number => ({number, gross:2762.15, extraPay:2762.15}));
  assert.deepEqual(closedMonthlyAverage(entries, 2026, new Date('2026-09-01')), {months:1, amount:2762.15});
});

test('Importes personales en céntimos sin redondear entradas inválidas', () => {
  for (const input of ['2132,54', '2132.54', '2.132,54']) assert.equal(parseExtraPayCents(input), 213254);
  for (const input of ['', '-1', '123,456', 'NaN', '1e3', '2.13.4']) assert.equal(parseExtraPayCents(input), null);
  assert.equal(parseExtraPayCents('0'), 0);
});

test('Separar una extra de la quincena conserva mes, año y resto de pagas', () => {
  const settings = { '2026-06': { cents: 213254, included: false } };
  const items = [{payroll:{ date:'2026-06-03', total:100 }}];
  const months = withExtraPay([{key:'2026-06', items, total:100}], '2027-06', settings);
  const june = months.find(m => m.key === '2026-06');
  const total = period => salaryPeriod(june.items, period, june.extraPay, june.includeExtraPay).total;
  assert.equal(total('first'), 100);
  assert.equal(total('second'), 0);
  assert.equal(total('month'), 2232.54);
  assert.equal(june.total, total('month'));
  assert.equal(salaryPeriod(items, 'first', june.extraPay, true).total, 2232.54);
  assert.equal(months.filter(m => m.extraPay === 2762.15 && m.includeExtraPay).length, 3);
  assert.deepEqual(withExtraPay(months, '2027-06', settings), months);
  assert.equal(withExtraPay([], '2026-06')[1].extraPay, 2762.15);
});

test('Se puede conservar una extra a cero sin jornales y sin perder su año', () => {
  const months = withExtraPay([], '2027-01', {'2025-12': { cents:0, included:true }});
  const december = months.find(m => m.key === '2025-12');
  assert.equal(december.extraPay, 0);
  assert.equal(december.total, 0);
});
