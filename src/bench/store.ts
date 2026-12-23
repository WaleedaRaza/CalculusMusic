// Everything on the bench, and every way to change it.
import { useSyncExternalStore } from 'react';
import { CARDS, lineFromCard, ROLES, soundOf, TEMPLATES, type Card, type Role } from './bank';
import * as engine from './engine';
import { download, midi, midiNotes, renderLoop, wav, zip } from './files';
import { mathJS, yToNote } from './expr';
import { COLORS, compileLine, DRAW_RES, RES, tabulate, TONES, type Compiled, type Edit, type Kind, type Line, type Table } from './lines';
import { parseSong, type Song } from './song';

export interface Mark { color: string; ys: (number | null)[] }
export interface Take {
  id: string; name: string; bars: number; bpm: number; sr: number; made: number; project?: string;
  audio?: Float32Array; marks: Mark[]; lines: Line[]; stack?: string[];
}
export type View = 'math' | 'notes' | 'code';
export type Lens = 'pitch' | 'shape' | 'tone';
export interface Data { bpm: number; bars: number; root: number; mode: 'minor' | 'major'; lines: Line[]; sel: string; view: View; keys: boolean; win: number }
export interface Project { id: string; name: string; updated: number; data: Data }

const uid = () => Math.random().toString(36).slice(2, 9);
const allCards = () => [...CARDS, ...S.mine];

function fromTemplate(i: number): Data {
  const t = TEMPLATES[i] ?? TEMPLATES[0], lines: Line[] = [];
  for (const name of t.cards) lines.push(lineFromCard(CARDS.find((c) => c.name === name)!, lines));
  return { bpm: t.bpm, bars: 4, root: 0, mode: 'minor', lines, sel: lines[0].id, view: 'math', keys: false, win: 8 };
}

export const S = {
  ...fromTemplate(0),
  pid: '', pname: '',
  takes: [] as Take[], mine: [] as Card[],
  drawing: false, rec: false, note: '',
  lens: 'pitch' as Lens, hot: '',
  range: null as [number, number] | null, tool: 'select' as 'select' | 'pencil', snap: false, bankW: 380, tray: 'bank' as 'bank' | 'takes', role: 'all' as Role | 'all' | 'mine',
  preview: null as Line | null,
};
export let projects: Project[] = [];
export const C = new Map<string, Compiled>();
export const T = new Map<string, Table>();
const good = new Map<string, Compiled>(); // the last version of each line that could be read

let ver = 0;
const subs = new Set<() => void>();
export const bump = () => { ver++; subs.forEach((f) => f()); };
export const useBench = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver);

// ---- saving ----------------------------------------------------------------------------------------
const KEY = 'sound-bench.v2', BANK = 'sound-bench.bank.v1';
const UI = 'sound-bench.ui.v1';
const data = (): Data => structuredClone({ bpm: S.bpm, bars: S.bars, root: S.root, mode: S.mode, lines: S.lines, sel: S.sel, view: S.view, keys: S.keys, win: S.win });
let saveT = 0;
function save() {
  const p = projects.find((x) => x.id === S.pid);
  if (p) { p.data = data(); p.name = S.pname; p.updated = Date.now(); }
  clearTimeout(saveT);
  saveT = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify({ cur: S.pid, projects })); localStorage.setItem(BANK, JSON.stringify(S.mine)); localStorage.setItem(UI, JSON.stringify({ bankW: S.bankW, snap: S.snap })); } catch { /* storage full or blocked */ } }, 300);
}

// ---- undo ------------------------------------------------------------------------------------------
let past: string[] = [], future: string[] = [], lastTag = '', lastAt = 0;
/** Remember the bench as it is now. Quick repeats of the same change (a slider drag) count as one step. */
function mark(tag: string) {
  const now = Date.now();
  if (tag === lastTag && now - lastAt < 900) { lastAt = now; return; }
  lastTag = tag; lastAt = now;
  past.push(JSON.stringify(data())); if (past.length > 120) past.shift();
  future = [];
}
function restore(json: string) { Object.assign(S, JSON.parse(json)); S.drawing = false; S.range = null; lastTag = ''; engine.rebase(() => { engine.X.bpm = S.bpm; engine.X.beats = S.bars * 4; }); recompile(); }
export const canUndo = () => past.length > 0;
export function undo() { const j = past.pop(); if (!j) return; future.push(JSON.stringify(data())); restore(j); }
export function redo() { const j = future.pop(); if (!j) return; past.push(JSON.stringify(data())); restore(j); }

// ---- lines -----------------------------------------------------------------------------------------
const len = () => S.bars * 4;
export const selected = () => S.lines.find((l) => l.id === S.sel) ?? S.lines[0];

function voice(l: Line, t: Table) {
  return { id: l.id, y: t.y, env: t.env, on: t.on, tone: l.tone, gain: l.gain, mute: l.mute, smpId: l.sample?.id, root: t.segs[0]?.y0 ?? 0 };
}
function push() {
  const ls = S.preview ? [...S.lines, S.preview] : S.lines;
  engine.setVoices(ls.filter((l) => T.has(l.id)).map((l) => voice(l, T.get(l.id)!)));
}
const tab = (l: Line) => { const c = C.get(l.id)!; T.set(l.id, tabulate(l, c.err ? good.get(l.id) ?? c : c, len())); };
/** Re-sample every line. Cheap enough to run on each slider tick. */
export function retab() { for (const l of S.lines) tab(l); push(); save(); bump(); }
/** Re-read every line's source, then re-sample. A line with a mistake keeps playing its last good version. */
export function recompile() {
  C.clear(); T.clear();
  for (const l of S.lines) {
    l.nums ??= {}; l.edits ??= [];
    if (l.ys) { if (l.ys.some((v) => v !== null)) l.edits.unshift({ t: 'draw', ys: l.ys, snap: l.snap }); delete l.ys; delete l.snap; } // saves from before edits existed
    const c = compileLine(l, len);
    C.set(l.id, c);
    if (!c.err) good.set(l.id, c);
    if (l.kind === 'math' && c.parsed?.fn) l.fn = c.parsed.fn;
    for (const id of c.ids) if (!l.nums[id]) l.nums[id] = { v: 1, min: 0, max: 10, step: 0.1 };
  }
  if (S.preview) { C.set(S.preview.id, compileLine(S.preview, len)); tab(S.preview); }
  if (!S.lines.some((l) => l.id === S.sel)) S.sel = S.lines[0].id;
  retab();
}

export function set(patch: Partial<typeof S>) { Object.assign(S, patch); save(); bump(); }
export function setBars(bars: number) { mark('bars'); engine.rebase(() => { S.bars = bars; engine.X.beats = bars * 4; }); retab(); }
export function setBpm(bpm: number) { bpm = Math.min(300, Math.max(40, Math.round(bpm) || 150)); mark('bpm'); engine.rebase(() => { S.bpm = bpm; engine.X.bpm = bpm; }); save(); bump(); }
export function setNum(id: string, k: string, v: number) { const l = S.lines.find((x) => x.id === id); if (!l?.nums[k]) return; mark('num' + id + k); l.nums[k].v = v; retab(); }
export function patchLine(id: string, p: Partial<Line>) {
  const l = S.lines.find((x) => x.id === id);
  if (!l) return;
  mark('line' + id + Object.keys(p).join());
  Object.assign(l, p);
  if ('shape' in p || 'tone' in p) { const s = soundOf(l.sound); if (s && (s.shape !== l.shape || s.tone.some((v, i) => v !== l.tone[i]))) l.sound = undefined; }
  if ('src' in p) recompile(); else retab();
}
export function setSound(id: string, sound: string) {
  const s = soundOf(sound), l = S.lines.find((x) => x.id === id);
  if (!s || !l) return;
  mark('sound' + id);
  Object.assign(l, { sound: s.id, shape: s.shape, tone: [...s.tone], sample: undefined });
  retab();
}
export function solo(id: string) {
  const only = S.lines.every((l) => l.mute === (l.id !== id));
  S.lines.forEach((l) => { l.mute = only ? false : l.id !== id; });
  retab();
}
function place(l: Line) { S.lines.push(l); S.sel = l.id; S.range = null; S.lens = 'pitch'; recompile(); return l; }
export function addLine(kind: Kind) {
  mark('add');
  const used = new Set(S.lines.map((l) => l.fn)), fn = [...'FGHJMNPQSTUVW'].find((c) => !used.has(c)) ?? 'F';
  const names = new Set(S.lines.map((l) => l.name));
  let i = S.lines.length + 1; while (names.has('line ' + i)) i++;
  const src = { math: `${fn}(x) = sin(pi*x/2)/2`, notes: 'C3 Eb3 G3 Bb3', code: 'x => floor(x) % 2 ? 7/12 : 0', draw: '' }[kind];
  const l: Line = { id: uid(), name: 'line ' + i, fn, color: COLORS[S.lines.length % COLORS.length], kind, src, shape: kind === 'math' ? 'hold' : 'pluck', tone: [...TONES.soft], gain: 0.35, mute: false, nums: {} };
  if (kind === 'draw') { l.shape = 'hold'; S.tool = 'pencil'; }
  return place(l);
}
export function addCard(c: Card) { mark('add'); setPreview(null); return place(lineFromCard(c, S.lines)); }
export function copyLine(id: string) {
  const l = S.lines.find((x) => x.id === id);
  if (!l) return;
  mark('add');
  place({ ...structuredClone(l), id: uid(), name: l.name + ' copy', color: COLORS[S.lines.length % COLORS.length] });
}
export function removeLine(id: string) {
  if (S.lines.length < 2) return;
  mark('remove');
  const i = S.lines.findIndex((l) => l.id === id);
  S.lines.splice(i, 1);
  S.sel = S.lines[Math.max(0, i - 1)].id; S.range = null;
  recompile();
}
export function select(id: string) { if (id !== S.sel) set({ sel: id, range: null, hot: '', tool: S.lines.find((l) => l.id === id)?.kind === 'draw' ? 'pencil' : 'select' }); }

// ---- editing a stretch -------------------------------------------------------------------------------
const edits = (l: Line) => (l.edits ??= []);
/** Draw cells a..b on the selected line with the pencil. y = null rubs the drawing out, showing the line underneath. */
export function paint(id: string, a: number, ya: number | null, b: number, yb: number | null) {
  const l = S.lines.find((x) => x.id === id);
  if (!l) return;
  mark('paint' + id);
  const es = edits(l), need = S.bars * 4 * DRAW_RES;
  let d = es[es.length - 1];
  if (d?.t !== 'draw' || !!d.snap !== S.snap) { if (ya === null && yb === null) return; d = { t: 'draw', ys: [], snap: S.snap }; es.push(d); }
  while (d.ys.length < need) d.ys.push(null);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  for (let k = lo; k <= hi; k++) {
    if (k < 0 || k >= d.ys.length) continue;
    const t = a === b ? 1 : (k - a) / (b - a);
    const y = ya === null || yb === null ? yb : ya + (yb - ya) * t;
    d.ys[k] = y === null ? null : S.snap ? Math.round(y * 12) / 12 : y;
  }
  C.set(l.id, compileLine(l, len));
  if (!C.get(l.id)!.err) good.set(l.id, C.get(l.id)!);
  retab();
}
export type Op = 'silence' | 'repeat' | 'reverse' | 'earlier' | 'later' | 'higher' | 'lower' | 'bend up' | 'bend down';
/** Apply a tool to the selected stretch of the selected line. Nudges pressed again adjust the same edit. */
export function editOp(op: Op) {
  const l = selected(), r = S.range;
  if (!r) return;
  const [a, b] = r, es = edits(l), last = es[es.length - 1];
  mark('edit' + op + a + b);
  if (op === 'silence' || op === 'repeat' || op === 'reverse') { es.push({ t: op, a, b }); if (op !== 'reverse') S.range = null; }
  else if (op === 'bend up' || op === 'bend down') {
    const dh = (op === 'bend up' ? 2 : -2) / 12;
    if (last?.t === 'bend' && last.a === a && last.b === b) { last.h = +(last.h + dh).toFixed(4); if (!last.h) es.pop(); } else es.push({ t: 'bend', a, b, h: dh });
  } else {
    const dx = op === 'earlier' ? -0.25 : op === 'later' ? 0.25 : 0, dy = (op === 'higher' ? 1 : op === 'lower' ? -1 : 0) / 12;
    // the highlight follows the stretch as it moves
    if (last?.t === 'move' && Math.abs(last.a + last.dx - a) < 1e-6 && Math.abs(last.b + last.dx - b) < 1e-6) { last.dx += dx; last.dy = +(last.dy + dy).toFixed(4); if (!last.dx && !last.dy) es.pop(); }
    else es.push({ t: 'move', a, b, dx, dy });
    S.range = [a + dx, b + dx];
  }
  recompile();
}
export function removeEdit(i: number) { const l = selected(); mark('unedit'); edits(l).splice(i, 1); recompile(); }
export function clearEdits() { const l = selected(); mark('unedit'); l.edits = []; recompile(); }

/** Why a line can't be rewritten as another kind, or '' if it can. */
export function cantConvert(l: Line, to: Kind): string {
  const t = T.get(l.id), c = C.get(l.id);
  if (to === l.kind) return '';
  if (c?.err) return 'fix the line first';
  if (to === 'draw') return t?.segs.length ? '' : 'the line is silent';
  if (to === 'code') return l.kind === 'draw' ? 'a drawing has no formula' : '';
  if (to === 'notes') return !t?.segs.length ? 'the line is silent' : t.glide ? 'it glides, and notes are flat' : t.segs.every((g) => g.a % (RES / 4) === 0 && g.b % (RES / 4) === 0) ? '' : 'its notes are off the ¼-beat grid';
  const p = c?.pattern;
  return l.kind === 'notes' && p && p.evs.every((e, i) => Math.abs(e.s - (i * p.len) / p.evs.length) < 1e-6 && Math.abs(e.e - ((i + 1) * p.len) / p.evs.length) < 1e-6) ? '' : l.kind === 'notes' ? 'only evenly spaced notes have a simple formula' : 'no formula can be worked out from this';
}
/** Rewrite a line as another kind. To notes or to a drawing bakes in its edits and knobs. */
export function convert(id: string, to: Kind) {
  const l = S.lines.find((x) => x.id === id), t = T.get(id), c = C.get(id);
  if (!l || !t || !c || cantConvert(l, to)) return;
  mark('convert');
  if (to === 'code') l.src = l.kind === 'math' ? mathJS(c.parsed!) : `seq("${l.src}")`;
  else if (to === 'math') { const p = c.pattern!, per = p.evs.length / p.len; l.src = `${l.fn}(x) = {${p.evs.map((e) => yToNote(e.y).replace('♭', 'b')).join(', ')}}[${per === 1 ? 'x' : per % 1 === 0 ? per + 'x' : `x/${+(1 / per).toFixed(4)}`}]`; }
  else if (to === 'notes') {
    const bars: string[] = [], q = RES / 4;
    for (let bar = 0; bar < S.bars; bar++) {
      const slots: string[] = [];
      for (let k = 0; k < 16; k++) { const i = (bar * 16 + k) * q, g = t.segs.find((s) => s.a <= i && i < s.b); slots.push(!g ? '~' : g.a === i ? yToNote(g.y0).replace('♭', 'b') : '_'); }
      // halve the grid while every other slot only holds or rests after a rest
      let step = 1; while (step < 16 && slots.every((v, k) => k % (step * 2) === 0 || (k % (step * 2) === step ? v === '_' || (v === '~' && slots[k - step] === '~') : true))) step *= 2;
      bars.push(slots.filter((_, k) => k % step === 0).join(' '));
    }
    l.src = bars.join(' | '); l.edits = []; l.nums = {};
  } else {
    const ys: (number | null)[] = [];
    for (let k = 0; k < S.bars * 4 * DRAW_RES; k++) { const v = t.y[k * (RES / DRAW_RES)]; ys.push(v === v ? v : null); }
    l.src = ''; l.nums = {}; l.edits = [{ t: 'draw', ys, snap: !t.glide }];
  }
  l.kind = to; l.why = undefined;
  recompile();
}

// ---- bank ------------------------------------------------------------------------------------------
export const cards = () => (S.role === 'all' ? allCards() : S.role === 'mine' ? S.mine : allCards().filter((c) => c.role === S.role));
/** Hear a card over the loop without adding it. */
export function setPreview(c: Card | null) {
  if (!c && !S.preview) return;
  if (S.preview) { C.delete(S.preview.id); T.delete(S.preview.id); }
  S.preview = c ? { ...lineFromCard(c, S.lines), id: '__preview' } : null;
  if (S.preview) { C.set('__preview', compileLine(S.preview, len)); tab(S.preview); }
  push(); bump();
}
export function saveToBank(id: string) {
  const l = S.lines.find((x) => x.id === id);
  if (!l || l.kind === 'draw') { set({ note: 'A drawn line can\'t be saved as a card yet.' }); return; }
  const role = soundOf(l.sound)?.role ?? ROLES[2], src = l.kind === 'math' ? l.src.replace(/^\s*[^\s(]+\(\s*x\s*\)\s*=\s*/, '') : l.src;
  const used = Object.fromEntries(Object.entries(l.nums).filter(([k]) => C.get(l.id)?.ids.includes(k)));
  S.mine.push({ id: uid(), name: l.name[0].toUpperCase() + l.name.slice(1), role, kind: l.kind, src, nums: structuredClone(used), sound: l.sound ?? 'square pluck', gain: l.gain, mine: true });
  set({ note: `Saved “${l.name}” to your bank.`, tray: 'bank', role: 'mine' });
}
export function removeCard(id: string) { S.mine = S.mine.filter((c) => c.id !== id); save(); bump(); }

// ---- projects --------------------------------------------------------------------------------------
function open(p: Project) {
  for (const t of S.takes) engine.stopTake(t.id);
  Object.assign(S, structuredClone(p.data), { pid: p.id, pname: p.name, drawing: false, range: null, preview: null, note: '' });
  past = []; future = []; lastTag = ''; good.clear();
  engine.rebase(() => { engine.X.bpm = S.bpm; engine.X.beats = S.bars * 4; });
  recompile();
}
export function openProject(id: string) { const p = projects.find((x) => x.id === id); if (p && p.id !== S.pid) { save(); open(p); } }
function create(name: string, d: Data) {
  save();
  const names = new Set(projects.map((p) => p.name));
  let n = name, i = 2; while (names.has(n)) n = `${name} ${i++}`;
  const p: Project = { id: uid(), name: n, updated: Date.now(), data: d };
  projects.push(p); open(p);
  return p;
}
export const newProject = (template: number) => create(TEMPLATES[template].name.split(' · ')[0].toLowerCase(), fromTemplate(template));
export const copyProject = () => create(S.pname + ' copy', data());
export function renameProject(name: string) { if (name.trim()) { S.pname = name.trim(); save(); bump(); } }
export function removeProject(id: string) {
  if (projects.length < 2) return;
  projects = projects.filter((p) => p.id !== id);
  for (const t of S.takes.filter((x) => x.project === id)) drop(t.id);
  S.takes = S.takes.filter((x) => x.project !== id);
  if (S.pid === id) open([...projects].sort((a, b) => b.updated - a.updated)[0]); else { save(); bump(); }
}
/** Bring in a pasted song: as a new project, or added to this one. */
export function importSong(text: string, asNew: boolean): string {
  let song: Song;
  try { song = parseSong(text); } catch (e) { return (e as Error).message; }
  if (asNew) {
    create(song.name ?? 'pasted song', { bpm: Math.min(300, Math.max(40, Math.round(song.bpm ?? 150))), bars: song.bars ?? 4, root: song.root ?? 0, mode: song.mode ?? 'minor', lines: song.lines, sel: song.lines[0].id, view: 'math', keys: false, win: 8 });
  } else {
    mark('paste');
    for (const l of song.lines) { l.color = COLORS[S.lines.length % COLORS.length]; S.lines.push(l); }
    S.sel = song.lines[0].id;
    recompile();
  }
  const bad = S.lines.filter((l) => C.get(l.id)?.err).length;
  set({ note: `Brought in ${song.lines.length} lines${bad ? `; ${bad} couldn't be read yet` : ''}.` });
  return '';
}
/** Each project's lines, sampled small, for the switcher's mini graphs. */
export function thumbs(p: Project): Mark[] {
  const d = p.id === S.pid ? data() : p.data, n = d.bars * 4;
  return d.lines.filter((l) => !l.mute).map((l) => { const c = compileLine(l, () => n); return { color: l.color, ys: Array.from({ length: 160 }, (_, k) => c.f((k / 160) * Math.min(n, 16))) }; });
}

// ---- takes and samples -------------------------------------------------------------------------------
let db: Promise<IDBDatabase> | null = null;
const idb = () => (db ??= new Promise((res, rej) => {
  const r = indexedDB.open('sound-bench', 2);
  r.onupgradeneeded = () => { for (const s of ['takes', 'samples']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
const put = (store: string, v: unknown) => idb().then((d) => d.transaction(store, 'readwrite').objectStore(store).put(v)).catch(() => {});
const keep = (t: Take) => put('takes', t);
const drop = (id: string) => idb().then((d) => d.transaction('takes', 'readwrite').objectStore('takes').delete(id)).catch(() => {});
const all = <V>(store: string) => idb().then((d) => new Promise<V[]>((res) => { const r = d.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result as V[]); r.onerror = () => res([]); }));

/** Use an uploaded sound for a line of held notes. Its first note plays the file unchanged. */
export async function upload(id: string, file: File) {
  const l = S.lines.find((x) => x.id === id);
  if (!l) return;
  try {
    const s = await engine.decode(file), sid = uid();
    engine.setSample(sid, s); put('samples', { id: sid, name: file.name, ...s });
    mark('sound' + id);
    l.sample = { id: sid, name: file.name.replace(/\.\w+$/, '') }; l.sound = undefined;
    retab();
  } catch { set({ note: `The browser couldn't read “${file.name}” as audio.` }); }
}

export const takesHere = () => S.takes.filter((t) => !t.project || t.project === S.pid);
function marks(): Mark[] {
  const span = Math.min(S.bars * 4, 16) * RES;
  return S.lines.filter((l) => !l.mute && T.get(l.id)?.segs.length).map((l) => {
    const t = T.get(l.id)!;
    return { color: l.color, ys: Array.from({ length: 360 }, (_, k) => { const v = t.y[Math.floor((k / 360) * span)]; return v === v ? v : null; }) };
  });
}
export async function toggleRecord() {
  if (S.rec) { engine.cancelRecord(); return; }
  const lines = S.lines.filter((l) => !l.mute && T.get(l.id)?.segs.length);
  if (!lines.length) { set({ note: 'Nothing is sounding, so there is nothing to record.' }); return; }
  const snap = { lines: structuredClone(lines), bars: S.bars, bpm: S.bpm, marks: marks(), project: S.pid };
  set({ rec: true, note: '' });
  let r: Awaited<ReturnType<typeof engine.record>> = null;
  try { r = await engine.record(); } catch (e) { S.note = 'The browser would not start audio: ' + (e as Error).message; }
  S.rec = false;
  if (r) {
    const base = lines.length > 2 ? `${lines[0].name} + ${lines.length - 1}` : lines.map((l) => l.name).join(' + ');
    const n = takesHere().filter((t) => t.name.replace(/ \d+$/, '') === base).length + 1;
    const take: Take = { id: uid(), name: `${base} ${n}`, made: Date.now(), sr: r.sr, audio: r.audio, ...snap };
    S.takes.push(take); keep(take); S.tray = 'takes';
  }
  bump();
}
export function renameTake(id: string, name: string) { const t = S.takes.find((x) => x.id === id); if (t && name.trim()) { t.name = name.trim(); keep(t); bump(); } }
export function removeTake(id: string) {
  engine.stopTake(id);
  S.takes = S.takes.filter((t) => t.id !== id);
  drop(id);
  for (const t of S.takes) if (t.stack?.includes(id)) { t.stack = t.stack.filter((x) => x !== id); t.marks = stackMarks(t.stack); keep(t); }
  bump();
}
const members = (t: Take): Take[] => (t.stack ? t.stack.map((id) => S.takes.find((x) => x.id === id)).filter((x): x is Take => !!x && !!x.audio) : [t]);
const stackMarks = (ids: string[]) => ids.flatMap((id) => S.takes.find((x) => x.id === id)?.marks ?? []);
export const takeLive = (t: Take) => { const m = members(t); return m.length > 0 && m.every((x) => engine.takeOn(x.id)); };
/** Start or stop a take. A stack starts all of its takes together. */
export async function toggleTake(id: string) {
  const t = S.takes.find((x) => x.id === id);
  if (!t) return;
  const m = members(t);
  if (takeLive(t)) m.forEach((x) => engine.stopTake(x.id));
  else {
    if (engine.X.playing) engine.toggle(); // the bench steps back so the take is heard alone
    for (const x of m) await engine.playTake(x.id, x.audio!, x.sr);
  }
  bump();
}
/** Drop one take on another to play them together. */
export function stackTakes(from: string, onto: string) {
  const a = S.takes.find((x) => x.id === from), b = S.takes.find((x) => x.id === onto);
  if (!a || !b || a === b || a.stack) return;
  if (b.stack) { if (!b.stack.includes(a.id)) b.stack.push(a.id); b.marks = stackMarks(b.stack); keep(b); }
  else {
    const n = takesHere().filter((t) => t.stack).length + 1, ids = [b.id, a.id];
    const s: Take = { id: uid(), name: 'stack ' + n, made: Date.now(), bars: b.bars, bpm: b.bpm, sr: b.sr, marks: stackMarks(ids), lines: [], stack: ids, project: S.pid };
    S.takes.push(s); keep(s);
  }
  bump();
}
/** Put a take's lines back on the bench. */
export function loadTake(id: string) {
  const t = S.takes.find((x) => x.id === id);
  if (!t || t.stack) return;
  mark('load');
  for (const l of structuredClone(t.lines)) { const i = S.lines.findIndex((x) => x.id === l.id); if (i >= 0) S.lines[i] = l; else S.lines.push(l); }
  S.sel = t.lines[0]?.id ?? S.sel;
  recompile();
}

// ---- send ------------------------------------------------------------------------------------------
const safe = (s: string) => s.replace(/[^\w\- +.]/g, '_');
export function send() {
  const beats = S.bars * 4, sr = 48000, files: { name: string; data: Uint8Array }[] = [], list: string[] = [];
  for (const l of S.lines) {
    const t = T.get(l.id);
    if (!t?.segs.length || l.mute) continue;
    files.push({ name: `lines/${safe(l.name)}.wav`, data: wav(renderLoop([{ ...voice(l, t), mute: false }], S.bpm, beats, sr, engine.samples), sr) });
    if (t.midi) files.push({ name: `lines/${safe(l.name)}.mid`, data: midi(midiNotes(t), S.bpm, beats, l.name) });
    list.push(`  lines/${safe(l.name)}.wav${t.midi ? '  and .mid (held notes: put any instrument on it)' : '  (it glides, so audio only)'}`);
  }
  const takes = takesHere();
  for (const t of takes) if (t.audio) { files.push({ name: `takes/${safe(t.name)}.wav`, data: wav(t.audio, t.sr) }); list.push(`  takes/${safe(t.name)}.wav  (${t.bars} bars at ${t.bpm} bpm)`); }
  const stacks = takes.filter((t) => t.stack).map((t) => `  ${t.name}: ${members(t).map((m) => m.name).join(' + ')}`);
  if (!files.length) { set({ note: 'Nothing to send yet: every line is silent or muted.' }); return; }
  const readme = [`Sound Bench export: ${S.pname}`, ``, `Tempo ${S.bpm} bpm, loop ${S.bars} bars. Every file is exactly one loop long and starts on beat 1.`, ``, ...list, ``,
    ...(stacks.length ? ['Stacks (takes meant to play together, one scene each):', ...stacks, ''] : []),
    `Logic Pro: set the project tempo to ${S.bpm}, then drag files onto tracks or into Live Loops cells.`,
    `Ableton Live: set the tempo to ${S.bpm}, then drag files into Session View slots. Turn Warp off for the WAVs.`, ''].join('\r\n');
  files.push({ name: 'README.txt', data: new TextEncoder().encode(readme) });
  const name = `${safe(S.pname).replace(/ /g, '-')}-${S.bpm}bpm.zip`;
  download(zip(files), name);
  set({ note: `Saved ${files.length - 1} files to your downloads as ${name}.` });
}

export function init() {
  try { Object.assign(S, JSON.parse(localStorage.getItem(UI) ?? '{}')); } catch { /* defaults */ }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw?.projects?.length) { projects = raw.projects; S.mine = JSON.parse(localStorage.getItem(BANK) ?? '[]'); open(projects.find((p) => p.id === raw.cur) ?? projects[0]); }
  } catch { projects = []; }
  if (!projects.length || !S.pid) { projects = []; newProject(0); }
  all<{ id: string; data: Float32Array; sr: number }>('samples').then((ss) => { for (const s of ss) engine.setSample(s.id, { data: s.data, sr: s.sr }); push(); });
  all<Take>('takes').then((ts) => { S.takes = ts.sort((a, b) => a.made - b.made); bump(); });
}
