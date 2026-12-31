import React, { useEffect, useRef, useState } from 'react';
import { start } from './recap.js';

async function request(token, action, preview = false) {
  const res = await fetch('/api/recap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, action, preview }),
    cache: 'no-store',
    keepalive: true,
    signal: AbortSignal.timeout?.(20000),
  });
  if (!res.ok) throw new Error('Recap no disponible');
  return res.json();
}

export function useRecap(session, ready, reload) {
  const { token, supportAccess } = session;
  const preview = String(session.chapa) === '72683';
  const [phase, setPhase] = useState('');
  const [open, setOpen] = useState(false);
  const [ranking, setRanking] = useState(null);
  const [revision, refreshRanking] = useState(0);
  useEffect(() => {
    if (!open || !ready || supportAccess || !['active', 'rehearsal', 'archive'].includes(phase)) return;
    let live = true;
    setRanking(null);
    let timer;
    const fetchRanking = () => request(token, 'ranking', phase === 'rehearsal');
    fetchRanking()
      .then((data) => {
        if (!live) return;
        setRanking(data);
        // The database refreshes older peak snapshots in the background.
        if (data.count && (!data.peak || Date.now() - Date.parse(data.peak.updatedAt) > 600000)) {
          timer = setTimeout(
            () =>
              fetchRanking()
                .then((next) => {
                  if (live) setRanking(next);
                })
                .catch(() => {}),
            8000,
          );
        }
      })
      .catch(() => {
        if (live) setRanking({ failed: true });
      });
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [phase, token, supportAccess, ready, revision, open]);

  const [checked, markChecked] = useState(false);
  const [attempt, retry] = useState(0);
  const claims = useRef(null);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (supportAccess) return;
    let disposed = false,
      timer,
      waiting = false,
      busy = false;
    const visit = async () => {
      if (disposed || busy || document.hidden) return;
      clearTimeout(timer);
      busy = true;
      try {
        const data = await request(token, 'visit', preview);
        if (disposed) return;
        if (data.phase === 'waiting' || data.phase === 'rehearsal') {
          waiting = true;
          setPhase(data.phase);
          timer = setTimeout(visit, Math.min(2147483000, Math.max(500, start - data.now + 500)));
        } else {
          if (waiting) {
            waiting = false;
            claims.current = null;
            setOpen(false);
            markChecked(false);
            setPhase('');
            await reloadRef.current();
          }
          if (!disposed) setPhase(data.phase);
        }
      } catch {
        if (!disposed) {
          if (Date.now() < start) setPhase('waiting');
          timer = setTimeout(visit, 60000);
        }
      } finally {
        busy = false;
      }
    };
    timer = setTimeout(visit, 0);
    document.addEventListener('visibilitychange', visit);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visit);
    };
  }, [token, supportAccess, preview]);

  useEffect(() => {
    if (!['active', 'rehearsal'].includes(phase) || !ready || supportAccess) return;
    let disposed = false,
      timer;
    const check = () => {
      if (document.hidden || disposed) return;
      if (!claims.current) claims.current = request(token, 'auto', phase === 'rehearsal');
      claims.current
        .then((data) => {
          if (!disposed) {
            markChecked(true);
            if (data.show) setOpen(true);
          }
        })
        .catch(() => {
          if (disposed) return;
          claims.current = null;
          timer = setTimeout(() => retry((n) => n + 1), 30000);
        });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [phase, ready, token, supportAccess, attempt]);
  function track(action) {
    if (['active', 'rehearsal'].includes(phase))
      request(token, action, phase === 'rehearsal').catch(() => {});
  }
  return {
    showNotices: supportAccess || phase === 'waiting',
    canReplay: checked || phase === 'archive',
    enabled: !supportAccess && ['active', 'archive', 'rehearsal'].includes(phase),
    open,
    ranking,
    onStart() {
      track('started');
    },
    replay() {
      refreshRanking((n) => n + 1);
      track('replay');
      setOpen(true);
    },
    close(action) {
      claims.current = Promise.resolve({ show: false });
      setOpen(false);
      track(action);
    },
  };
}

export function RecapMonitor({ token, filter, refresh, format }) {
  const [rows, set] = useState(null);
  const [failed, fail] = useState(false);
  const [limit, more] = useState(10);
  useEffect(() => {
    let live = true;
    fail(false);
    request(token, 'monitor', true)
      .then((data) => {
        if (live) set(data.rows);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [token, refresh]);
  if (failed) return <p>No se pudo cargar el seguimiento de 2026. Pulsa Actualizar para reintentar.</p>;
  if (!rows) return null;
  const filtered = rows.filter((r) => r.chapa.includes(filter.trim()));
  const opened = rows.filter((r) => r.started || r.completed).length;
  const completed = rows.filter((r) => r.completed).length;
  return (
    <div className="recap-report">
      <h3>Tu 2026 · Accesos de 2027</h3>
      <div className="monitor-numbers">
        <span>
          <strong>{rows.filter((r) => r.first).length}</strong>entraron
        </span>
        <span>
          <strong>{opened}</strong>iniciaron
        </span>
        <span>
          <strong>{completed}</strong>terminaron
        </span>
        <span>
          <strong>{opened ? Math.round((completed * 100) / opened) + '%' : '—'}</strong>finalización
        </span>
      </div>
      <p>
        Incluye tu cuenta. Se excluyen sesiones de soporte. El porcentaje se calcula sobre quienes iniciaron
        el resumen.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Chapa</th>
              <th>Primera entrada</th>
              <th>Última entrada</th>
              <th>Automático</th>
              <th>Vistas</th>
              <th>Iniciado</th>
              <th>Cierre anticipado</th>
              <th>Completado</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, limit).map((r) => (
              <tr key={r.id}>
                <td>{r.chapa}</td>
                <td>{format(r.first)}</td>
                <td>{format(r.last || r.first)}</td>
                <td>{format(r.auto)}</td>
                <td>{r.views}</td>
                <td>{format(r.started)}</td>
                <td>{format(r.closed)}</td>
                <td>{format(r.completed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && <p>No hay accesos para esta búsqueda.</p>}
      {filtered.length > limit && (
        <button type="button" className="monitor-more-button" onClick={() => more(limit + 10)}>
          Ver más accesos
        </button>
      )}
    </div>
  );
}
