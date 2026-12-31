import { MONITOR_DAY_RATE, PAID_LEAVE_DAY_RATE, UNION_LEAVE_DAY_RATE, TRAINING_DAY_RATE, VACATION_DAY_RATE, enrichJornales, getSpecialtyKey, reconcileContinuousDoubleMeals, selectPortalJornales, selectPortalJornalesHistory } from './payroll.js';
import { unpackManualNotes } from './manualMetadata.js';
import { assignmentDateKey, assignmentShift } from './upcomingAssignments.js';

const pad = (value) => String(value).padStart(2, '0');
const monthName = (year, month) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
const money = (value) => Number(Number(value || 0).toFixed(2));
const monthNumbers = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [monthName(2026, index + 1).split(' ')[0], index + 1]));

export const EXTRA_PAY_GROSS = 2762.15;

export function parseExtraPayCents(input) {
  const value = input.trim();
  const grouped = /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(value);
  if (!grouped && !/^\d+(?:[.,]\d{1,2})?$/.test(value)) return null;
  const normalized = grouped ? value.replaceAll('.', '') : value;
  const cents = Math.round(Number(normalized.replace(',', '.')) * 100);
  return cents <= 2147483647 ? cents : null;
}

export function parseExtraPayRate(input) {
  const value = input.trim();
  if (!value) return null;
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(value)) return NaN;
  const rate = Number(value.replace(',', '.'));
  return rate <= 100 ? rate : NaN;
}

// Redondear la retención de cada paga por separado, como en su recibo.
export function salaryAmounts(gross, profileRate, extras = []) {
  const grossCents = Math.round(gross * 100);
  const tax = (cents, rate) => Math.round(cents * Math.round(rate * 100) / 10000);
  let regular = grossCents;
  let retained = 0;
  for (const { extraPay, extraIrpf } of extras) {
    const cents = Math.round((extraPay ?? 0) * 100);
    regular -= cents;
    retained += tax(cents, extraIrpf ?? profileRate);
  }
  retained += tax(regular, profileRate);
  return { withholding: retained / 100, net: (grossCents - retained) / 100 };
}

export function salaryCalendar(months, currentKey, selectedKey, preferences) {
  const available = [...months];
  for (const key of [currentKey, selectedKey]) {
    if (!available.some(month => month.key === key)) {
      const [year, month] = key.split('-').map(Number);
      available.push({ key, label: monthName(year, month), items: [], total: 0 });
    }
  }
  return withExtraPay(available, selectedKey, preferences);
}

export function annualSalaryEntry(month, asOf) {
  const extra = month?.extraPay || 0;
  const starts = month && month.key + (month?.extraPeriod === 'second' ? '-16' : '-01');
  const pending = starts && starts > asOf ? extra : 0;
  return { extraPay: extra - pending, pending, extraIrpf: month?.extraIrpf, gross: money((month?.total || 0) - pending) };
}

export function withExtraPay(months, selectedMonthKey, preferences = {}) {
  const byKey = new Map(months.map(month => [month.key, month]));
  const years = new Set([selectedMonthKey, ...byKey.keys(), ...Object.keys(preferences)].map(key => key.slice(0, 4)));
  for (const year of years) {
    for (const number of [6, 11]) {
      const key = `${year}-${pad(number)}`;
      const month = byKey.get(key) || { key, label: monthName(Number(year), number), items: [], premiums: 0 };
      // La clave histórica de la paga de Navidad se conserva para leer y guardar sus ajustes.
      const extraSettingsKey = number === 11 ? `${year}-12` : key;
      const extraPeriod = number === 11 ? 'second' : 'first';
      const preference = preferences[extraSettingsKey];
      const extraPay = preference ? preference.cents / 100 : EXTRA_PAY_GROSS;
      const includeExtraPay = preference?.included ?? true;
      const total = money((month.total || 0) - (month.extraPay || 0) + extraPay);
      byKey.set(key, { ...month, extraSettingsKey, extraPeriod, extraPay, includeExtraPay, extraIrpf: preference?.irpf ?? null, total });
    }
  }
  return [...byKey.values()].sort((a, b) => b.key.localeCompare(a.key));
}

export function salaryPeriod(items = [], period = 'month', extraPay = 0, includeExtraPay = true, extraPeriod = 'first') {
  const filtered = period === 'month' ? items : items.filter((item) => {
    const day = Number(item.payroll?.date?.slice(-2));
    return period === 'first' ? day <= 15 : day > 15;
  });
  const showExtra = period === 'month' || period === extraPeriod;
  const includedExtra = showExtra && (period === 'month' || includeExtraPay) ? extraPay : 0;
  return {
    showExtra,
    extraPay: includedExtra,
    items: filtered,
    total: money(filtered.reduce((sum, item) => sum + Number(item.payroll?.total || 0), includedExtra)),
    premiums: money(filtered.reduce((sum, item) => sum + Number(item.payroll?.prima || 0), 0))
  };
}

export function companyImage(company = '') {
  const value = String(company).toUpperCase();
  const base = `${import.meta.env?.BASE_URL || '/'}assets/empresas/`;
  if (/CSP/.test(value)) return `${base}csp.jpeg`;
  if (/APM|\bTCV\b|TERMINAL(?:ES)? DE CONTENEDORES DE VALENCIA/.test(value)) return `${base}apm.jpeg`;
  if (/MSC|MEDITERRANEAN/.test(value)) return `${base}msc.jpeg`;
  if (/VTEU|VALENCIA TERMINAL EUROPA|GRIMALDI/.test(value)) return `${base}vteu.jpeg`;
  if (/ERH|ERSHIP|EUROPEA DE HANDLING/.test(value)) return `${base}erh.png`;
  if (/BALE[AÀ]RIA/.test(value)) return `${base}balearia.png`;
  if (/TRASMED/.test(value)) return `${base}trasmed.png`;
  if (/SEVASA|CPE/.test(value)) return `${base}cpe.jpg`;
  return '';
}

export function manualPaidDayEntry(row) {
  const date = String(row?.work_date || '');
  const type = String(row?.concept_type || '').toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !['VA', 'FM', 'VP', 'RS', 'MO'].includes(type)) return null;
  const isVacation = type === 'VA';
  const isTraining = type === 'FM';
  const isPaidLeave = type === 'VP';
  const isUnionLeave = type === 'RS';
  const isMonitorDay = type === 'MO';
  const label = isVacation ? 'VACACIONES' : isTraining ? 'FORMACIÓN' : isPaidLeave ? 'PERMISO RETRIBUIDO' : isUnionLeave ? 'REPRESENTACIÓN SINDICAL' : 'MONITOR';
  const amount = isVacation ? VACATION_DAY_RATE : isTraining ? TRAINING_DAY_RATE : isPaidLeave ? PAID_LEAVE_DAY_RATE : isUnionLeave ? UNION_LEAVE_DAY_RATE : MONITOR_DAY_RATE;
  return {
    id: row.id, source: 'manual_paid_day', jornal: `${type}-${date}`, dia: date.slice(-2),
    tipo: type, jornada: label,
    especialidad: label,
    operacion: `Día de ${label.toLowerCase()}`,
    isVacation, isTraining, isPaidLeave, isUnionLeave, isMonitorDay,
    payroll: { conceptType: isVacation ? 'VACATION' : isTraining ? 'TRAINING' : isPaidLeave ? 'PAID_LEAVE' : isUnionLeave ? 'UNION_LEAVE' : 'MONITOR', date, shift: type,
      group: '', operationType: label, rateKey: type,
      base: amount, complement: 0, prima: null, primaPending: false,
      relayHourEligible: false, relayHour: 0, total: amount }
  };
}

export function sharedPremiumRequest(item) {
  if (item?.payroll?.singleOperation) return null;
  if (!item?.payroll?.date || !item?.payroll?.shift || item.isVacation || item.isTraining || item.isPaidLeave || item.isUnionLeave || item.isMonitorDay) return null;
  const key = item.source === 'manual' ? `manual:${item.id}` : item.payroll.manualPremiumKey;
  if (!key) return null;
  const parte = item.source === 'manual' ? item.manualPart : item.parte;
  const vessel = String(item.buque || '').trim();
  if (!/^\d{1,12}$/.test(String(parte || '')) && !vessel) return null;
  return { key, fecha: item.payroll.date, jornada: item.payroll.shift,
    puesto: item.especialidad, parte: /^\d{1,12}$/.test(String(parte || '')) ? String(parte) : '',
    buque: vessel, empresa: String(item.empresa || '').trim() };
}

function applySharedPremium(item, sharedPremiums) {
  const request = sharedPremiumRequest(item);
  const shared = Number(sharedPremiums?.[request?.key]);
  if (!request || !Number.isFinite(shared) || shared <= 0 || !item.payroll.primaPending) return item;
  const previous = Number(item.payroll.prima || 0);
  return { ...item, payroll: { ...item.payroll, prima: shared, primaPending: false,
    primaSource: 'shared', total: money(item.payroll.total - previous + shared) } };
}

export function buildManualSalaryMonths(snapshot, manualRows = [], payrollConfig = null, manualPremiums = {}, relayHours = {}, remateHours = {}, manualPaidDays = [], sharedPremiums = {}, receptionChoices = {}) {
  const payload = snapshot?.payload || {};
  const upcomingRows = Array.isArray(payload.upcomingAssignments) ? payload.upcomingAssignments : [];
  const norayPremiumsBySlot = payload.norayPremiumsBySlot || {};
  const norayJournalSlots = new Set(payload.norayJournalSlots || []);
  const historic = selectPortalJornalesHistory(payload.jornales, payload.primas);
  const current = selectPortalJornales(payload.jornales, payload.primas);
  const currentLabel = payload.jornales?.monthLabel || payload.primas?.monthLabel || '';
  const manuallyPaid = manualPaidDays.map(manualPaidDayEntry).filter(Boolean);
  const months = new Map();

  for (const period of historic) {
    const year = Number(period.year);
    const month = Number(period.month);
    if (!year || !month || !Array.isArray(period.rows)) continue;
    months.set(`${year}-${pad(month)}`, { year, month, monthLabel: period.monthLabel || monthName(year, month), rows: period.rows });
  }
  const currentMatch = String(currentLabel).match(/(\d{1,2})\s*\/\s*(\d{4})/);
  const monthMatch = String(currentLabel).toLocaleLowerCase('es').match(/([a-záéíóúñ]+)\s+de\s+(\d{4})/);
  const currentDate = currentMatch
    ? new Date(Number(currentMatch[2]), Number(currentMatch[1]) - 1, 1)
    : monthMatch && monthNumbers[monthMatch[1]] ? new Date(Number(monthMatch[2]), monthNumbers[monthMatch[1]] - 1, 1) : null;
  if (current.length && currentDate && !Number.isNaN(currentDate.getTime())) {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth() + 1;
    months.set(`${year}-${pad(month)}`, { year, month, monthLabel: currentLabel, rows: current });
  }

  // The upcoming-contracts reading can contain a new month before the salary
  // history reader reaches it. Show those contracted jornales in Sueldómetro.
  const manualSlots = new Set(manualRows.map((row) => `${row.work_date}|${assignmentShift(row.shift)}`));
  for (const assignment of upcomingRows) {
    const date = assignmentDateKey(assignment.fecha);
    const shift = assignmentShift(assignment.jornada);
    if (!date || !shift || !/^\d{1,12}$/.test(String(assignment.parte || '')) || !assignment.especialidad) continue;
    const key = date.slice(0, 7);
    const [year, month] = key.split('-').map(Number);
    if (!months.has(key)) months.set(key, { year, month, monthLabel: monthName(year, month), rows: [] });
    const period = months.get(key);
    const slot = `${date}|${shift}`;
    if (manualSlots.has(slot) || norayJournalSlots.has(slot)
      || period.rows.some((row) => Number(row.dia) === Number(date.slice(-2)) && assignmentShift(row.jornada) === shift)) continue;
    period.rows = [...period.rows, { dia: date.slice(-2), jornada: shift, tipo: assignment.tipo || 'TUR',
      especialidad: assignment.especialidad, operacion: assignment.operacion || 'ESTIBA',
      parte: String(assignment.parte), empresa: assignment.empresa || '', buque: assignment.buque || '',
      produccion: '', upcomingAssignment: true }];
  }

  for (const row of manualRows) {
    const match = String(row.work_date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) continue;
    const [, yearText, monthText] = match;
    const key = `${yearText}-${monthText}`;
    if (!months.has(key)) months.set(key, { year: Number(yearText), month: Number(monthText), monthLabel: monthName(Number(yearText), Number(monthText)), rows: [] });
  }
  for (const entry of manuallyPaid) {
    const key = entry.payroll.date.slice(0, 7);
    if (!months.has(key)) {
      const [year, month] = key.split('-').map(Number);
      months.set(key, { year, month, monthLabel: monthName(year, month), rows: [] });
    }
  }

  return [...months.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([key, period]) => {
    const savedPremiumRows = (payload.primas?.history || []).find((item) => Number(item.year) === period.year && Number(item.month) === period.month)?.rows
      || (String(payload.primas?.monthLabel || '').toLowerCase() === String(period.monthLabel).toLowerCase() ? payload.primas?.rows || [] : []);
    const historicItems = enrichJornales(period.rows, savedPremiumRows, period.monthLabel, payrollConfig, relayHours, remateHours, manualPremiums, receptionChoices)
      .map((item) => {
        // A later Noray import can replace the manual row for the same slot.
        // Preserve the user's typed RTT/containera premium through that replacement.
        if (item.payroll.singleOperation && item.payroll.manualPrima == null
          && norayJournalSlots.has(`${item.payroll.date}|${item.payroll.shift}`)) {
          const manual = manualRows.find((row) => row.work_date === item.payroll.date
            && row.shift === item.payroll.shift && getSpecialtyKey(row.specialty) === getSpecialtyKey(item.especialidad));
          const known = manual && unpackManualNotes(manual.notes).premiumKnown;
          if (manual && (known === true || (known == null && Number(manual.premium) > 0))) {
            const premium = money(manual.premium);
            return { ...item, source: 'historico', payroll: { ...item.payroll, prima: premium,
              manualPrima: premium, primaSource: 'manual', primaPending: false,
              total: money(item.payroll.total + premium) } };
          }
        }
        const synced = norayPremiumsBySlot[`${item.payroll.date}|${item.payroll.shift}`];
        if (!item.payroll.singleOperation && synced && Number(synced.amount) > 0) {
          const premium = money(Number(synced.amount));
          return { ...item, source: 'historico', payroll: { ...item.payroll, prima: premium,
            manualPrima: null, primaSource: 'portal', primaPending: false,
            total: money(item.payroll.total - (item.payroll.prima || 0) + premium) } };
        }
        const saved = manualPremiums[item.payroll.manualPremiumKey];
        const amount = Number(saved?.amount);
        if (saved == null || !Number.isFinite(amount) || item.payroll.manualPrima != null) return { ...item, source: 'historico' };
        const premium = money(amount);
        return { ...item, source: 'historico', payroll: { ...item.payroll, prima: premium,
          manualPrima: premium, primaSource: 'manual', primaPending: false,
          total: money(item.payroll.total - (item.payroll.prima || 0) + premium) } };
      });
    const newItems = manualRows.filter((row) => String(row.work_date).startsWith(key)
      && !norayJournalSlots.has(`${row.work_date}|${row.shift}`)).map((row) => {
      const details = unpackManualNotes(row.notes);
      const matchingPart = /^\d{1,12}$/.test(details.part) ? upcomingRows.find((part) =>
        String(part.fecha) === String(row.work_date)
        && String(part.parte) === details.part
        && String(part.jornada) === String(row.shift)) : null;
      const savedCompany = row.company || details.company || '';
      const raw = { dia: Number(row.work_date.slice(-2)), jornada: row.shift, tipo: details.portalType || 'MAN', especialidad: row.specialty,
        payrollGroup: row.worker_group, operacion: row.operation_type === 'RECEPCION_ENTREGA' ? 'RECEPCION Y ENTREGA' : 'ESTIBA',
        parte: details.part || `MANUAL-${row.id}`, empresa: savedCompany || matchingPart?.empresa || '', buque: row.vessel || details.vessel, produccion: '' };
      const calculated = enrichJornales([raw], [], period.monthLabel, payrollConfig, relayHours, remateHours, {}, receptionChoices)[0];
      const premiumKnown = details.premiumKnown === true
        || (details.premiumKnown == null && Number(row.premium) > 0)
        || (row.operation_type === 'RECEPCION_ENTREGA' && !calculated.payroll.singleOperation);
      const importedPremium = norayPremiumsBySlot[`${row.work_date}|${String(row.shift).replace(/(\d{2})(\d{2})$/, '$1-$2')}`];
      const importedAmount = Number(importedPremium?.amount);
      const hasImportedPremium = !calculated.payroll.singleOperation && importedPremium && Number.isFinite(importedAmount) && importedAmount > 0;
      const premium = hasImportedPremium ? money(importedAmount) : premiumKnown ? money(row.premium) : null;
      const operationLabel = details.operation || (row.operation_type === 'RECEPCION_ENTREGA' ? 'RECEPCION / ENTREGA'
        : /^CONDUCTOR\s+2(?:a|ª)$/i.test(String(row.specialty || '').trim()) ? 'RO-RO (Vehículos)' : 'CONT. C/SPREADER AUT');
      return { ...calculated, operacion: operationLabel, id: row.id, manualPart: details.part, notes: details.notes,
        companyNeedsSaving: !savedCompany, source: 'manual', payroll: {
        ...calculated.payroll, prima: premium, manualPrima: premiumKnown && !hasImportedPremium ? premium : null,
        primaSource: hasImportedPremium ? 'portal' : premiumKnown ? 'manual' : 'pending',
        primaPending: !premiumKnown && !hasImportedPremium,
        total: money(calculated.payroll.total + (premium || 0))
      } };
    });
    const paidByDate = new Map();
    for (const item of manuallyPaid.filter((entry) => entry.payroll.date.startsWith(`${key}-`))) paidByDate.set(item.payroll.date, item);
    const items = reconcileContinuousDoubleMeals([...historicItems, ...newItems, ...paidByDate.values()].map((item) => applySharedPremium(item, sharedPremiums)))
      .sort((a, b) => b.payroll.date.localeCompare(a.payroll.date) || b.payroll.shift.localeCompare(a.payroll.shift));
    return { key, label: period.monthLabel, items, total: money(items.reduce((sum, item) => sum + item.payroll.total, 0)),
      premiums: money(items.reduce((sum, item) => sum + (item.payroll.prima || 0), 0)) };
  });
}
