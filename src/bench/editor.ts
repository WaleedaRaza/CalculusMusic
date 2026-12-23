// The line editor: one line drawn over the whole loop. Drag to pick a stretch, or draw with the pencil.
import { yToNote } from './expr';
import { beat } from './engine';
import { DRAW_RES, RES } from './lines';
import { paint, S, selected, set, T } from './store';

const INK = (a: number) => `rgba(236,232,220,${a})`;
const MONO = '10px "IBM Plex Mono",monospace';

export function mountEditor(cv: HTMLCanvasElement): () => void {
  const g = cv.getContext('2d')!;
  let raf = 0, drag: null | 'select' | 'draw' | 'rub' = null, anchor = 0, last: [number, number | null] | null = null;
  let lo = -0.5, hi = 0.5, mouse: [number, number] | null = null;

  const geom = () => { const W = cv.clientWidth, H = cv.clientHeight; return { W, H, x0: 44, x1: W - 8, y0: 8, y1: H - 18, beats: S.bars * 4 }; };
  const at = (e: MouseEvent) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
  const toBeat = (G: ReturnType<typeof geom>, x: number) => Math.min(G.beats, Math.max(0, ((x - G.x0) / (G.x1 - G.x0)) * G.beats));
  const toY = (G: ReturnType<typeof geom>, y: number) => hi - ((y - G.y0) / (G.y1 - G.y0)) * (hi - lo);
  const snap = (b: number) => Math.round(b * 4) / 4;

  /** Fit the view to the line, with room above and below to draw. Held still while dragging. */
  function fit() {
    const t = T.get(selected().id);
    let a = Infinity, b = -Infinity;
    for (const s of t?.segs ?? []) { a = Math.min(a, s.lo); b = Math.max(b, s.hi); }
    if (a > b) { a = -0.5; b = 0.5; }
    const pad = Math.max(0.35, (1.4 - (b - a)) / 2);
    lo = Math.max(-3.5, a - pad); hi = Math.min(3.5, b + pad);
  }
  function act(m: [number, number]) {
    const G = geom(), l = selected();
    if (drag === 'select') { const b = snap(toBeat(G, m[0])); set({ range: b === anchor ? null : [Math.min(anchor, b), Math.max(anchor, b)] }); }
    else if (drag) {
      const cell = Math.floor(Math.min(G.beats - 1e-6, toBeat(G, m[0])) * DRAW_RES), y = drag === 'rub' ? null : Math.min(hi, Math.max(lo, toY(G, m[1])));
      paint(l.id, last ? last[0] : cell, last ? last[1] : y, cell, y);
      last = [cell, y];
    }
  }
  const down = (e: MouseEvent) => {
    const m = at(e), G = geom();
    e.preventDefault(); e.stopPropagation();
    if (S.tool === 'pencil') drag = e.button === 2 || e.altKey ? 'rub' : 'draw';
    else { drag = 'select'; anchor = snap(toBeat(G, m[0])); set({ range: null }); }
    last = null; act(m);
  };
  const move = (e: MouseEvent) => { mouse = at(e); if (drag) act(mouse); };
  const up = () => { drag = null; last = null; };
  const leave = () => { mouse = null; };
  const menu = (e: Event) => e.preventDefault();
  cv.addEventListener('mousedown', down); window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  cv.addEventListener('mouseleave', leave); cv.addEventListener('contextmenu', menu);

  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1), G = geom(), { W, H, x0, x1, y0, y1, beats } = G;
    if (W && H) {
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      if (!drag) fit();
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const l = selected(), t = T.get(l.id), X = (b: number) => x0 + (b / beats) * (x1 - x0), Y = (y: number) => y0 + ((hi - y) / (hi - lo)) * (y1 - y0);
      g.font = MONO; g.textBaseline = 'middle'; g.lineWidth = 1;
      for (let s = Math.ceil(lo * 12); s <= Math.floor(hi * 12); s++) {          // one faint row per piano key, brighter on each C
        if (s % 12 && (hi - lo) > 2.2) continue;
        g.strokeStyle = s % 12 ? INK(0.045) : INK(0.2); g.beginPath(); g.moveTo(x0, Math.round(Y(s / 12)) + 0.5); g.lineTo(x1, Math.round(Y(s / 12)) + 0.5); g.stroke();
        if (s % 12 === 0) { g.fillStyle = INK(0.55); g.textAlign = 'right'; g.fillText(yToNote(s / 12), x0 - 6, Y(s / 12)); }
      }
      const step = beats <= 16 ? 1 : beats <= 32 ? 2 : 4;
      for (let b = 0; b <= beats; b += step) {
        g.strokeStyle = b % 4 ? INK(0.07) : INK(0.2); g.beginPath(); g.moveTo(X(b) + 0.5, y0); g.lineTo(X(b) + 0.5, y1); g.stroke();
        if (b % 4 === 0 && b < beats) { g.fillStyle = INK(0.4); g.textAlign = 'left'; g.fillText('bar ' + (b / 4 + 1), X(b) + 4, y1 + 10); }
      }
      g.strokeStyle = INK(0.3); g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0);
      if (S.range) {
        const xa = X(S.range[0]), xb = X(S.range[1]);
        g.fillStyle = INK(0.13); g.fillRect(xa, y0, xb - xa, y1 - y0);
        g.fillStyle = '#f1f3f5'; g.fillRect(xa - 1, y0, 2, y1 - y0); g.fillRect(xb - 1, y0, 2, y1 - y0);
      }
      if (t) {
        g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
        g.strokeStyle = l.color; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
        let pen = false, lastPx = -9;
        for (let k = 0; k < t.n; k++) {
          const y = t.y[k];
          if (y !== y) { pen = false; continue; }
          const px = X(k / RES);
          if (pen && !t.on[k]) { if (px - lastPx >= 0.5) { g.lineTo(px, Y(y)); lastPx = px; } } else { g.moveTo(px, Y(y)); lastPx = px; }
          pen = true;
        }
        g.stroke(); g.restore();
      }
      const hx = X(beat()); g.strokeStyle = INK(0.7); g.lineWidth = 1; g.beginPath(); g.moveTo(hx + 0.5, y0); g.lineTo(hx + 0.5, y1); g.stroke();
      if (mouse && !drag && mouse[0] > x0 && mouse[0] < x1 && mouse[1] > y0 && mouse[1] < y1) {
        const txt = S.tool === 'pencil' ? `${yToNote(toY(G, mouse[1]))} at beat ${toBeat(G, mouse[0]).toFixed(2)}` : `beat ${snap(toBeat(G, mouse[0]))}`;
        g.fillStyle = INK(0.8); g.textAlign = mouse[0] > (x0 + x1) / 2 ? 'right' : 'left'; g.fillText(txt, mouse[0] + (mouse[0] > (x0 + x1) / 2 ? -8 : 8), Math.max(y0 + 8, mouse[1] - 10));
      }
      cv.style.cursor = S.tool === 'pencil' ? 'crosshair' : 'col-resize';
    }
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    cv.removeEventListener('mousedown', down); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
    cv.removeEventListener('mouseleave', leave); cv.removeEventListener('contextmenu', menu);
  };
}
