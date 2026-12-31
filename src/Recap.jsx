import RecapShare from './RecapShare.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatEuro } from './payroll.js';
import { monthNames, recapStats } from './recap.js';
import RecapHarbour from './RecapHarbour.jsx';
import './recap.css';

function Counter({ total }) {
  const [value, set] = useState(total);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame;
    const start = performance.now();
    function draw(t) {
      const k = Math.min(1, Math.max(0, (t - start) / 1200));
      set(Math.round(total * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [total]);
  return <strong>{value}</strong>;
}

const row = (label, value) => (
  <div className="rc-row">
    {label}
    <b>{value}</b>
  </div>
);

export function Story({ ranking, months, rate, close, onStart }) {
  const [s] = useState(() => recapStats(months, rate));
  const [money, setMoney] = useState(true);
  const [page, setPage] = useState(0);
  const swipeTime = useRef(-Infinity);
  const modal = useRef(null),
    touch = useRef(null);
  useEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const peak = Math.max(...s.counts);
  const winners = monthNames.filter((_, i) => s.counts[i] === peak);
  const eur = formatEuro;
  const best = s.best;
  const rankingNotice = ranking?.failed && Date.now() < Date.parse('2027-01-01T00:00:00+01:00')
    ? <p>Vuelve a abrir tu resumen a partir de las 00:00 del 1 de enero para consultar tu puesto.</p>
    : null;
  const peakRank = ranking?.peak;
  const peakVerified = best && peakRank?.amount === best.total;
  const concepts = best
    ? [
        ['Base', best.base],
        ['Complemento', best.complement],
        ['Prima', best.prima],
        ['Relevo', best.relayHour],
        ['Comida de doblete', best.continuousDoubleMeal],
        ['Remate', best.remate],
      ].filter(([, amount]) => amount > 0)
    : [];
  const screens = [
    [
      'App-CPE · Especial 2026',
      new Date().getFullYear() <= 2027 ? '¡Feliz 2027!' : 'Tu año en el puerto',
      <p>
        {s.populated
          ? 'Así fue tu 2026 en el puerto según lo que guardaste en el Sueldómetro.'
          : 'Todavía no tienes registros de 2026. Si añades tus jornales en el Sueldómetro, podrás volver aquí para descubrir tus logros.'}
      </p>,
    ],
    ...(s.count
      ? [
          [
            'Tu actividad',
            <>
              <Counter total={s.count} />
              {s.count === 1 ? 'jornal' : 'jornales'}
            </>,
            <>
              <p>
                En {s.days} {s.days === 1 ? 'día' : 'días'} de trabajo.
              </p>
              <div className="rc-box">
                {row('Meses con jornales', s.counts.filter(Boolean).length)}
                {row('Días de vacaciones', s.vacations)}
                {row('Días de formación', s.training)}
              </div>
            </>,
          ],
          [
            'Mes a mes',
            winners.length === 1 ? 'Tu mes estrella' : 'Récord compartido',
            <>
              <p>
                <b>
                  {peak} {peak === 1 ? 'jornal' : 'jornales'}
                </b>{' '}
                {winners.length === 1
                  ? 'en ' + winners[0]
                  : 'en cada uno de los ' + winners.length + ' meses destacados'}
                .
              </p>
              <div className="rc-box">
                <div className="rc-bars">
                  {s.counts.map((n, i) => (
                    <i
                      key={i}
                      aria-label={monthNames[i] + ': ' + n}
                      className={n === peak ? 'best' : ''}
                      style={{ height: (100 * n) / peak + '%', animationDelay: i * 0.055 + 's' }}
                    >
                      {n === peak && <u>{n}</u>}
                      <span>{monthNames[i][0].toUpperCase()}</span>
                    </i>
                  ))}
                </div>
              </div>
            </>,
          ],
          ...(s.ship || s.specialty || s.shift
            ? [
                [
                  'En el muelle',
                  'Tus habituales',
                  <div className="rc-box">
                    {s.shift && row('Turno', s.shift[0] + ' h')}
                    {s.specialty && row('Especialidad', s.specialty[0])}
                    {s.ship && row('Buque', s.ship[0])}
                    {s.ship && row('Jornales en ese buque', s.ship[1])}
                  </div>,
                ],
              ]
            : []),
          [
            'Ranking anónimo · 2026',
            ranking?.position && ranking.count === s.count ? (
              <>
                Puesto <strong>{ranking.position}º</strong>
              </>
            ) : (
              'Tu puesto'
            ),
            <div className="rc-box" aria-live="polite">
              {row('Tus jornales', s.count)}
              {!ranking ? (
                <p>Calculando tu puesto…</p>
              ) : rankingNotice ? rankingNotice : ranking.failed || ranking.count !== s.count ? (
                <p>No se pudo verificar tu puesto. Vuelve a abrir el resumen para actualizarlo.</p>
              ) : !ranking.position ? (
                <p>Cuando participe otra cuenta con jornales de 2026, verás tu puesto y el máximo del año.</p>
              ) : (
                <>
                  {row('Participantes', ranking.participants)}
                  {row('Máximo de 2026', ranking.maximum + ' jornales')}
                  <p>
                    Incluye todas las cuentas con jornales registrados en 2026. Los empates comparten puesto.
                  </p>
                </>
              )}
            </div>,
          ],
          ...(best
            ? [
                [
                  'Tu mejor jornal',
                  eur(best.total),
                  <div className="rc-box rc-best">
                    <p>
                      {new Date(best.date + 'T12:00:00').toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'long',
                      })}{' '}
                      · {best.shift} h · Bruto estimado
                    </p>
                    {concepts.map(([name, amount]) => (
                      <React.Fragment key={name}>{row(name, eur(amount))}</React.Fragment>
                    ))}
                    <div className="rc-peak-rank">
                      <em>Ranking por mejor jornal</em>
                      {!ranking ? (
                        <p>Calculando tu puesto…</p>
                      ) : rankingNotice ? rankingNotice : peakVerified ? (
                        <>
                          {row('Tu puesto', peakRank.position + 'º de ' + peakRank.participants)}
                          {row('Máximo de 2026', eur(peakRank.maximum))}
                          <p>
                            Actualizado el{' '}
                            {new Date(peakRank.updatedAt).toLocaleString('es-ES', {
                              timeZone: 'Europe/Madrid',
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            .
                          </p>
                        </>
                      ) : (
                        <p>
                          Tu puesto está pendiente de actualización. Vuelve a abrir el resumen en unos
                          minutos.
                        </p>
                      )}
                    </div>
                    {(best.primaPending || best.receptionPending) && (
                      <p>Quedan conceptos por confirmar en este turno.</p>
                    )}
                  </div>,
                ],
              ]
            : []),
          [
            'Logros de 2026',
            'Tus logros',
            <div className="rc-box">
              {s.badges.map(([, icon, title, detail], i) => (
                <div key={title} className="rc-badge" style={{ animationDelay: i * 0.12 + 's' }}>
                  <span aria-hidden="true">{icon}</span>
                  <div>
                    <b>{title}</b>
                    {detail}
                  </div>
                </div>
              ))}
            </div>,
          ],
        ]
      : []),
    ...(s.populated
      ? [
          [
            'Sueldómetro',
            'Tu año en euros',
            <div className="rc-box">
              {row('Bruto estimado', eur(s.gross))}
              {row('Neto estimado', eur(s.net))}
              {row('Primas incluidas', eur(s.premiums))}
              {row('Extras incluidas', eur(s.extras))}
              <p>Solo se descuenta el IRPF ({s.rate} % y el tipo configurado para cada extra).</p>
              <p>
                {s.populated} de 12 meses con registros.
                {s.pending > 0 ? ' Primas pendientes: ' + s.pending + '.' : ''}
              </p>
            </div>,
          ],
          [
            'App-CPE',
            'Comparte tu 2026',
            <RecapShare stats={s} ranking={ranking} money={money} setMoney={setMoney} />,
          ],
        ]
      : []),
  ];
  const [tag, title, body] = screens[page];
  const last = page === screens.length - 1;
  const started = useRef(false);
  function go(n) {
    if (n < 0 || n >= screens.length) return;
    if (!started.current) {
      started.current = true;
      onStart();
    }

    setPage(n);
    modal.current.querySelector('.rc-stage').scrollTop = 0;
  }
  return createPortal(
    <dialog
      className="recap"
      aria-label="Tu 2026"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        close('closed');
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(page + 1);
        if (e.key === 'ArrowLeft') go(page - 1);
      }}
    >
      <div
        className={'rc-stage' + (page && !last ? ' inner' : '')}
        onClick={(e) => {
          if (e.target.closest('button') || performance.now() - swipeTime.current < 400) return;
          const { left, width } = e.currentTarget.getBoundingClientRect();
          if (e.clientX > left + width / 2) go(page + 1);
        }}
        onTouchStart={(e) => {
          touch.current = e.touches[0];
        }}
        onTouchEnd={(e) => {
          const t = touch.current;
          if (!t) return;
          const dx = t.clientX - e.changedTouches[0].clientX;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - e.changedTouches[0].clientY)) {
            swipeTime.current = performance.now();
            go(page + Math.sign(dx));
          }
        }}
      >
        <div className="rc-progress">
          {screens.map((_, i) => (
            <i key={i} className={i <= page ? 'on' : ''} />
          ))}
        </div>
        <div className="rc-head">
          App-CPE{' '}
          <small>
            2026 · {page + 1}/{screens.length}
          </small>
          <button aria-label="Cerrar resumen" onClick={() => close('closed')}>
            ×
          </button>
        </div>
        <RecapHarbour celebrate={!page || last} />
        <div
          key={page}
          className={
            'rc-slide' +
            (last && s.populated ? ' rc-final' : '') +
            (['Sueldómetro', 'Logros de 2026', 'Tu mejor jornal'].includes(tag) ? ' rc-compact' : '')
          }
          aria-live="polite"
        >
          <em>{tag}</em>
          <h1>{title}</h1>
          {body}
        </div>
        <div className="rc-foot">
          <div className="rc-row">
            {page > 0 && (
              <button className="rc-prev" aria-label="Anterior" onClick={() => go(page - 1)}>
                ←
              </button>
            )}
            <button className="rc-next" onClick={() => (last ? close('completed') : go(page + 1))}>
              {last ? 'Terminar' : page ? 'Continuar →' : 'Descubrir mi año →'}
            </button>
          </div>
          <small>{last ? 'App-CPE · 2026' : 'Desliza para cambiar de pantalla'}</small>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
