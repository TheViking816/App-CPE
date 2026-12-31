import test from 'node:test';
import assert from 'node:assert/strict';
import { annualSalaryEntry, buildManualSalaryMonths, salaryCalendar, salaryPeriod, salaryAmounts, EXTRA_PAY_GROSS } from '../src/manualSalary.js';

const row = (work_date, shift = '08-14') => ({ id: work_date, work_date, shift, specialty: 'CONDUCTOR 1a',
  worker_group: 'II', operation_type: 'ESTIBA', premium: 83, notes: '' });
const config = { holidays: [{ holiday_date: '2026-12-25' }] };

test('el primer jornal de enero queda separado de diciembre y de las pagas futuras', () => {
  const recorded = buildManualSalaryMonths(null, [row('2026-12-31'), row('2027-01-01')], config);
  const months = salaryCalendar(recorded, '2027-01', '2027-01');
  const january = months.find(m => m.key === '2027-01');
  assert.equal(january.items.length, 1);
  assert.equal(salaryPeriod(january.items, 'first').total, january.total);
  assert.equal(salaryPeriod(january.items, 'second').total, 0);
  const entries = months.filter(m => m.key.startsWith('2027-')).map(m => annualSalaryEntry(m, '2027-01-01'));
  const gross = entries.reduce((sum, e) => sum + e.gross, 0);
  assert.equal(gross, january.total);
  assert.equal(entries.reduce((sum, e) => sum + e.pending, 0), 2 * EXTRA_PAY_GROSS);
  assert.deepEqual(salaryAmounts(gross, 18, entries), salaryAmounts(january.total, 18));
});

test('enero sigue disponible al consultar diciembre antes del primer jornal', () => {
  const months = salaryCalendar([], '2027-01', '2026-12');
  assert.equal(months.find(m => m.key === '2027-01').total, 0);
  for (const [key, before, start] of [['2027-06','2027-05-31','2027-06-01'], ['2027-11','2027-11-15','2027-11-16']]) {
    const month = months.find(m => m.key === key);
    assert.equal(annualSalaryEntry(month, before).gross, 0);
    assert.equal(annualSalaryEntry(month, start).gross, EXTRA_PAY_GROSS);
  }
});

test('el calendario incompleto reconoce Año Nuevo y los dos turnos nocturnos', () => {
  const rate = (journal, settings = config) => buildManualSalaryMonths(null, [journal], settings)[0].items[0].payroll.rateKey;
  assert.equal(rate(row('2026-12-31','20-02')), 'LABORABLE_TO_FESTIVO');
  assert.equal(rate(row('2027-01-01')), 'FESTIVO');
  assert.equal(rate(row('2027-01-02','02-08')), 'FESTIVO_TO_LABORABLE');
  assert.equal(rate(row('2027-01-01'), { holidays: [{holiday_date:'2027-01-01', enabled:false}] }), 'LABORABLE');
});
