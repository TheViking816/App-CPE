import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, ChevronDown, Gift, RotateCcw, Pencil, Percent, ReceiptText, RefreshCw, Save, WalletCards } from 'lucide-react';
import { annualSalaryEntry, EXTRA_PAY_GROSS, parseExtraPayCents, parseExtraPayRate, salaryAmounts, salaryPeriod } from './manualSalary.js';
import { formatEuro } from './payroll.js';
import { closedMonthlyAverage } from './closedMonthlyAverage.js';

const shortMonths = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const periodNames = { first: '1ª quincena', second: '2ª quincena', month: 'Mes completo' };
const titleCase = (value) => value ? value.charAt(0).toLocaleUpperCase('es-ES') + value.slice(1) : '';
const shortMonthLabel = (item) => {
  const month = Number(item.key?.slice(5, 7));
  const year = item.key?.slice(2, 4);
  return month >= 1 && month <= 12 && year ? `${titleCase(shortMonths[month - 1].toLocaleLowerCase('es-ES'))} ${year}` : titleCase(item.label);
};

const extraPayName = month => month.key.endsWith('-11') ? 'Paga extra de diciembre' : 'Paga extra de junio';

function ExtraPayEditor({ month, irpf, onSave, onClose }) {
  const dialog = useRef(null);
  const decimal = amount => amount.toFixed(2).replace('.', ',');
  const [gross, setGross] = useState(() => decimal(month.extraPay));
  const [rateInput, setRateInput] = useState(() => month.extraIrpf == null ? '' : decimal(month.extraIrpf));
  const rate = parseExtraPayRate(rateInput);
  const cents = parseExtraPayCents(gross);
  const preview = cents !== null && !Number.isNaN(rate) ? salaryAmounts(cents / 100, rate ?? irpf) : null;
  const [included, setIncluded] = useState(month.includeExtraPay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (Number.isNaN(rate)) return setError('Introduce un IRPF entre 0 y 100 con un máximo de dos decimales.');
    if (cents === null) return setError('Introduce un importe válido con un máximo de dos decimales.');
    setSaving(true);
    setError('');
    try {
      await onSave(month.extraSettingsKey, cents, included, rate);
      onClose();
    } catch {
      setError('No se pudo guardar la paga. Vuelve a intentarlo.');
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="portal-links-notice extra-pay-editor" aria-labelledby="extra-pay-heading"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="extra-pay-header">
      <div className="extra-pay-title">
        <span className="extra-icon"><Gift size={21} /></span>
        <h2 id="extra-pay-heading"><small>Sueldómetro · {month.key.slice(0, 4)}</small>{extraPayName(month)}</h2>
      </div>
      <output className="extra-tax-preview">
        <span>Neto de la paga<strong>{preview ? formatEuro(preview.net) : '—'}</strong></span>
        <span>Retención<strong>{preview ? formatEuro(preview.withholding) : '—'}</strong></span>
      </output>
    </div>
    <form onSubmit={submit}>
      <fieldset disabled={saving}>
        <label>Importe bruto
          <span className="extra-input"><input inputMode="decimal" value={gross} onChange={event => setGross(event.target.value)} />
            <span>€</span></span>
        </label>
        <button type="button" className="restore-extra" onClick={() => setGross(decimal(EXTRA_PAY_GROSS))}>
          <RotateCcw size={14} /> Usar importe de tabla · {formatEuro(EXTRA_PAY_GROSS)}
        </button>
        <label>IRPF solo de esta paga
          <span className="extra-input"><input inputMode="decimal" value={rateInput} placeholder={`General · ${decimal(irpf)}`}
            onChange={event => setRateInput(event.target.value)} />
            <span>%</span></span>
        </label>
        <p>Déjalo vacío para usar el IRPF general ({decimal(irpf)} %).</p>
        <label className="extra-toggle">
          <span>Incluir en la {periodNames[month.extraPeriod]}<small>Siempre cuenta en el mes y el año.</small></span>
          <input type="checkbox" role="switch" checked={included} onChange={event => setIncluded(event.target.checked)} />
        </label>
        {error && <p role="alert">{error}</p>}
        <div><button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit">{saving ? 'Guardando…' : 'Guardar'}</button></div>
      </fieldset>
    </form>
  </dialog>;
}

export function ManualSalaryDashboard({ onSaveExtraPay, months, asOf, chosen, period, onPeriodChange, onMonthChange, onRefresh, irpf, onIrpfChange, onIrpfSave, busy, onImport, onAdd, onAddPaidDay, portalAction, children }) {
  const [editingExtra, setEditingExtra] = useState(false);
  const [annualExpanded, setAnnualExpanded] = useState(false);
  const [jornalesExpanded, setJornalesExpanded] = useState(true);
  const year = Number(chosen?.key?.slice(0, 4)) || new Date().getFullYear();
  const annual = useMemo(() => {
    const byMonth = new Map(months.filter((item) => Number(item.key.slice(0, 4)) === year).map((item) => [Number(item.key.slice(5, 7)), item]));
    const entries = Array.from({ length: 12 }, (_, index) => {
      const item = byMonth.get(index + 1);
      return { number: index + 1, count: item?.items?.filter((row) => !row.isVacation && !row.isTraining && !row.isPaidLeave && !row.isUnionLeave && !row.isMonitorDay).length || 0, vacationDays: item?.items?.filter((row) => row.isVacation).length || 0, trainingDays: item?.items?.filter((row) => row.isTraining).length || 0, paidLeaveDays: item?.items?.filter((row) => row.isPaidLeave).length || 0, unionDays: item?.items?.filter((row) => row.isUnionLeave).length || 0, monitorDays: item?.items?.filter((row) => row.isMonitorDay).length || 0, ...annualSalaryEntry(item, asOf) };
    });
    return {
      entries,
      count: entries.reduce((sum, entry) => sum + entry.count, 0),
      vacationDays: entries.reduce((sum, entry) => sum + entry.vacationDays, 0),
      trainingDays: entries.reduce((sum, entry) => sum + entry.trainingDays, 0),
      paidLeaveDays: entries.reduce((sum, entry) => sum + entry.paidLeaveDays, 0), unionDays: entries.reduce((sum, entry) => sum + entry.unionDays, 0), monitorDays: entries.reduce((sum, entry) => sum + entry.monitorDays, 0),
      pending: entries.reduce((sum, entry) => sum + entry.pending, 0),
      extras: entries.reduce((sum, entry) => sum + entry.extraPay, 0),
      total: entries.reduce((sum, entry) => sum + entry.gross, 0),
      monthlyAverage: closedMonthlyAverage(entries, year)
    };
  }, [months, year, asOf]);
  const first = salaryPeriod(chosen?.items, 'first', chosen?.extraPay, chosen?.includeExtraPay, chosen?.extraPeriod);
  const second = salaryPeriod(chosen?.items, 'second', chosen?.extraPay, chosen?.includeExtraPay, chosen?.extraPeriod);
  const selected = salaryPeriod(chosen?.items, period, chosen?.extraPay, chosen?.includeExtraPay, chosen?.extraPeriod);
  const selectedWorkDays = selected.items.filter((item) => !item.isVacation && !item.isTraining && !item.isPaidLeave && !item.isUnionLeave && !item.isMonitorDay).length;
  const selectedVacationDays = selected.items.filter((item) => item.isVacation).length;
  const selectedTrainingDays = selected.items.filter((item) => item.isTraining).length;
  const selectedPaidLeaveDays = selected.items.filter((item) => item.isPaidLeave).length;
  const selectedUnionDays = selected.items.filter((item) => item.isUnionLeave).length;
  const selectedMonitorDays = selected.items.filter((item) => item.isMonitorDay).length;
  const selectedCountLabel = `${selectedWorkDays} ${selectedWorkDays === 1 ? 'jornal' : 'jornales'}${selectedVacationDays ? ` + ${selectedVacationDays} VA` : ''}${selectedTrainingDays ? ` + ${selectedTrainingDays} FM` : ''}${selectedPaidLeaveDays ? ` + ${selectedPaidLeaveDays} VP` : ''}${selectedUnionDays ? ` + ${selectedUnionDays} RS` : ''}${selectedMonitorDays ? ` + ${selectedMonitorDays} MO` : ''}`;
  const { withholding, net } = salaryAmounts(selected.total, irpf, [
    { extraPay: selected.extraPay, extraIrpf: chosen.extraIrpf }
  ]);
  const extraRate = chosen.extraIrpf ?? irpf;
  const extraNet = salaryAmounts(chosen.extraPay ?? 0, extraRate).net;
  const annualNet = salaryAmounts(annual.total, irpf, annual.entries).net;
  const maxCount = Math.max(1, ...annual.entries.map((entry) => entry.count));

  return <>
    <section className="visual-page-heading salary-page-heading"><div><span>JORNALES Y SALARIO</span><h1>Sueldómetro</h1></div>{portalAction}</section>
    <div className="visual-toolbar visual-toolbar-actions-only"><div><select aria-label="Mes del historial" value={chosen?.key || ''} onChange={(event) => onMonthChange(event.target.value)}>{months.map((item) => <option key={item.key} value={item.key}>{shortMonthLabel(item)}</option>)}</select><button type="button" onClick={onRefresh} disabled={busy} title="Actualizar historial" aria-label="Actualizar historial"><RefreshCw size={17} /></button><button type="button" className="visual-add-paid" onClick={onAddPaidDay}>+ Añadir día</button><button type="button" className="visual-add" onClick={onAdd}>+ Añadir jornal</button><button type="button" className="visual-import" onClick={onImport}>Importar jornales</button></div></div>
    <section className="visual-salary-card" aria-label="Extracto salarial">
      <div className="visual-salary-hero">
        <div className="visual-hero-heading"><div className="visual-hero-title"><span className="visual-hero-icon"><WalletCards size={25} /></span><div><small>Extracto salarial</small><strong>{titleCase(chosen?.label || new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(new Date()))}</strong></div></div><span className="visual-period-label">{periodNames[period]}</span></div>
        <div className="visual-hero-main"><div><span>Neto estimado</span><strong>{formatEuro(net)}</strong><small>{selectedCountLabel} · IRPF general {irpf}%</small></div><div className="visual-irpf-ring" style={{ '--salary-progress': `${Math.max(0, Math.min(100, 100 - irpf)) * 3.6}deg` }}><span>{irpf}%</span><small>General</small></div></div>
        <div className="visual-hero-metrics"><div><span><ReceiptText size={17} /> Bruto</span><strong>{formatEuro(selected.total)}</strong></div><div><span><Percent size={17} /> Retención</span><strong>-{formatEuro(withholding)}</strong></div></div>
      </div>
      <div className="visual-period-tabs" role="group" aria-label="Ver salario por periodo">{[['first', first.total], ['second', second.total], ['month', chosen.total]].map(([key, amount]) => <button key={key} className={period === key ? 'is-active' : ''} type="button" aria-pressed={period === key} onClick={() => onPeriodChange(key)}><span>{periodNames[key]}</span><strong>{formatEuro(amount)}</strong></button>)}</div>
      {chosen?.extraPay != null && selected.showExtra && (
        <button type="button" className="visual-extra-pay" onClick={() => setEditingExtra(true)}>
          <span className="extra-pay-title">
            <span className="extra-icon"><Gift size={20} /></span>
            <span><strong>{extraPayName(chosen)}</strong>
              <small>{chosen.includeExtraPay ? `Incluida en la ${periodNames[chosen.extraPeriod]}` : 'Solo en el mes y el año'}</small>
            </span>
            <span className="extra-edit"><Pencil size={14} /> Editar</span>
          </span>
          <span className="extra-breakdown">
            <span>Bruto<strong>{formatEuro(chosen.extraPay)}</strong></span>
            <span>IRPF<strong>{String(extraRate).replace('.', ',')} %</strong></span>
            <span>Neto<strong>{formatEuro(extraNet)}</strong></span>
          </span>
        </button>
      )}
      {editingExtra && <ExtraPayEditor irpf={irpf} month={chosen} onSave={onSaveExtraPay} onClose={() => setEditingExtra(false)} />}
      <section className={`visual-annual${annualExpanded ? ' is-open' : ''}`}><button className="visual-accordion-button" type="button" onClick={() => setAnnualExpanded((value) => !value)} aria-expanded={annualExpanded}><span className="visual-annual-title"><CalendarRange size={25} /><span><small>Resumen anual</small><strong>{year}</strong></span></span><span className="visual-annual-total"><strong>{annual.count} {annual.count === 1 ? 'jornal' : 'jornales'}{annual.vacationDays ? ` + ${annual.vacationDays} VA` : ''}{annual.trainingDays ? ` + ${annual.trainingDays} FM` : ''}{annual.paidLeaveDays ? ` + ${annual.paidLeaveDays} VP` : ''}{annual.unionDays ? ` + ${annual.unionDays} RS` : ''}{annual.monitorDays ? ` + ${annual.monitorDays} MO` : ''}</strong><small>{formatEuro(annual.total)} bruto</small></span><ChevronDown size={21} /></button>
        {annualExpanded && <div className="visual-annual-content"><div className="visual-annual-kpis"><div><span>Número de jornales</span><strong>{annual.count}</strong></div>{annual.vacationDays > 0 && <div><span>Días de vacaciones</span><strong>{annual.vacationDays}</strong></div>}{annual.trainingDays > 0 && <div><span>Días de formación</span><strong>{annual.trainingDays}</strong></div>}{annual.paidLeaveDays > 0 && <div><span>Días de permiso retribuido</span><strong>{annual.paidLeaveDays}</strong></div>}{annual.unionDays > 0 && <div><span>Días de representación sindical</span><strong>{annual.unionDays}</strong></div>}{annual.monitorDays > 0 && <div><span>Días de monitor</span><strong>{annual.monitorDays}</strong></div>}<div><span>Pagas extras incluidas</span><strong>{formatEuro(annual.extras)}</strong></div><div><span>Bruto acumulado</span><strong>{formatEuro(annual.total)}</strong></div><div><span>Media mensual</span><strong>{formatEuro(annual.monthlyAverage.amount)}</strong><small>{annual.monthlyAverage.months ? `Media de ${annual.monthlyAverage.months} ${annual.monthlyAverage.months === 1 ? 'mes cerrado' : 'meses cerrados'}` : 'Sin meses cerrados con ingresos'}</small></div><div><span>Neto acumulado</span><strong>{formatEuro(annualNet)}</strong></div>{annual.pending > 0 && <><div><span>Extras previstas</span><strong>{formatEuro(annual.pending)}</strong></div><div><span>Bruto con extras previstas</span><strong>{formatEuro(annual.total + annual.pending)}</strong></div></>}</div><div className="visual-annual-chart" aria-label="Jornales por mes">{annual.entries.map((entry) => <button key={entry.number} type="button" onClick={() => onMonthChange(`${year}-${String(entry.number).padStart(2, '0')}`)} title={`${shortMonths[entry.number - 1]}: ${entry.count} jornales`} aria-label={`Ver ${shortMonths[entry.number - 1]}, ${entry.count} jornales`}><span>{entry.count || ''}</span><i style={{ height: `${Math.max(entry.count ? 12 : 2, entry.count / maxCount * 72)}px` }} /><small>{shortMonths[entry.number - 1]}</small></button>)}</div></div>}
      </section>
      <section className="visual-irpf"><strong>Ajuste de IRPF</strong><span><input aria-label="Porcentaje de IRPF" type="number" min="0" max="60" step="0.01" value={irpf} onChange={(event) => onIrpfChange(Number(event.target.value))} /><b>%</b></span><button type="button" onClick={onIrpfSave} disabled={busy} aria-label="Guardar IRPF"><Save size={18} /></button></section>
      <section className="visual-journals"><button className="visual-journal-heading" type="button" onClick={() => setJornalesExpanded((value) => !value)} aria-expanded={jornalesExpanded}><span><ReceiptText size={20} /> Desglose de jornales</span><small>{selectedCountLabel} <ChevronDown size={18} /></small></button>{jornalesExpanded && <div className="visual-journal-content">{children}</div>}</section>
    </section>
  </>;
}
