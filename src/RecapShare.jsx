import React, { useEffect, useRef, useState } from 'react';
import { monthNames } from './recap.js';
import { formatEuro } from './payroll.js';

function image(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Render entirely on the device. Only explicitly selected fields reach the PNG.
export async function makeCard(s, ranking, money, harbour) {
  const svg = harbour.cloneNode(true);
  svg.setAttribute('width', '1080');
  svg.setAttribute('height', '960');
  const [logo, port] = await Promise.all([
    image(import.meta.env.BASE_URL + 'logo.jpg'),
    image(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)),
    ),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const c = canvas.getContext('2d');
  const mint = '#74f4d8',
    light = '#cee2f5',
    white = '#ffffff';
  const bg = c.createLinearGradient(0, 0, 320, 1920);
  bg.addColorStop(0, '#03152e');
  bg.addColorStop(0.52, '#0c416b');
  bg.addColorStop(1, '#27a4ae');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1920);
  c.drawImage(port, 0, 1140, 1080, 850);
  function box(x, y, w, h, color, r = 32) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function text(value, x, y, size, color = white, width = 946, weight = 700, align = 'left') {
    c.fillStyle = color;
    c.textAlign = align;
    c.font = weight + ' ' + size + 'px "Segoe UI", Arial, sans-serif';
    c.fillText(String(value), x, y, width);
  }
  box(66, 78, 324, 156, white, 24);
  c.drawImage(logo, 82, 89, 292, 134);
  text('APP CPE', 1012, 146, 52, white, 480, 800, 'right');
  text('VALENCIA   /   2026', 1012, 202, 31, mint, 480, 700, 'right');
  text('Mi año en el puerto', 64, 363, 101);
  text(s.count, 55, 572, 206, mint, 426, 800);
  const numberWidth = Math.min(426, c.measureText(String(s.count)).width);
  text(s.count === 1 ? 'jornal' : 'jornales', 84 + numberWidth, 566, 74);
  const peak = Math.max(...s.counts);

  const valid = ranking?.position && ranking.count === s.count;
  const stats = [
    ['DÍAS DE TRABAJO', s.days],
    ...(valid
      ? [['MI PUESTO', ranking.position + 'º de ' + ranking.participants]]
      : [['MESES CON JORNALES', s.counts.filter(Boolean).length]]),
  ];
  stats.forEach(([label, value], i) => {
    const x = 66 + i * 484;
    box(x, 626, 464, 170, '#041e3cd9');
    text(label, x + 30, 685, 30, light, 400);
    text(value, x + 30, 761, 62, mint, 404);
  });
  box(66, 818, 948, 220, '#041e3cd9');
  text('JORNALES POR MES', 96, 873, 30, light);
  if (peak) text('Máximo mensual: ' + peak, 980, 873, 32, mint, 490, 700, 'right');
  s.counts.forEach((v, i) => {
    const h = peak ? Math.round((v * 80) / peak) : 0;
    const x = 103 + i * 75;
    box(x, 974 - h, 47, h + 4, v === peak && peak ? mint : '#578fbd', 6);
    text(monthNames[i][0].toUpperCase(), x + 23, 1017, 26, light, 50, 700, 'center');
  });
  if (s.badges.length) {
    text('MIS LOGROS', 70, 1102, 32, mint);
    s.badges.forEach(([, icon, title], i) => {
      const x = 70 + (i % 3) * 318,
        y = 1162 + Math.floor(i / 3) * 60;
      text(icon, x, y, 40, white, 54, 400);
      text(title, x + 58, y, 35, white, 250);
    });
  } else text('Vacaciones: ' + s.vacations + ' días   ·   Formación: ' + s.training + ' días', 70, 1140, 40);
  if (money) {
    if (s.best) {
      box(66, 1650, 948, 220, '#041e3c');
      const place =
        ranking?.peak?.amount === s.best.total
          ? '   ·   ' + ranking.peak.position + 'º de ' + ranking.peak.participants
          : '';
      text('MI MEJOR JORNAL' + place, 100, 1704, 30, light, 525);
      text(formatEuro(s.best.total), 974, 1708, 42, mint, 330, 750, 'right');
    } else box(66, 1718, 948, 152, '#041e3c');
    [
      [s.gross, 'BRUTO ESTIMADO'],
      [s.net, 'NETO ESTIMADO'],
    ].forEach(([amount, label], i) => {
      const x = 100 + i * 482;
      text(label, x, 1770, 28, light, 400);
      text(formatEuro(amount), x, 1835, 49, mint, 402);
    });
  } else {
    text('SUELDÓMETRO    /    2026', 540, 1825, 38, mint, 920, 700, 'center');
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), 'image/png'),
  );
}

export default function RecapShare({ stats, ranking, money, setMoney }) {
  const root = useRef(null);

  const [card, setCard] = useState(null);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true,
      url;
    setCard(null);
    setMessage('');
    const svg = root.current.closest('.rc-stage').querySelector('svg');
    makeCard(stats, ranking, money, svg)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], 'Mi-2026-App-CPE.png', { type: 'image/png' });
        const data = { files: [file] };
        let native = false;
        try {
          native = !!navigator.share && !!navigator.canShare?.(data);
        } catch {}
        setCard({ url, data, native, money });
      })
      .catch(() => {
        if (live) setMessage('No se pudo crear el PNG.');
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [stats, ranking, money, retry]);
  const ready = card && card.money === money;
  async function share() {
    setBusy(true);
    setMessage('');
    try {
      await navigator.share(card.data);
    } catch (err) {
      if (err.name !== 'AbortError') setMessage('Descarga el PNG y compártelo desde tu galería.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={root} className="rc-share">
      {ready ? (
        <img src={card.url} alt="Vista previa de mi resumen de 2026" />
      ) : message ? (
        <button onClick={() => setRetry((n) => n + 1)}>Reintentar</button>
      ) : (
        <p>Preparando imagen…</p>
      )}
      <button type="button" className="rc-toggle-money" disabled={busy} onClick={() => setMoney(!money)}>
        {money ? 'Ocultar importes' : 'Mostrar importes'}
      </button>
      {ready && (
        <div className="rc-actions">
          {card.native && (
            <button disabled={busy} onClick={share}>
              Compartir
            </button>
          )}
          <a href={card.url} download="Mi-2026-App-CPE.png">
            Descargar PNG
          </a>
        </div>
      )}
      <small>
        {message ||
          (ready && !card.native
            ? 'Comparte la imagen descargada desde tu galería.'
            : 'Sin nombre ni chapa · 1080 × 1920')}
      </small>
    </div>
  );
}
