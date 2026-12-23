// The figure: pitch over time, drawn as functions. Also the Shape and Tone lenses and the speaker trace.
import { NOTE } from './expr';
import { beat, seek } from './engine';
import { hz, RES } from './lines';
import { C, patchLine, S, select, selected, T } from './store';

const YMIN = -2.5, YMAX = 2.3, BLACK = [1, 3, 6, 8, 10];
const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11] };
const INK = (a: number) => `rgba(236,232,220,${a})`;
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const MONO = '10px "IBM Plex Mono",monospace', MATH = 'italic 14px "STIX Two Text",Georgia,serif';

export function mount(cv: HTMLCanvasElement, onPos: (b: number) => void): () => void {
  const g = cv.getContext('2d')!;
  let mouse: [number, number] | null = null, raf = 0, drag: null | 'tone' = null;

  const geom = () => {
    const W = cv.clientWidth, H = cv.clientHeight, x0 = 96, x1 = W - 26, y0 = 58, y1 = H - 104, beats = S.bars * 4;
    const span = S.win && S.win < beats ? S.win : beats, now = beat(), page = Math.floor(now / span) * span;
    return { W, H, x0, x1, y0, y1, pw: x1 - x0, ph: y1 - y0, span, now, page, beats };
  };
  const toneBars = (G: ReturnType<typeof geom>) => {
    const bw = Math.min(54, G.pw / 15), gap = bw * 0.7, h = G.ph * 0.7;
    return { bw, gap, h, bx: G.x0 + (G.pw - (8 * bw + 7 * gap)) / 2, base: G.y1 - 30 };
  };
  const at = (e: MouseEvent) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as [number, number]; };
  const inPlot = (G: ReturnType<typeof geom>, m: [number, number]) => m[0] > G.x0 && m[0] < G.x1 && m[1] > G.y0 && m[1] < G.y1;
  const toBeat = (G: ReturnType<typeof geom>, m: [number, number]) => G.page + ((m[0] - G.x0) / G.pw) * G.span;
  const toY = (G: ReturnType<typeof geom>, m: [number, number]) => YMAX - ((m[1] - G.y0) / G.ph) * (YMAX - YMIN);

  function act(m: [number, number]) {
    const G = geom(), l = selected();
    if (drag === 'tone') {
      const B = toneBars(G), i = Math.floor((m[0] - B.bx + B.gap / 2) / (B.bw + B.gap));
      if (i < 0 || i > 7) return;
      const tone = [...l.tone];
      tone[i] = Math.round(Math.min(1, Math.max(0, (B.base - m[1]) / B.h)) * 100) / 100;
      if (tone.some((v) => v > 0)) patchLine(l.id, { tone });
    }
  }
  const down = (e: MouseEvent) => {
    const m = at(e), G = geom(), l = selected();
    if (S.lens === 'tone') drag = 'tone';
    else if (!inPlot(G, m)) return;
    else {
      // click a curve to select its line; click empty space to move the playhead
      const b = toBeat(G, m), my = toY(G, m), k = Math.min(G.beats * RES - 1, Math.max(0, Math.floor(b * RES)));
      let best: string | null = null, bd = 0.12;
      for (const ln of S.lines) { const v = T.get(ln.id)?.y[k]; if (!ln.mute && v !== undefined && v === v && Math.abs(v - my) < bd) { bd = Math.abs(v - my); best = ln.id; } }
      if (best && best !== l.id) select(best); else seek(b);
      return;
    }
    e.preventDefault(); act(m);
  };
  const move = (e: MouseEvent) => { mouse = at(e); if (drag) act(mouse); };
  const up = () => { drag = null; };
  const leave = () => { mouse = null; };
  cv.addEventListener('mousedown', down); cv.addEventListener('mousemove', move); cv.addEventListener('mouseleave', leave);
  window.addEventListener('mouseup', up);

  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1), G = geom(), { W, H, x0, x1, y0, y1, pw, ph, span, now, page, beats } = G;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const X = (b: number) => x0 + ((b - page) / span) * pw, Y = (y: number) => y0 + ((YMAX - y) / (YMAX - YMIN)) * ph, rowH = ph / ((YMAX - YMIN) * 12);
    const sel = selected(), lens = S.lens, ki = Math.min(beats * RES - 1, Math.floor(now * RES));
    const live = S.lines.filter((l) => !l.mute && T.has(l.id)).map((l) => ({ l, t: T.get(l.id)!, y: T.get(l.id)!.y[ki] })).filter((o) => o.y === o.y);
    g.font = MONO; g.textBaseline = 'middle'; g.lineWidth = 1;

    if (S.keys) {
      const CH = g.createLinearGradient(14, 0, 46, 0);
      ([[0, '#f4f5f6'], [0.35, '#b9bdc3'], [0.6, '#5f646c'], [0.8, '#d9dcdf'], [1, '#8a9098']] as [number, string][]).forEach((c) => CH.addColorStop(c[0], c[1]));
      const scale = SCALES[S.mode].map((s) => (s + S.root) % 12);
      for (let s = Math.ceil(YMIN * 12); s <= Math.floor(YMAX * 12); s++) {
        const pc = ((s % 12) + 12) % 12, yy = Y(s / 12), bk = BLACK.includes(pc);
        if (scale.includes(pc)) { g.fillStyle = INK(0.028); g.fillRect(x0, yy - rowH / 2, pw, rowH); }
        const hit = live.find((o) => Math.abs(o.y * 12 - s) < 0.5);
        g.fillStyle = hit ? hit.l.color : bk ? '#0c0c0e' : CH; g.fillRect(14, yy - rowH / 2 + 0.5, bk ? 20 : 32, rowH - 1);
        if (bk && !hit) { g.strokeStyle = INK(0.3); g.strokeRect(14.5, yy - rowH / 2 + 1, 19, rowH - 2); }
        if (pc === 0) { g.fillStyle = INK(0.7); g.textAlign = 'left'; g.fillText('C' + (3 + s / 12), 52, yy); }
      }
    }
    const sub = span <= 16 ? 4 : span <= 32 ? 2 : 1;
    for (let k = 0; k <= span * sub; k++) { const b = page + k / sub; g.strokeStyle = b % 4 === 0 ? INK(0.2) : b % 1 === 0 ? INK(0.085) : INK(0.03); g.beginPath(); g.moveTo(X(b) + 0.5, y0); g.lineTo(X(b) + 0.5, y1); g.stroke(); }
    for (let o = Math.ceil(YMIN); o <= Math.floor(YMAX); o++) {
      const yy = Math.round(Y(o)) + 0.5; g.strokeStyle = o === 0 ? INK(0.75) : INK(0.2); g.beginPath(); g.moveTo(x0 - (o === 0 ? 0 : 4), yy); g.lineTo(x1 + (o === 0 ? 12 : 0), yy); g.stroke();
      g.fillStyle = INK(0.55); g.textAlign = 'right'; g.fillText((o > 0 ? '+' + o : o < 0 ? '−' + -o : '0') + (S.keys ? '' : ' · ' + Math.round(hz(o)) + ' Hz'), x0 - 8, yy);
    }
    g.strokeStyle = INK(0.75); g.beginPath(); g.moveTo(x0 + 0.5, y1 + 6); g.lineTo(x0 + 0.5, y0 - 12); g.stroke();
    g.fillStyle = INK(0.75); g.beginPath(); g.moveTo(x0 + 0.5, y0 - 18); g.lineTo(x0 - 3, y0 - 11); g.lineTo(x0 + 4, y0 - 11); g.fill();
    g.beginPath(); g.moveTo(x1 + 18, Y(0) + 0.5); g.lineTo(x1 + 11, Y(0) - 3); g.lineTo(x1 + 11, Y(0) + 4); g.fill();
    g.font = MATH; g.textAlign = 'left'; g.fillText('y', x0 + 8, y0 - 14); g.textAlign = 'right'; g.fillText('x', x1 + 16, Y(0) - 12);
    g.font = MONO; g.fillStyle = INK(0.45); g.textAlign = 'left'; g.fillText('octaves from C3', x0 + 20, y0 - 14);
    const tk = span <= 16 ? 1 : span <= 32 ? 2 : 4;
    for (let b = page; b <= page + span; b += tk) {
      g.strokeStyle = INK(0.5); g.beginPath(); g.moveTo(X(b) + 0.5, y1); g.lineTo(X(b) + 0.5, y1 + (b % 4 ? 4 : 8)); g.stroke();
      g.fillStyle = b % 4 ? INK(0.4) : INK(0.8); g.textAlign = 'center'; g.fillText(String(b), X(b), y1 + 16);
    }
    for (let b = page; b < page + span; b += 4) { g.fillStyle = INK(0.4); g.textAlign = 'left'; if (span <= 32 || b % 16 === 0) g.fillText('bar ' + (b / 4 + 1), X(b) + 5, y1 + 30); }
    g.textAlign = 'right'; g.fillStyle = INK(0.45); g.fillText('beats', x1, y1 + 30);

    // the lines: solid where they sound, dotted where they rest, and the pen never lifts
    const dim = lens !== 'pitch', k0 = Math.floor(page * RES), k1 = Math.min(beats * RES, Math.ceil((page + span) * RES));
    g.save(); g.beginPath(); g.rect(x0, y0 - 2, pw + 1, ph + 4); g.clip();
    const tags: [string, string, number, number][] = [];
    for (const l of S.preview ? [...S.lines, S.preview] : S.lines) {
      const t = T.get(l.id);
      if (!t || l.mute) continue;
      const so = new Path2D(), gh = new Path2D();
      let last = NaN, snd = false, lastPx = -9, tagged = false;
      for (let k = k0; k < k1; k++) {
        const y = t.y[k], px = X(k / RES);
        if (y === y) {
          if (snd && !t.on[k]) { if (px - lastPx >= 0.5) { so.lineTo(px, Y(y)); lastPx = px; } }
          else {
            if (last === last) { if (!snd) gh.lineTo(px, Y(last)); else so.lineTo(px, Y(last)); gh.moveTo(px, Y(last)); gh.lineTo(px, Y(y)); }
            so.moveTo(px, Y(y)); lastPx = px;
            if (!tagged) { tags.push([l.fn, l.color, px, Y(y)]); tagged = true; }
          }
          last = y; snd = true;
        } else if (snd) { so.lineTo(px, Y(last)); gh.moveTo(px, Y(last)); snd = false; }
      }
      if (!snd && last === last) gh.lineTo(x1, Y(last));
      const a = dim ? (l === sel ? 0.3 : 0.1) : 1;
      g.setLineDash([2, 4]); g.lineWidth = 1; g.strokeStyle = rgba(l.color, a * 0.55); g.stroke(gh); g.setLineDash([]);
      g.lineJoin = 'round'; g.lineWidth = l === sel && !dim ? 3 : 2; g.strokeStyle = rgba(l.color, a); if (l === S.preview) g.setLineDash([6, 3]); g.stroke(so); g.setLineDash([]);
    }
    // the stretch picked in the line editor
    if (S.range && lens === 'pitch') { const xa = X(S.range[0]), xb = X(S.range[1]); g.fillStyle = INK(0.07); g.fillRect(xa, y0, xb - xa, ph); g.strokeStyle = INK(0.5); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(xa + 0.5, y0); g.lineTo(xa + 0.5, y1); g.moveTo(xb + 0.5, y0); g.lineTo(xb + 0.5, y1); g.stroke(); g.setLineDash([]); }
    g.restore();
    const st = T.get(sel.id);
    if (lens === 'pitch') { g.font = 'italic 15px "STIX Two Text",Georgia,serif'; g.textAlign = 'left'; for (const [fn, color, px, py] of tags) { g.fillStyle = color; g.fillText(fn + '(x)', Math.min(px + 8, x1 - 34), Math.max(py - 12, y0 + 8)); } }
    if (lens === 'shape' && st) {
      g.fillStyle = rgba(sel.color, 0.16); g.strokeStyle = sel.color; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x0, y1);
      for (let k = k0; k < k1; k++) g.lineTo(X(k / RES), y1 - (st.y[k] === st.y[k] ? st.env[k] : 0) * ph * 0.86);
      g.lineTo(x1, y1); g.closePath(); g.fill(); g.stroke();
      g.font = MONO; g.fillStyle = INK(0.6); g.textAlign = 'right'; g.fillText('1 · full volume', x1 - 6, y1 - ph * 0.86 - 10); g.fillText('0 · silent', x1 - 6, y1 - 10);
    }
    if (lens === 'tone') {
      const B = toneBars(G); g.font = MONO;
      sel.tone.forEach((h, i) => {
        const hh = Math.max(1, h * B.h), xx = B.bx + i * (B.bw + B.gap);
        g.strokeStyle = INK(0.25); g.strokeRect(xx + 0.5, B.base - B.h + 0.5, B.bw, B.h);
        g.fillStyle = sel.color; g.fillRect(xx, B.base - hh, B.bw, hh);
        g.fillStyle = INK(0.7); g.textAlign = 'center'; g.fillText(i + 1 + 'f', xx + B.bw / 2, B.base + 14); g.fillStyle = INK(0.4); g.fillText(h.toFixed(2), xx + B.bw / 2, B.base - B.h - 10);
      });
      g.fillStyle = INK(0.45); g.textAlign = 'center'; g.fillText('drag a bar to change the mix', x0 + pw / 2, y0 + 6);
    }
    const hx = X(now);
    g.strokeStyle = INK(0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(hx + 0.5, y0 - 4); g.lineTo(hx + 0.5, y1 + 4); g.stroke();
    if (lens === 'pitch') {
      for (const { l, t, y } of live) {
        for (let i = 14; i >= 1; i--) {
          const xb = now - i * 0.03, yb = xb < page ? NaN : t.y[Math.floor(xb * RES)];
          if (yb !== yb) continue;
          g.fillStyle = rgba(l.color, 0.5 * (1 - i / 15)); g.beginPath(); g.arc(X(xb), Y(yb), 4.5 * (1 - i / 17), 0, 7); g.fill();
        }
        g.fillStyle = l.color; g.beginPath(); g.arc(hx, Y(y), 6, 0, 7); g.fill(); g.lineWidth = 2; g.strokeStyle = '#f1f3f5'; g.stroke(); g.lineWidth = 1;
      }
      const f = C.get(sel.id)?.f, h = 0.004;
      const ys = !f || sel.mute ? null : f(now), ya = f ? f(now - h) : null, yb = f ? f(Math.min(now + h, beats - 0.0001)) : null;
      if (ys !== null && ya !== null && yb !== null) {
        const m = (yb - ya) / (2 * h), dx = (Math.min(0.8, 1.1 / Math.sqrt(1 + m * m * 0.02)) * span) / 16;
        g.save(); g.beginPath(); g.rect(x0, y0, pw, ph); g.clip(); g.setLineDash([5, 4]); g.strokeStyle = INK(0.9); g.beginPath(); g.moveTo(X(now - dx), Y(ys - m * dx)); g.lineTo(X(now + dx), Y(ys + m * dx)); g.stroke(); g.restore(); g.setLineDash([]);
        g.font = MATH; g.fillStyle = INK(0.95); g.textAlign = 'left';
        const flat = Math.abs(m) < 0.005;
        g.fillText(`${sel.fn}′(x) = ${flat ? '0' : m.toFixed(1).replace('-', '−')} oct/beat${flat ? '  · a held note' : ''}`, Math.min(hx + 14, x1 - 190), Math.max(y0 + 14, Y(ys) - 22));
      }
    }
    if (mouse && inPlot(G, mouse) && lens !== 'tone') {
      const mx = toBeat(G, mouse), my = toY(G, mouse), s = Math.round(my * 12), nm = NOTE[((s % 12) + 12) % 12] + (3 + Math.floor(s / 12));
      g.setLineDash([2, 4]); g.strokeStyle = INK(0.5); g.beginPath(); g.moveTo(mouse[0] + 0.5, y0); g.lineTo(mouse[0] + 0.5, y1); g.moveTo(x0, mouse[1] + 0.5); g.lineTo(x1, mouse[1] + 0.5); g.stroke(); g.setLineDash([]);
      g.font = MONO; const txt = `(${mx.toFixed(2)}, ${my.toFixed(2)})  ${nm}  ${Math.round(hz(my))} Hz`, tw = g.measureText(txt).width + 12;
      const bx = Math.min(mouse[0] + 10, x1 - tw), by = Math.max(mouse[1] - 24, y0); g.fillStyle = '#050506'; g.fillRect(bx, by, tw, 18); g.strokeStyle = INK(0.5); g.strokeRect(bx + 0.5, by + 0.5, tw, 18); g.fillStyle = INK(0.95); g.textAlign = 'left'; g.fillText(txt, bx + 6, by + 9.5);
    }
    // what the speaker gets
    const sy = H - 34, sh = 20;
    g.strokeStyle = INK(0.17); g.beginPath(); g.moveTo(14, H - 66.5); g.lineTo(W - 14, H - 66.5); g.stroke();
    g.font = MATH; g.fillStyle = INK(0.8); g.textAlign = 'left'; g.fillText('s(t) = Σ sin(2π ∫ f dt)', 14, H - 50);
    g.font = MONO; g.fillStyle = INK(0.45); g.fillText('what the speaker gets', 170, H - 50);
    g.textAlign = 'right'; g.fillStyle = INK(0.6); g.fillText(live.length ? live.map((o) => o.l.name + ' ' + Math.round(hz(o.y)) + ' Hz').join('   ') : 'silence', x1, H - 50);
    g.strokeStyle = INK(0.95); g.lineWidth = 1.4; g.beginPath();
    const drift = (performance.now() / 1000) * 5, ww = W - 28;
    for (let px = 0; px <= ww; px += 1.5) {
      const tau = (px / ww) * 0.06; let s = 0;
      for (const { l, t, y } of live) {
        const f = hz(y), e = t.env[ki]; let v = 0, sum = 0;
        l.tone.forEach((a, i) => { if (a) { sum += a; v += a * Math.sin(6.2832 * f * (i + 1) * tau + drift * (i + 1)); } });
        if (sum) s += ((e * v) / sum) * l.gain * 1.6;
      }
      const yy = sy - Math.tanh(s) * sh; if (px) g.lineTo(14 + px, yy); else g.moveTo(14 + px, yy);
    }
    g.stroke();
    onPos(now);
    raf = requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(raf);
    cv.removeEventListener('mousedown', down); cv.removeEventListener('mousemove', move); cv.removeEventListener('mouseleave', leave);
    window.removeEventListener('mouseup', up);
  };
}

/** A take's mark: its pitch lines wrapped around a circle, mirrored. */
export function sigil(cv: HTMLCanvasElement, marks: { color: string; ys: (number | null)[] }[]) {
  const d = Math.min(2, devicePixelRatio || 1), SZ = 78; cv.width = cv.height = SZ * d;
  const g = cv.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0);
  const c = SZ / 2, R = SZ / 2 - 4; g.strokeStyle = 'rgba(236,232,220,.28)'; g.lineWidth = 0.7;
  g.beginPath(); g.arc(c, c, R, 0, 7); g.stroke(); g.beginPath(); g.arc(c, c, R * 0.2, 0, 7); g.stroke();
  for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.2832, r0 = k % 4 ? R - 3 : R - 7; g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * R, c + Math.sin(a) * R); g.stroke(); }
  for (const m of marks) for (const dir of [1, -1]) {
    g.strokeStyle = m.color; g.globalAlpha = dir > 0 ? 1 : 0.4; g.lineWidth = 1.1; g.beginPath();
    m.ys.forEach((y, k) => {
      const r = y === null ? R * 0.2 : R * (0.26 + (0.7 * (Math.min(YMAX, Math.max(YMIN, y)) - YMIN)) / (YMAX - YMIN)), a = (dir * k / m.ys.length) * 6.2832 - 1.5708;
      if (k) g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); else g.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    });
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** A small plot of one or more lines, each fitted to the box. Used on bank cards and in the project list. */
export function spark(cv: HTMLCanvasElement, marks: { color: string; ys: (number | null)[] }[], w: number, h: number) {
  const d = Math.min(2, devicePixelRatio || 1); cv.width = w * d; cv.height = h * d;
  const g = cv.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0);
  let lo = Infinity, hi = -Infinity;
  for (const m of marks) for (const y of m.ys) if (y !== null) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  if (hi - lo < 0.3) { hi += 0.3; lo -= 0.3; }
  g.strokeStyle = 'rgba(236,232,220,.15)'; g.beginPath(); g.moveTo(0, h - 0.5); g.lineTo(w, h - 0.5); g.stroke();
  for (const m of marks) {
    g.strokeStyle = m.color; g.lineWidth = 1.4; g.lineJoin = 'round'; g.beginPath();
    let pen = false;
    m.ys.forEach((y, k) => {
      if (y === null) { pen = false; return; }
      const px = (k / (m.ys.length - 1)) * w, py = h - 4 - ((y - lo) / (hi - lo)) * (h - 8);
      if (pen) g.lineTo(px, py); else g.moveTo(px, py);
      pen = true;
    });
    g.stroke();
  }
}
