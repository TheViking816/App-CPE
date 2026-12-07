import { useMemo, useRef, useState } from "react";
import { madridTodayKey } from "./exchangeDeadline.js";
import { dateRangeKeys } from "./vacationExchange.js";
import { availableRestMonths, companyRestYears, parseRestGroup, portCalendarHoliday } from "./companyRestCalendar.js";
import { calendarDayMarks } from "./personalRestCalendar.js";

const LABELS = { swap: "Intercambio", give: "Cesión", want: "Busco descanso" };
const dayKey = (year, month, day) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
const shortMonth = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const monthName = (year, month) => new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));

export default function ExchangeBoardCalendar({ offers = [], selectedDate = "", onSelectDate, vacation = false, restGroup = "", overrides = [], paidDays = [], holidays = [], jornales = {}, officialDays = {}, restHeader = null, onEditDate }) {
  const todayKey = madridTodayKey();
  const [visibleMonth, setVisibleMonth] = useState(() => todayKey.slice(0, 7));
  const swipeStart = useRef(null);
  const group = parseRestGroup(restGroup);
  const [selectedYear, selectedMonth] = visibleMonth.split("-").map(Number);
  const months = [[selectedYear, selectedMonth]];
  const restYears = companyRestYears.includes(selectedYear) ? companyRestYears : [...companyRestYears, selectedYear];
  const holidayDates = useMemo(() => new Set(holidays), [holidays]);
  const entries = useMemo(() => {
    const byDay = new Map();
    for (const offer of offers) {
      const dates = vacation
        ? [...dateRangeKeys(offer.offeredStart, offer.offeredEnd).map((date) => [date, "offered"]), ...dateRangeKeys(offer.wantedStart, offer.wantedEnd).map((date) => [date, "wanted"])]
        : [[offer.offeredDate, offer.kind], [offer.wantedDate, offer.kind]];
      for (const [date, kind] of dates) {
        if (!date) continue;
        const rows = byDay.get(date) || [];
        if (!rows.some((row) => row.id === offer.id && row.kind === kind)) rows.push({ id: offer.id, kind });
        byDay.set(date, rows);
      }
    }
    return byDay;
  }, [offers, vacation]);
  const changeMonth = (offset) => {
    const date = new Date(selectedYear, selectedMonth - 1 + offset, 1);
    if (!vacation && date.getFullYear() !== selectedYear && !availableRestMonths(date.getFullYear()).length) return;
    setVisibleMonth(dayKey(date.getFullYear(), date.getMonth() + 1, 1).slice(0, 7));
  };
  const onTouchStart = (event) => {
    if (event.touches.length !== 1) { swipeStart.current = null; return; }
    const touch = event.touches[0];
    swipeStart.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      event.preventDefault();
      changeMonth(dx < 0 ? 1 : -1);
    }
  };
  const restCalendarAvailable = !vacation && availableRestMonths(selectedYear).includes(selectedMonth);
  return <section className="exchange-board-calendar" aria-label={`Calendario de ofertas de ${vacation ? "vacaciones" : "descansos"}`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={() => { swipeStart.current = null; }}>
    {!vacation && restHeader?.year === selectedYear && restHeader?.monthNumber === selectedMonth && <div className="noray-pilot-rest-header">
      <span><strong>Grupos descanso:</strong> {restHeader.groupVacation} / {restHeader.groupWeekly}</span>
      <span><strong>FS:</strong> {restHeader.fsMonth?.used}/{restHeader.fsMonth?.max} mes | {restHeader.fsYear?.used}/{restHeader.fsYear?.max} año</span>
      <span><strong>{restHeader.month?.name}:</strong> min {restHeader.month?.min} / max {restHeader.month?.max} ({restHeader.month?.current})</span>
    </div>}
    <header className={vacation ? undefined : "exchange-rest-calendar-header"}><div><small>{vacation ? "Tablón de ofertas" : group ? `Descansos del grupo ${group.label} · Ofertas` : "Descansos y ofertas"}</small>
      <h3>{monthName(selectedYear, selectedMonth)}</h3></div>
      {vacation ? (
        <div><button type="button" aria-label="Mes anterior" onClick={() => changeMonth(-1)}>‹</button><button type="button" aria-label="Mes siguiente" onClick={() => changeMonth(1)}>›</button></div>
      ) : (
        <select className="exchange-rest-month-select" aria-label="Mes del calendario de descansos" value={visibleMonth} onChange={(event) => setVisibleMonth(event.target.value)}>
          {restYears.map((year) => (
            <optgroup key={year} label={String(year)}>
              {(availableRestMonths(year).length ? availableRestMonths(year) : [selectedMonth]).map((month) => (
                <option key={month} value={dayKey(year, month, 1).slice(0, 7)}>{shortMonth[month - 1]} {year}</option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </header>
    {!vacation && !group && <p className="exchange-rest-group-notice">Elige tu grupo de descansos en <a href="#/perfil">Mis datos</a> para ver tus descansos de todo el año.</p>}
    {!vacation && group && !restCalendarAvailable && <p className="exchange-rest-group-notice">El calendario laboral de este año aún no está disponible. Consulta tus descansos en el portal oficial.</p>}
    <div className="exchange-board-legend">{Object.entries(vacation ? { offered: "Ofrece vacaciones", wanted: "Busca vacaciones" } : LABELS).map(([kind, label]) => <span key={kind} className={`is-${kind}`}>{label}</span>)}{vacation && <><span className="is-personal-vacation">Mis vacaciones · VA</span><span className="is-personal-training">Mi formación · FM</span><span className="is-paid-leave">Permiso retribuido · VP</span></>}</div>
    {!vacation && <div className="exchange-rest-legend" aria-label="Colores del calendario personal">
      <span className="is-rest-day">DS</span><span className="is-public-holiday">Festivo / domingo</span><span className="is-holiday">Festivo inhábil</span>
      <span className="is-limited-activity">TL · Solo 02–08 y 20–02</span>
      <span className="is-chosen-holiday">FS</span><span className="is-training">FM</span><span className="is-vacation">VA</span><span className="is-paid-leave">VP</span>
    </div>}
    <div className={`exchange-board-months${vacation ? " is-single" : ""}`}>
      {months.map(([year, month]) => {
        const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
        const count = new Date(year, month, 0).getDate();
        return <div className="exchange-board-month" key={`${year}-${month}`}>
          {months.length > 1 && <h4>{monthName(year, month)}</h4>}
          <div className="exchange-board-grid">{["L", "M", "X", "J", "V", "S", "D"].map((label, index) => <strong key={index} className="weekday">{label}</strong>)}
            {Array.from({ length: firstWeekday }, (_, index) => <span className="blank" key={`blank-${index}`} />)}
            {Array.from({ length: count }, (_, index) => {
              const date = dayKey(year, month, index + 1);
              const holiday = vacation ? "" : portCalendarHoliday(date, holidayDates);
              const dayOffers = entries.get(date) || [];
              const marks = calendarDayMarks(date, vacation, group, overrides, paidDays, officialDays);
              const restType = marks[0]?.type || "";
              const limitedActivity = holiday === "limited" && restType !== "holiday";
              const sunday = !vacation && new Date(year, month - 1, index + 1).getDay() === 0;
              const holidayLabel = restType === "holiday" ? "festivo inhábil"
                : limitedActivity ? "actividad limitada a los turnos 02–08 y 20–02"
                : holiday ? "festivo" : sunday ? "domingo" : "";
              const restLabel = marks.map((mark) => mark.label).join(" y ");
              const dayJornales = vacation ? [] : jornales[date] || [];
              return <button type="button" key={date} className={`${dayOffers.length ? "has-offers" : ""}${date === todayKey ? " is-today" : ""}${selectedDate === date ? " is-selected" : ""}${restType ? ` is-${restType}` : ""}`}
                onClick={() => dayOffers.length || !onEditDate ? onSelectDate(date) : onEditDate(date)}
                aria-label={`${index + 1} de ${monthName(year, month)}${date === todayKey ? ", hoy" : ""}${holidayLabel ? `, ${holidayLabel}` : ""}${restLabel ? `, ${restLabel}` : ""}${dayJornales.length ? `, jornales ${dayJornales.join(' y ')}` : ""}: ${new Set(dayOffers.map((offer) => offer.id)).size} ofertas${onEditDate && !dayOffers.length ? ", editar día" : ""}`}>
                <span className="exchange-day-heading"><span className={holidayLabel ? "is-payroll-holiday" : undefined}>{index + 1}</span>{date === todayKey && <small>Hoy</small>}</span>
                <span className="exchange-day-detail"><span className="rest-day-marks">{marks.map((mark) => <b key={mark.type} className={`is-${mark.type}`}>{mark.label}</b>)}{limitedActivity && <b className="is-limited-activity" aria-hidden="true">TL</b>}</span>{dayJornales.length > 0 && <span className="exchange-day-jornales">{dayJornales.map((shift, shiftIndex) => <span key={`${shift}-${shiftIndex}`}>{shift.replace('-', '–')}</span>)}</span>}</span>
                <span className="offer-dots">{[...new Set(dayOffers.map((offer) => offer.kind))].map((kind) => <i key={kind} className={`is-${kind}`} />)}</span>
              </button>;
            })}
          </div>
        </div>;
      })}
    </div>
    {selectedDate && <button className="exchange-calendar-clear" type="button" onClick={() => onSelectDate("")}>Ver todas las ofertas</button>}
    {!offers.length && <p>El calendario se irá llenando cuando se publiquen ofertas.</p>}
  </section>;
}
