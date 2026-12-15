import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExtraPayRate, salaryAmounts, parseExtraPayCents, withExtraPay, salaryPeriod } from '../src/manualSalary.js';
import { closedMonthlyAverage } from '../src/closedMonthlyAverage.js';

test('Dos pagas íntegras por año incluso sin jornales, sin duplicar al recargar', () => {
  const history = [{key: '2025-01', items: [], total: 0}];
  const months = withExtraPay(history, '2027-03');
  assert.deepEqual(withExtraPay(months, '2027-03'), months);
  assert.deepEqual(months.filter(m => m.extraPay).map(m => m.key), ['2027-11','2027-06','2025-11','2025-06']);
  assert.equal(history.length, 1);
  const empty = withExtraPay([], '2026-01');
  assert.equal(empty.length, 2);
  assert.equal(empty[0].total + empty[1].total, 5524.30);
  for (const month of empty) {
    assert.equal(month.items.length, 0);
    const expected = month.key.endsWith('-11') ? 'second' : 'first';
    assert.equal(month.extraPeriod, expected);
    assert.equal(salaryPeriod(month.items, expected, month.extraPay, true, month.extraPeriod).total, 2762.15);
    assert.equal(salaryPeriod(month.items, expected === 'first' ? 'second' : 'first', month.extraPay, true, month.extraPeriod).total, 0);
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
  const entries = [6,11].map(number => ({number, gross:2762.15, extraPay:2762.15}));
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
  const november = months.find(m => m.key === '2025-11');
  assert.equal(november.extraPay, 0);
  assert.equal(november.total, 0);
});

test('El IRPF de la paga admite cero, coma, punto y retorno al general', () => {
  assert.equal(parseExtraPayRate(' '), null);
  assert.equal(parseExtraPayRate('0'), 0);
  assert.equal(parseExtraPayRate('30,33'), 30.33);
  assert.equal(parseExtraPayRate('33.90'), 33.9);
  for (const invalid of ['-2', '100.01', '3,444', '1e2']) assert.ok(Number.isNaN(parseExtraPayRate(invalid)));
  assert.equal(salaryAmounts(100, 25, [{extraPay:100, extraIrpf:0}]).net, 100);
  assert.equal(salaryAmounts(100, 25, [{extraPay:100, extraIrpf:null}]).net, 75);
});

test('Cada recibo redondea su retención y el resto conserva el IRPF general', () => {
  const extras = withExtraPay([], '2026-06', {
    '2026-06': {cents:213254, included:true, irpf:33.9},
    '2026-12': {cents:276215, included:true, irpf:30.33}
  });
  const [nov, jun] = extras;
  assert.deepEqual(salaryAmounts(jun.total, 20, [jun]), {withholding:722.93, net:1409.61});
  assert.deepEqual(salaryAmounts(nov.total, 20, [nov]), {withholding:837.76, net:1924.39});
  assert.deepEqual(salaryAmounts(jun.total + nov.total + 1000, 20, extras), {withholding:1760.69, net:4134});
  const rows = [{payroll:{ date:'2026-06-03', total:100 }}];
  const net = (period, included) => {
    const summary = salaryPeriod(rows, period, jun.extraPay, included);
    return salaryAmounts(summary.total, 20, [{extraPay:summary.extraPay, extraIrpf:jun.extraIrpf}]).net;
  };
  assert.equal(net('first', true), 1489.61);
  assert.equal(net('first', false), 80);
  assert.equal(net('second', true), 0);
  assert.equal(net('month', false), 1489.61);
});

test('Noviembre conserva los ajustes históricos de Navidad sin sumarlos en diciembre', () => {
  const items = ['15','16'].map(day => ({ payroll: { date:'2026-11-' + day, total:100 } }));
  for (const included of [true,false]) {
    const months = withExtraPay([{key:'2026-11',items,total:200},{key:'2026-12',items:[],total:0}],
      '2026-12', {'2026-12':{cents:123456,irpf:15,included}});
    const [dec,nov] = months;
    assert.equal(dec.total,0);
    assert.equal(dec.extraPay,undefined);
    assert.equal(nov.extraSettingsKey,'2026-12');
    assert.equal(nov.extraIrpf,15);
    assert.equal(nov.total,1434.56);
    const summary = period => salaryPeriod(nov.items, period, nov.extraPay, nov.includeExtraPay, nov.extraPeriod);
    assert.equal(summary('first').total,100);
    assert.equal(summary('first').showExtra,false);
    assert.equal(summary('second').showExtra,true);
    assert.equal(summary('second').total,included ? 1334.56 : 100);
    assert.equal(summary('month').total,1434.56);
  }
});
