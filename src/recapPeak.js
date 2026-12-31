import { buildManualSalaryMonths, sharedPremiumRequest } from './manualSalary.js';
import { mergeNorayPilotSalary } from './norayPilot.js';

function identity(value) {
  return String(value || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/^CONDUCTOR DE ([12]) ?A$/, 'CONDUCTOR $1A');
}
function sharedKey(request) {
  const r = request;
  return [
    r.fecha,
    r.jornada.replace(/\D/g, ''),
    identity(r.puesto),
    r.parte ? 'P:' + r.parte : 'B:' + identity(r.buque),
  ].join('|');
}
export function peakScore(worker, config, shared) {
  const w = worker,
    manual = w.manual || [];
  const saved = mergeNorayPilotSalary({ payload: w.saved }, manual, w.pilot, { rows: w.mobile || [] });
  saved.payload.upcomingAssignments = w.upcoming || [];
  const months = buildManualSalaryMonths(
    saved,
    manual,
    config,
    w.premium || {},
    w.relay || {},
    w.remate || {},
    [],
    {},
    w.choices || {},
  );
  const owned = new Set();
  for (const period of w.saved.jornales?.history || []) {
    for (const row of period.rows || []) {
      const fecha = [period.year, period.month, row.dia].map((v) => String(v).padStart(2, '0')).join('-');
      const jornada = String(row.jornada || '').replace(/\D/g, '');
      owned.add(sharedKey({ fecha, jornada, puesto: row.especialidad, parte: row.parte, buque: row.buque }));
    }
  }
  let best = 0;
  for (const month of months) {
    if (!month.key.startsWith('2026-')) continue;
    for (const item of month.items) {
      const p = item.payroll;
      const r = p.primaPending && sharedPremiumRequest(item);
      const key = r && sharedKey(r);
      const extra = key && (item.source === 'manual' || owned.has(key)) ? Number(shared?.[key] || 0) : 0;
      best = Math.max(best, Math.round((p.total + (extra > 0 ? extra - (p.prima || 0) : 0)) * 100));
    }
  }
  return best;
}
