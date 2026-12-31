import React, { useEffect, useRef } from 'react';
export default function RecapHarbour({ celebrate }) {
  const ref = useRef(null);
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame;
    function fire() {
      cancelAnimationFrame(frame);
      let c = ref.current,
        ctx = c.getContext('2d');
      c.width = 800;
      c.height = 1600;
      ctx.scale(2, 2);
      if (reduce || !celebrate) return;
      let start = performance.now();
      function draw(t) {
        ctx.clearRect(0, 0, 400, 800);
        for (let j = 0; j < 3; j++) {
          let s = ((t - start + 350 + j * 1100) % 3300) / 1400;
          if (s > 1) continue;
          ctx.globalAlpha = 1 - s * s;
          ctx.strokeStyle = ['#7bffed', '#ffd889', '#ff9970'][j];
          ctx.lineWidth = 1.5;
          for (let k = 0; k < 32; k++) {
            let a = (k * Math.PI) / 16,
              r = (1 - Math.exp(-3 * s)) * (k % 2 ? 54 : 78),
              cx = [315, 90, 220][j],
              cy = [335, 405, 360][j] + 40 * s * s;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            ctx.lineTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
            ctx.stroke();
          }
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    }

    fire();
    return () => cancelAnimationFrame(frame);
  }, [celebrate]);
  return (
    <div aria-hidden="true">
      <svg viewBox="0 0 400 400" preserveAspectRatio="none">
        <defs>
          <linearGradient id="recap-sky" x2="0" y2="1">
            <stop stopColor="#f8b292" stopOpacity="0" />
            <stop offset="1" stopColor="#ffad76" />
          </linearGradient>
          <linearGradient id="recap-sea" x2="0" y2="1">
            <stop stopColor="#0b5372" />
            <stop offset=".5" stopColor="#04203e" />
            <stop offset="1" stopColor="#03152e" />
          </linearGradient>
        </defs>
        <path fill="url(#recap-sky)" d="M0 0H400V250H0Z" />
        <circle cx="285" cy="174" r="67" fill="#ffda91" />
        <path fill="#285473" d="M0 220h189v-18h12v-15h14v32h54v-9h38v-16h30v15h12v-35h9v39h22v-40h20v80H0" />
        <g stroke="#052441" fill="none" strokeWidth="6">
          <path d="M8 242 68 70l56 172M38 152h58M0 121h223L68 70 0 121M68 70v170M0 112h210" />
          <path strokeWidth="2" d="M68 72 185 112M45 134h46L37 166h65l-77 38h86" />
        </g>
        <g className="hook">
          <path stroke="#08264b" strokeWidth="2" d="M160 111v67m22-67v67" />
          <rect x="144" y="174" width="54" height="23" rx="2" fill="#fa773b" />
          <path stroke="#ae4522" strokeWidth="2" d="M152 177v17m8-17v17m8-17v17m8-17v17m8-17v17m8-17v17" />
        </g>
        <path fill="#031e39" d="M0 226h137v25H0" />
        <path fill="url(#recap-sea)" d="M0 248h400v152H0Z" />
        <g className="ship">
          <path fill="#041731" d="M96 225h30v-21h17v21h178l-28 32H115z" />
          <path fill="#d95a36" d="M111 248h190l-8 9H115z" />
          <path fill="#27c8bb" d="M154 210h38v14h-38zm41 0h38v14h-38zm41-17h38v14h-38z" />
          <path fill="#fa943d" d="M236 210h38v14h-38zm-41-17h38v14h-38z" />
          <path stroke="#ffeca6" strokeDasharray="4 7" strokeWidth="3" d="M124 234h74" />
        </g>
        <path
          className="water"
          stroke="#88e8da"
          strokeWidth="2"
          d="M0 257h67m22 13h78m18-6h108m-50 13h43m-22 8h17m31-21h71m-346 27h52"
        />
      </svg>
      <canvas ref={ref} />
    </div>
  );
}
