import { salaryAmounts } from './manualSalary.js';

export const start = Date.parse('2027-01-01T00:00:00+01:00');
export const monthNames =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');

function frequencies(values) {
  const counts = new Map();
  for (const raw of values) {
    const value = String(raw || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
    if (!value || /^(?:[-—]+|N\/A|SIN BUQUE|SIN DATOS|DESCONOCIDO)$/.test(value)) continue;
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
}

export function recapStats(months, rate) {
  const year = months.filter((m) => /^2026-(0[1-9]|1[0-2])$/.test(m.key));
  const items = year.flatMap((m) => m.items);
  const work = items.filter(
    (r) => !(r.isVacation || r.isTraining || r.isPaidLeave || r.isUnionLeave || r.isMonitorDay),
  );
  const best = work.reduce((winner, { payroll }) => {
    if (!(payroll.total > 0)) return winner;
    if (
      !winner ||
      payroll.total > winner.total ||
      (payroll.total === winner.total && payroll.date < winner.date)
    )
      return payroll;
    return winner;
  }, null);
  const counts = Array(12).fill(0);
  const days = new Map();
  let nights = 0,
    mornings = 0;
  for (const {
    payroll: { date, shift },
  } of work) {
    counts[Number(date.slice(5, 7)) - 1]++;
    if (!days.has(date)) days.set(date, new Set());
    if (shift) days.get(date).add(shift);
    if (shift === '02-08') nights++;
    if (['06-12', '08-14'].includes(shift)) mornings++;
  }
  const doubles = [...days.values()].filter((s) => s.size >= 2).length;
  let previous,
    streak = 0,
    longest = 0;
  for (const date of [...days.keys()].sort()) {
    const time = Date.parse(date);
    streak = time - previous === 86400000 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
    previous = time;
  }
  const ships = frequencies(work.map((r) => r.buque));
  const badges = [
    [nights >= 10, '🦉', 'Búho del puerto', nights + ' supers de 02 a 08 h'],
    [doubles >= 5, '💪', 'Imparable', doubles + ' días con varios turnos'],
    [ships.length >= 10, '🚢', 'Lobo de mar', ships.length + ' buques distintos'],
    [mornings >= 20, '🌅', 'Madrugador', mornings + ' turnos de mañana'],
    [longest >= 5, '🔥', 'En racha', longest + ' días consecutivos'],
    [counts.every(Boolean), '🏆', 'Todo el año', 'Jornales en los 12 meses'],
  ].filter(([earned]) => earned);
  if (!badges.length && work.length)
    badges.push([true, '⚓', 'Primer embarque', 'Tu primer jornal registrado en 2026']);
  const gross = year.reduce((sum, m) => sum + m.total, 0);
  return {
    best,
    counts,
    badges,
    gross,
    net: salaryAmounts(gross, rate, year).net,
    rate,
    extras: year.reduce((s, m) => s + (m.extraPay || 0), 0),
    premiums: year.reduce((s, m) => s + (m.premiums || 0), 0),
    pending: items.filter((r) => r.payroll.primaPending).length,
    populated: year.filter((m) => m.items.length).length,
    ship: ships[0],
    specialty: frequencies(work.map((r) => r.especialidad))[0],
    shift: frequencies(work.map((r) => r.payroll.shift))[0],
    count: work.length,
    days: days.size,
    vacations: items.filter((r) => r.isVacation).length,
    training: items.filter((r) => r.isTraining).length,
  };
}
