import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { lineFromCard, ROLES, SOUNDS, TEMPLATES, type Card } from './bench/bank';
import { editHTML, formHTML, specKind, specRange, why } from './bench/describe';
import { mountEditor } from './bench/editor';
import * as engine from './bench/engine';
import { NOTE, parse, prettyNote, toHTML } from './bench/expr';
import { mount, sigil, spark } from './bench/graph';
import { compileLine, RES, SHAPES, TONES, type Kind, type Line } from './bench/lines';
import { AI_BRIEF, songText } from './bench/song';
import * as B from './bench/store';
import { C, S, T, type Lens, type Mark, type Take } from './bench/store';

const typing = (e: KeyboardEvent) => /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName);

function Seg<V extends string | number>({ value, options, onPick }: { value: V | null; options: [V, string][]; onPick: (v: V) => void }) {
  return <div className="seg">{options.map(([v, label]) => <button key={v} className={v === value ? 'on' : ''} onClick={() => onPick(v)}>{label}</button>)}</div>;
}

/** A button that opens a small menu under itself. */
function Menu({ className, label, title, children }: { className: string; label: ReactNode; title?: string; children: (close: () => void) => ReactNode }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setAt(null); };
    const t = setTimeout(() => addEventListener('mousedown', off));
    return () => { clearTimeout(t); removeEventListener('mousedown', off); };
  }, [at]);
  useLayoutEffect(() => { // keep it on screen
    const el = box.current; if (!el || !at) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight - 8) el.style.top = Math.max(8, innerHeight - 8 - r.height) + 'px';
    if (r.right > innerWidth - 8) el.style.left = Math.max(8, innerWidth - 8 - r.width) + 'px';
  }, [at]);
  return <>
    <button className={className} title={title} onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setAt(at ? null : { x: r.left, y: r.bottom + 4 }); }}>{label}</button>
    {at && <div className="pop" ref={box} style={{ left: at.x, top: at.y }} onClick={(e) => e.stopPropagation()}>{children(() => setAt(null))}</div>}
  </>;
}

/** Text that turns into a field when double-clicked. */
function Rename({ value, onDone }: { value: string; onDone: (v: string) => void }) {
  const [on, setOn] = useState(false);
  if (!on) return <span onDoubleClick={(e) => { e.stopPropagation(); setOn(true); }} title="double-click to rename">{value}</span>;
  return <input autoFocus defaultValue={value} onClick={(e) => e.stopPropagation()} onBlur={(e) => { onDone(e.target.value); setOn(false); }}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />;
}

function Spark({ marks, w, h }: { marks: Mark[]; w: number; h: number }) { // a small plot
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (cv.current) spark(cv.current, marks, w, h); }, [marks, w, h]);
  return <canvas ref={cv} style={{ width: w, height: h }} />;
}

// ---- top bar -----------------------------------------------------------------------------------------
const ago = (t: number) => { const d = (Date.now() - t) / 864e5; return d < 0.04 ? 'just now' : d < 1 ? 'today' : d < 2 ? 'yesterday' : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

function ProjectMenu({ onPaste }: { onPaste: () => void }) {
  return <Menu className="btn proj" title="your projects" label={<><b>{S.pname}</b><span className="kbd">▾</span></>}>{(close) => <>
    {[...B.projects].sort((a, b) => b.updated - a.updated).map((p) => {
      const cur = p.id === S.pid, d = cur ? S : p.data;
      return <div key={p.id} className={'it' + (cur ? ' on' : '')} onClick={() => { if (!cur) { B.openProject(p.id); close(); } }}>
        <Spark marks={B.thumbs(p)} w={84} h={30} />
        <div className="grow"><div>{cur ? <Rename value={S.pname} onDone={B.renameProject} /> : p.name}</div><div className="m">{d.lines.length} {d.lines.length === 1 ? 'line' : 'lines'} · {d.bpm} bpm · {cur ? 'open now' : ago(p.updated)}</div></div>
        {!cur && B.projects.length > 1 && <button className="x" title="delete this project" onClick={(e) => { e.stopPropagation(); if (confirm(`Delete “${p.name}” and its takes? This can't be undone.`)) B.removeProject(p.id); }}>×</button>}
      </div>;
    })}
    <div className="sep">new from a template</div>
    {TEMPLATES.map((t, i) => <div key={t.name} className="it" onClick={() => { B.newProject(i); close(); }}>{t.name}</div>)}
    <div className="sep">this project</div>
    <div className="it" onClick={() => { B.copyProject(); close(); }}>Duplicate it</div>
    <div className="it" onClick={() => { navigator.clipboard.writeText(songText(S.pname, S.bpm, S.bars, S.root, S.mode, S.lines)); B.set({ note: 'Copied this project as text.' }); close(); }}>Copy it as text</div>
    <div className="it" onClick={() => { onPaste(); close(); }}>Paste a song from AI…</div>
  </>}</Menu>;
}

function PasteSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState(''), [err, setErr] = useState(''), [copied, setCopied] = useState(false);
  const go = (asNew: boolean) => { const e = B.importSong(text, asNew); if (e) setErr(e); else onClose(); };
  return <div className="veil" onMouseDown={onClose}><div className="sheet panel" onMouseDown={(e) => e.stopPropagation()}>
    <span className="cond">Paste a song</span>
    <p>Ask any AI to write a song as lines, then paste its answer here. The instructions tell it the format, the math it can use and the sounds on offer. Add what you want at the end, like “the drop from a dark techno track, 140 bpm”.</p>
    <div className="acts"><button className="btn" onClick={() => { navigator.clipboard.writeText(AI_BRIEF); setCopied(true); }}>{copied ? 'Copied. Paste it to your AI' : 'Copy the instructions for AI'}</button></div>
    <textarea autoFocus spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} placeholder={'name: my song\ntempo: 150\n\nline: kick\nmath: A*e^(-λ*(x mod 1)) + c, x mod 1 < 1/2\nA = 2.6 (punch), λ = 12 (snap), c = -2 (floor)\nsound: sub kick'} />
    {err && <div className="err">{err}</div>}
    <div className="acts"><button className="btn chrome" disabled={!text.trim()} onClick={() => go(true)}>Open as a new project</button><button className="btn" disabled={!text.trim()} onClick={() => go(false)}>Add to this project</button><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button></div>
  </div></div>;
}

// ---- lines -------------------------------------------------------------------------------------------
/** The field a line is written in. Typeset until you click it; what you type is heard a moment later. */
function Source({ line, html, err }: { line: Line; html: string; err: boolean }) {
  const [text, setText] = useState(line.src);
  const [edit, setEdit] = useState(false);
  const timer = useRef(0);
  useEffect(() => setText(line.src), [line.id]);
  if (!edit && !err) return <>
    <div className={'expr can ' + line.kind} onClick={(e) => { e.stopPropagation(); setText(line.src); setEdit(true); }} dangerouslySetInnerHTML={{ __html: html }} />
    <span className="tag">click to edit</span></>;
  return <input className={'edit ' + line.kind} value={text} spellCheck={false} autoFocus={edit} onClick={(e) => e.stopPropagation()} onBlur={() => setEdit(false)}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
    onChange={(e) => { const v = e.target.value; setText(v); clearTimeout(timer.current); timer.current = window.setTimeout(() => B.patchLine(line.id, { src: v }), 140); }} />;
}

function SoundMenu({ line }: { line: Line }) {
  const file = useRef<HTMLInputElement>(null), glide = T.get(line.id)?.glide;
  return <>
    <Menu className="snd" title="the sound this line is tried with" label={<>{line.sample ? '♪ ' + line.sample.name : line.sound ?? 'custom'} ▾</>}>{(close) => <>
      {ROLES.map((r) => <div key={r}><div className="sep">{r}</div>
        {SOUNDS.filter((s) => s.role === r).map((s) => <div key={s.id} className={'it' + (s.id === line.sound ? ' on' : '')} onClick={() => { B.setSound(line.id, s.id); close(); }}>{s.name}</div>)}</div>)}
      <div className="sep">your own sound</div>
      {glide ? <div className="it off">a gliding line uses the sounds above</div>
        : <div className="it" onClick={() => { file.current?.click(); close(); }}>upload a sample…</div>}
    </>}</Menu>
    <input ref={file} type="file" accept="audio/*" hidden onClick={(e) => e.stopPropagation()} onChange={(e) => { const f = e.target.files?.[0]; if (f) B.upload(line.id, f); e.target.value = ''; }} />
  </>;
}

const KINDS: [Kind, string][] = [['math', 'math'], ['notes', 'notes'], ['code', 'code'], ['draw', 'a drawing']];

/** How the line is written. Picking another kind rewrites it, where that is possible. */
function KindMenu({ line }: { line: Line }) {
  return <Menu className="btn sm kind" title="how this line is written" label={<>✎ written as {KINDS.find((k) => k[0] === line.kind)![1]} ▾</>}>{(close) => <>
    <div className="sep">rewrite this line as</div>
    {KINDS.map(([k, name]) => { const no = B.cantConvert(line, k), cur = k === line.kind; return (
      <div key={k} className={'it' + (cur ? ' on' : no ? ' off' : '')} onClick={() => { if (!cur && !no) { B.convert(line.id, k); close(); } }}>
        <div><div>{name}</div>{!cur && <div className="m">{no || (k === 'notes' || k === 'draw' ? 'bakes in its edits and knobs' : 'keeps its edits')}</div>}</div></div>); })}
  </>}</Menu>;
}

const OPS: [B.Op, string, string][] = [
  ['silence', 'silence', 'make this stretch silent'], ['repeat', 'repeat', 'repeat this stretch to the end of the loop'], ['reverse', 'reverse', 'play this stretch backwards'],
  ['earlier', '←', 'move it a quarter beat earlier'], ['later', '→', 'move it a quarter beat later'], ['higher', '↑', 'move it one piano key up'], ['lower', '↓', 'move it one piano key down'],
  ['bend up', 'bend ↑', 'bend the middle of it up'], ['bend down', 'bend ↓', 'bend the middle of it down'],
];

function Editor({ line }: { line: Line }) {
  const c = C.get(line.id)!, t = T.get(line.id)!, cv = useRef<HTMLCanvasElement>(null), r = S.range, es = line.edits ?? [];
  useEffect(() => mountEditor(cv.current!), []);
  return <div className="ed" onClick={(e) => e.stopPropagation()}>
    <div className="tools">
      <KindMenu line={line} />
      <Seg value={S.tool} options={[['select', 'pick a stretch'], ['pencil', '✎ pencil']]} onPick={(tool) => B.set({ tool, range: tool === 'pencil' ? null : S.range })} />
      {S.tool === 'pencil' ? <>
        <button className={'btn sm' + (S.snap ? ' on' : '')} title="snap what you draw to piano keys" onClick={() => B.set({ snap: !S.snap })}>snap to keys</button>
        <span className="tip">drag in the box to draw · right-drag rubs out</span>
      </> : <>
        <div className={'seg' + (r ? '' : ' dis')}>{OPS.map(([op, label, title]) => <button key={op} title={title} disabled={!r} onClick={() => B.editOp(op)}>{label}</button>)}</div>
        <span className="tip">{r ? `beats ${+r[0].toFixed(2)} to ${+r[1].toFixed(2)} picked` : 'drag across the line to pick a stretch, then press a tool'}</span>
      </>}
    </div>
    <canvas ref={cv} className="edcv" />
    {es.length > 0 && <div className="edits">
      {es.map((e, i) => { const [html, tip] = editHTML(e, line.fn); return <span key={i} className="chip" title={tip}><i className="n">{i + 1}</i><span dangerouslySetInnerHTML={{ __html: html }} /><button title="undo this edit" onClick={() => B.removeEdit(i)}>×</button></span>; })}
      {es.length > 1 && <button className="clear" onClick={B.clearEdits}>clear all</button>}
    </div>}
    <div className="foot">
      <div className="knobs">
        {c.ids.filter((k) => line.nums[k]).map((k) => { const n = line.nums[k]; return (
          <label className="num" key={k}><span>{n.label && <>{n.label} </>}<b>{k}</b> = {+n.v.toFixed(2)}</span>
            <input type="range" min={n.min} max={n.max} step={n.step} value={n.v} onPointerDown={() => B.set({ hot: k })} onPointerUp={() => B.set({ hot: '' })}
              onChange={(e) => B.setNum(line.id, k, +e.target.value)} /></label>); })}
        <label className="num lvl"><span>level</span><input type="range" min={0} max={1} step={0.01} value={line.gain} onChange={(e) => B.patchLine(line.id, { gain: +e.target.value })} /></label>
      </div>
      <div className="side">
        <div className="facts">{specKind(line, c, t)} · {specRange(t)} · sends as {!t.segs.length ? 'nothing yet' : t.midi ? 'MIDI + WAV' : 'WAV'}</div>
        <div className="acts"><button className="btn sm" onClick={() => B.copyLine(line.id)}>copy line</button><button className="btn sm" onClick={() => B.saveToBank(line.id)}>save to bank</button><button className="btn sm del" onClick={() => B.removeLine(line.id)}>remove line</button></div>
      </div>
    </div>
  </div>;
}

function Bead({ line }: { line: Line }) {
  return <span className="bead" style={{ color: line.color }} title="click to mute · alt-click to hear it alone"
    onClick={(e) => { e.stopPropagation(); if (e.altKey) B.solo(line.id); else B.patchLine(line.id, { mute: !line.mute }); }} />;
}

function Row({ l, i }: { l: Line; i: number }) {
  const c = C.get(l.id)!, t = T.get(l.id)!, sel = l.id === S.sel, view = l.kind === 'draw' ? 'math' : l.kind, html = formHTML(l, c, t, view, sel ? S.hot : '');
  const mini = useMemo(() => [{ color: l.color, ys: Array.from({ length: 140 }, (_, k) => { const v = t.y[Math.floor((k / 140) * t.n)]; return v === v ? v : null; }) }], [t, l.color]);
  return <div className={'row' + (sel ? ' sel' : '') + (l.mute ? ' muted' : '')} onClick={() => B.select(l.id)}>
    <div className="head"><span className="idx">{String(i + 1).padStart(2, '0')}</span><Bead line={l} />
      <span className="name"><Rename value={l.name} onDone={(v) => v.trim() && B.patchLine(l.id, { name: v.trim() })} /></span><SoundMenu line={l} /></div>
    <Spark marks={mini} w={120} h={30} />
    <div className="exprwrap">
      {sel && l.kind !== 'draw' ? <Source line={l} html={html} err={!!c.err} /> : <div className={'expr ' + view} dangerouslySetInnerHTML={{ __html: html }} />}
      {!sel && (l.edits?.length ?? 0) > 0 && <span className="tag">+ {l.edits!.length} {l.edits!.length === 1 ? 'edit' : 'edits'}</span>}
    </div>
    {sel && c.err && c.err !== 'empty' && <div className="err">{c.err} · still playing the last version that worked</div>}
    {sel && <Editor key={l.id} line={l} />}
  </div>;
}

function Rows() { return <div className="rows">{S.lines.map((l, i) => <Row key={l.id} l={l} i={i} />)}</div>; }

// ---- bank and takes ------------------------------------------------------------------------------------
function CardView({ card }: { card: Card }) {
  const { marks, html } = useMemo(() => {
    const l = lineFromCard(card, []), f = compileLine(l, () => 16).f, start = /len/.test(card.src) ? 12 : 0;
    let html = `<span class="mono">${prettyNote(card.src)}</span>`;
    if (card.kind === 'math') try { const p = parse(card.src); html = toHTML(p.body); } catch { /* show the source */ }
    return { marks: [{ color: '#ece8dc', ys: Array.from({ length: 200 }, (_, k) => f(start + (k / 200) * 3.999)) }], html };
  }, [card]);
  return <div className="card" title="click to add it as a line" onMouseEnter={() => B.setPreview(card)} onMouseLeave={() => B.setPreview(null)} onClick={() => B.addCard(card)}>
    <Spark marks={marks} w={164} h={40} />
    <div className="n"><span>{card.name}</span><u>{card.mine ? <button title="remove from your bank" onClick={(e) => { e.stopPropagation(); B.removeCard(card.id); }}>remove</button> : card.role}</u></div>
    <div className="e" dangerouslySetInnerHTML={{ __html: html }} />
  </div>;
}

function Tile({ take, i }: { take: Take; i: number }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => { if (cv.current) sigil(cv.current, take.marks); }, [take.marks]);
  return <div className={'tile' + (B.takeLive(take) ? ' live' : '') + (take.stack ? ' stack' : '') + (over ? ' over' : '')}
    draggable={!take.stack} onDragStart={(e) => e.dataTransfer.setData('text/take', take.id)}
    onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={(e) => { e.preventDefault(); setOver(false); B.stackTakes(e.dataTransfer.getData('text/take'), take.id); }}
    onClick={() => B.toggleTake(take.id)} title={take.stack ? 'a stack: its takes play together' : `${take.bars} bars at ${take.bpm} bpm`}>
    <canvas ref={cv} />
    <div className="n"><Rename value={take.name} onDone={(v) => B.renameTake(take.id, v)} /></div>
    <div className="p">{take.stack ? `${take.stack.length} takes` : `pad ${i + 1}`}</div>
    <div className="acts" onClick={(e) => e.stopPropagation()}>
      {!take.stack && <button title="put this take's lines back on the bench" onClick={() => B.loadTake(take.id)}>load</button>}
      <button title="delete" onClick={() => B.removeTake(take.id)}>×</button>
    </div>
  </div>;
}

function Tray() {
  const takes = B.takesHere(), list = B.cards();
  return <div className="tray panel">
    <div className="ttl"><span className="cond">{S.tray === 'bank' ? 'Bank' : 'Takes'}</span><Seg value={S.tray} options={[['bank', 'bank'], ['takes', `takes${takes.length ? ' · ' + takes.length : ''}`]]} onPick={(tray) => B.set({ tray })} /></div>
    {S.tray === 'bank' ? <>
      <div className="chips">{(['all', ...ROLES, 'mine'] as const).map((r) => <i key={r} className={r === S.role ? 'on' : ''} onClick={() => B.set({ role: r })}>{r}</i>)}</div>
      <div className="bank" onMouseLeave={() => B.setPreview(null)}>
        {list.map((c) => <CardView key={c.id} card={c} />)}
        {!list.length && <div className="empty">Nothing here yet. Open a line and press “to bank” to keep it as a card.</div>}
      </div>
      <div className="hint">{engine.X.soundOn ? 'hover a card to hear it over the loop · click to add it' : 'click a card to add it · turn sound on to hear cards on hover'}</div>
    </> : <>
      {takes.length ? <div className="tiles">{takes.map((tk, i) => <Tile key={tk.id} take={tk} i={i} />)}</div>
        : <div className="empty">Press Record to capture one pass of the loop, exactly as you hear it. Mute lines first to record just one.</div>}
      <div className="hint">click a take to play it · drag one onto another to stack</div>
    </>}
  </div>;
}

// ---- the page ------------------------------------------------------------------------------------------
const FIG = { pitch: 'Fig. 01 Pitch over time', shape: 'Fig. 02 Loudness over time', tone: 'Fig. 03 Harmonics' };

export function App() {
  B.useBench();
  const cv = useRef<HTMLCanvasElement>(null);
  const [, tick] = useState(0), [paste, setPaste] = useState(false);
  useEffect(() => mount(cv.current!, () => {}), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) { if (k === 'z') { e.preventDefault(); if (e.shiftKey) B.redo(); else B.undo(); } else if (k === 'y') { e.preventDefault(); B.redo(); } return; }
      if (e.code === 'Space') { e.preventDefault(); engine.toggle(); tick((n) => n + 1); }
      else if (k === 'r') B.toggleRecord();
      else if (k === 'escape') setPaste(false);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const sel = B.selected(), c = C.get(sel.id)!, t = T.get(sel.id)!, X = engine.X;
  const tonePreset = Object.keys(TONES).find((k) => TONES[k].every((v, i) => Math.abs(v - sel.tone[i]) < 0.005)) ?? null;

  return <div className="app">
    <div className="bar panel">
      <span className="cond mark">Sound Bench</span>
      <ProjectMenu onPaste={() => setPaste(true)} />
      <button className="btn chrome" onClick={() => { engine.toggle(); tick((n) => n + 1); }}>{X.playing ? 'Pause' : 'Play'}<span className="kbd">space</span></button>
      <button className={'btn' + (X.soundOn ? ' on' : '')} onClick={() => engine.setSound(!X.soundOn).then(() => tick((n) => n + 1), (e) => B.set({ note: 'The browser would not start audio: ' + e.message }))}>{X.soundOn ? 'Sound on' : 'Sound off'}</button>
      <button className={'btn rec' + (S.rec ? ' on' : '')} onClick={() => B.toggleRecord()}><i />{S.rec ? 'Recording one loop' : 'Record'}<span className="kbd">R</span></button>
      <button className="btn" disabled={!B.canUndo()} onClick={B.undo}>Undo<span className="kbd">ctrl Z</span></button>
      <label className="read"><input type="number" key={S.pid + S.bpm} defaultValue={S.bpm} onBlur={(e) => B.setBpm(+e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /> bpm</label>
      <span className="read">
        <select value={S.root} onChange={(e) => B.set({ root: +e.target.value })}>{NOTE.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>
        <select value={S.mode} onChange={(e) => B.set({ mode: e.target.value as 'minor' | 'major' })}><option>minor</option><option>major</option></select>
      </span>
      <Seg value={S.bars} options={[[4, '4'], [8, '8'], [16, '16']]} onPick={B.setBars} />
      <span className="read">bars</span>
      <div className="grow" />
      <div className="haz" />
      <button className="btn send" onClick={B.send}>Send to Logic</button>
    </div>

    <div className="stage panel">
      <div className="fig"><span className="cond">{FIG[S.lens]}{S.lens === 'pitch' ? '' : ' · ' + sel.name}</span></div>
      <div className="lens">
        {S.lens === 'shape' && <Seg value={sel.shape} options={SHAPES.map((s) => [s, s])} onPick={(shape) => B.patchLine(sel.id, { shape })} />}
        {S.lens === 'tone' && <Seg value={tonePreset} options={Object.keys(TONES).map((k) => [k, k])} onPick={(k) => B.patchLine(sel.id, { tone: [...TONES[k]] })} />}
        <button className={'btn sm' + (S.keys ? ' on' : '')} onClick={() => B.set({ keys: !S.keys })}>piano keys</button>
        <Seg value={S.win} options={[[8, '2 bars'], [0, 'whole loop']]} onPick={(win) => B.set({ win })} />
        <Seg<Lens> value={S.lens} options={[['pitch', 'Pitch'], ['shape', 'Shape'], ['tone', 'Tone']]} onPick={(lens) => B.set({ lens })} />
      </div>
      <canvas ref={cv} />
    </div>

    <div className="why panel"><span className="lbl">Why</span><span className="say">{S.preview ? `Previewing “${S.preview.name}”. ${S.preview.why ?? ''}` : why(sel, c, t, S.lens)}</span>{S.note && <span className="note">{S.note}</span>}</div>

    <div className="main" style={{ gridTemplateColumns: `minmax(0,1fr) 8px ${S.bankW}px` }}>
      <div className="lines panel">
        <div className="ttl"><span className="cond">Lines</span><span className="tip">click a line to open it</span></div>
        <Rows />
        <div className="add">
          <button className="btn" onClick={() => B.set({ tray: 'bank' })}>+ from bank</button>
          <Menu className="btn" label="+ type">{(close) => (['math', 'notes', 'code'] as Kind[]).map((k) => <div key={k} className="it" onClick={() => { B.addLine(k); close(); }}>{k}</div>)}</Menu>
          <button className="btn" onClick={() => B.addLine('draw')}>+ draw</button>
          <span className="grow" />
          <button className="btn" onClick={() => setPaste(true)}>paste a song from AI</button>
        </div>
      </div>
      <div className="split" title="drag to resize" onPointerDown={(e) => { e.preventDefault(); const mv = (ev: PointerEvent) => B.set({ bankW: Math.round(Math.min(Math.max(240, innerWidth - 420), Math.max(240, innerWidth - ev.clientX - 14))) }); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }} />
      <Tray />
    </div>
    {paste && <PasteSheet onClose={() => setPaste(false)} />}
  </div>;
}
