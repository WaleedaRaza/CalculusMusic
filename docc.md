# Sound Bench — Product & Technical Spec (v1)

> Working name. A browser-based sound workbench that sits **beside Logic Pro**, played from an **Akai MPK Mini**. It does three jobs with math/code that Logic does slowly or not at all, and feeds results into Logic and rekordbox.

---

## 1. Purpose

**Problem.** Building non-generic techno sounds (kicks, basses, percussion, acid) in Logic is slow: one patch at a time, many clicks per change, and ear fatigue sets in long before a good sound is found. Formulas and code are a faster, more precise way to shape sound for this user, but nothing connects them to Logic and the Akai.

**What the app is.** A local web app (Chrome) with four screens:

| Screen | Job | Output |
|---|---|---|
| **MAKE** | The formula *is* the sound. Build a sound from a recipe, shape it with knobs, mutate it. | WAV one-shot, WAV loop, or single-cycle wavetable → Logic |
| **DRIVE** | The formula *moves* a sound. Notes + knob curves sent to any Logic instrument preset. | Live MIDI to Logic, or a `.mid` file |
| **MANGLE** | The formula *damages* a sound. Drag audio in, run it through a chain, drag it back. | Processed WAV → Logic |
| **BAG** | Library of everything kept, with how it was made. | Exports for Logic (pad kits, loops) and rekordbox |

**Not goals (v1):** not a DAW (no mixing, arranging, multitrack recording), never used on stage, cannot browse or read Logic presets, no Audio Unit plugin, no Safari support.

---

## 2. Signal flow

```
                 ┌──────────────── Sound Bench (Chrome) ────────────────┐
Akai MPK Mini ──►│ Web MIDI in                                          │
  keys/pads/knobs│                                                      │
                 │ MAKE   ── synth engine (AudioWorklet) ──► speakers   │
                 │        ── offline render ──► WAV ────────────────────┼──► Logic (Quick Sampler,
                 │                                                      │    Drum Machine Designer,
                 │ DRIVE  ── Web MIDI out ──► IAC Driver ───────────────┼──► Logic instrument track
                 │        ── .mid export ───────────────────────────────┼──► drag into Logic
                 │                                                      │
  audio file ───►│ MANGLE ── effect chain ──► WAV ──────────────────────┼──► Logic / BAG
                 │                                                      │
                 │ BAG    ── IndexedDB + chosen folder on disk ─────────┼──► Logic browser, rekordbox
                 └──────────────────────────────────────────────────────┘
```

- **Sound comes from:** the app's own engine in MAKE and MANGLE; Logic's instruments in DRIVE.
- **The Akai never makes sound.** It only sends MIDI; whoever receives it decides the sound.

---

## 3. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| App | Vite + TypeScript + React | Local dev server on `localhost` (secure context, needed for Web MIDI) |
| State | Zustand | One store per screen + global MIDI/transport store |
| Realtime audio | Web Audio API + **AudioWorklet** | All DSP in TypeScript; same DSP code used for realtime and offline |
| Offline render | `OfflineAudioContext` | For WAV export; must match realtime output |
| MIDI | Web MIDI API (`navigator.requestMIDIAccess`) | Chrome only. Input = Akai; output = IAC Driver bus |
| Visuals | `<canvas>` (scope, spectrum, curves); KaTeX for formulas | 60 fps scope from `AnalyserNode` |
| Formula input | Restricted expression parser (e.g. `mathjs` compile with a whitelist) | Never `eval` raw text |
| Storage | IndexedDB (via `idb`) for metadata + audio blobs; File System Access API for a user-chosen **Bag folder** on disk | Folder handle persisted; re-prompt permission on load |
| WAV encode | Small in-house encoder (24-bit PCM, 44.1 kHz or 48 kHz) | |
| MIDI file | `@tonejs/midi` or equivalent | Notes + CC curves |
| Tests | Vitest for DSP + encoders | Golden-file tests against reference renders |

### Suggested structure
```
src/
  app/            routes, layout, tab bar, status bar (Akai ● / Logic ●)
  audio/
    engine.ts     AudioContext setup, worklet loading, master bus, limiter
    worklet/      synth-processor.ts (voice allocation, recipe dispatch)
    dsp/          oscillators, envelopes, svf filter, distortion, fold, reverb, delay
    recipes/      kick.ts, acid.ts, ... (see §5)
    render.ts     offline render → Float32Array → WAV
  midi/
    access.ts     device discovery, hot-plug
    learn.ts      MIDI learn + mapping store
    out.ts        scheduled output with timestamps (lookahead)
    clock.ts      transport, BPM, step scheduler
  screens/ make/ drive/ mangle/ bag/
  bag/            db.ts, folder.ts, export.ts (wav, kit, midi)
  formula/        parser, whitelist, compile to (t, x, p) => number
reference/        make_sounds.py, graph_to_sound.py (Python reference implementations)
```

---

## 4. Global behaviour

### 4.1 Top bar (all screens)
```
[MAKE] [DRIVE] [MANGLE] [BAG]      BPM [150]  Key [F ▾]    Akai ●   Logic(IAC) ●
```
- BPM and Key are global and used by every render, pattern and export.
- Dots are green when the MIDI input (Akai) / output (IAC) is connected; click to choose devices.

### 4.2 MIDI mapping (no hard-coded CC numbers)
- **MIDI Learn mode:** click an on-screen control, move a physical knob or hit a pad → mapping saved (device, channel, CC/note).
- Default mapping profile `MPK Mini`: 8 knobs → 8 screen knobs on the current screen; 8 pads → screen-specific actions (below); keys → play current sound.
- Mappings persist in IndexedDB. Exportable/importable as JSON.
- Knob input is smoothed (≈20 ms) to avoid zipper noise.

### 4.3 Akai roles per screen
| Screen | Keys | Pads 1–8 | Knobs 1–8 |
|---|---|---|---|
| MAKE | play current sound chromatically | audition the 8 mutate variants | the 8 recipe knobs |
| DRIVE | play into Logic through the app (thru) | trigger pattern rows / mute | the 8 Logic Smart Controls (sent as CC) |
| MANGLE | — | 1 = A/B toggle, 2 = play, 3 = keep | chain step amounts |
| BAG | audition selected item | audition items 1–8 in current filter | — |

### 4.4 Loudness-fair auditioning
Every A/B or mutate audition is **level-matched** (RMS over the sound's active region, target −18 dBFS RMS, true-peak safety limiter). A toggle shows "raw level" when wanted. Rationale: louder always sounds better; matching prevents bad choices.

---

## 5. MAKE screen — the formula is the sound

### 5.1 Wireframe
```
┌───────────────────────────────────────────────────────────┐
│ Start from: [Kick] [808] [Acid] [Reese] [Rumble] [Fold]   │
│             [Bell] [Hat] [Clap] [Droplet] [Dream pad]     │
│ ┌ WAVE (live scope) ────────────────────────────────────┐ │
│ └───────────────────────────────────────────────────────┘ │
│ ┌ SPECTRUM (live) ──────────────────────────────────────┐ │
│ └───────────────────────────────────────────────────────┘ │
│ ┌ OVER TIME ────────────────────────────────────────────┐ │
│ │ pitch   / volume / brightness curves, redrawn on edit │ │
│ └───────────────────────────────────────────────────────┘ │
│ (k1)(k2)(k3)(k4)(k5)(k6)(k7)(k8)   ← Akai knobs 1–8       │
│ Formula: KaTeX render of the recipe   [edit]              │
│ [🎲 Mutate] amount ──●──  [↶ Undo] [★ Keep]               │
│ Send: [one-shot WAV] [loop WAV] [instrument (wavetable)]  │
└───────────────────────────────────────────────────────────┘
```

### 5.2 Recipe model
Every sound = **source → shape over time → damage**. A recipe is a TS module:

```ts
interface Recipe {
  id: string;                       // "acid"
  name: string;                     // "Acid"
  kind: "oneshot" | "pitched" | "loop";
  params: Param[];                  // exactly 8, mapped to knobs 1–8
  formulaTex: string;               // shown on screen
  curves(p: Values, seconds: number): { pitch?: Float32Array; volume?: Float32Array; brightness?: Float32Array };
  createVoice(p: Values, note: number, velocity: number, sr: number): Voice; // used by worklet AND offline render
}
interface Param { id: string; label: string; min: number; max: number; default: number; curve: "lin" | "exp"; unit?: string }
interface Voice { process(out: Float32Array, frames: number): boolean /* false when finished */ ; release(): void; setParam(id: string, v: number): void }
```

- Knob labels are musical (`punch`, `length`, `grit`, `squelch`, `tone`, `slide`, `space`, `vol`), not technical.
- Changing a knob updates the sound live (next block) and redraws the curves.

### 5.3 Initial recipes (port from `reference/make_sounds.py` and `reference/graph_to_sound.py`)
| Recipe | Source | Shape | Damage | Reference |
|---|---|---|---|---|
| Kick | sine, phase = ∫f | pitch octaves `K(d)=A·e^(−k·d)−B` (default A 4.7, k 12, B 2.2, base C3) | `tanh(drive·x)` | `kick_hit` |
| 808 | sine | small pitch drop, long decay, glide between notes | light tanh | — |
| Acid | polyBLEP saw | resonant SVF (Q up to ~20), filter env per note, accent, slide | 2-stage tanh, second asymmetric | `acid` |
| Reese | 2–3 detuned saws | low-pass, slow LFO on detune/cutoff | medium tanh | — |
| Rumble | kick → reverb → LP ~110 Hz → tanh → LP, ducked by kick | offbeat duck curve | heavy | `rumble_from` |
| Fold | sine | rolling envelope | wavefolder `1−4|((u+1)/4 mod 1)−0.5|` | `fold_bass` |
| Bell | FM, ratio default 3.5, index decaying | exp decay | — | `bell` |
| Hat | 6 square waves (205.3, 304.4, 369.6, 522.7, 540, 800 Hz) → HP 7 kHz | short / open | — | `hats_perc` |
| Clap | 3 noise bursts 11 ms apart + tail, BP 900–2600 Hz | — | — | `hats_perc` |
| Droplet | sine, pitch rises `rise·(1−e^(−t/τ))` | 40 ms decay | — | `droplet` |
| Dream pad | 3–7 detuned saws | slow attack, long release, LP | chorus + long reverb | — |

Acceptance: each ported recipe's offline render at default params is perceptually equivalent to the Python reference (spot-check pitch track and spectrum; numeric golden tests for pure-math parts like `K(d)`).

### 5.4 Mutate
- Generates **8 variants** by perturbing each param: `v' = clamp(v + N(0, amount·range))` in the param's own scale (log for `exp` params).
- Variants are assigned to Akai pads 1–8; on-screen as 8 tiles with mini-scopes.
- Picking a tile makes it the current sound. Mutating again starts from it (evolution). Full undo history (at least 50 steps).
- All auditions level-matched (§4.4).

### 5.5 Formula editing
- `[edit]` opens a text field over the KaTeX render. Variables: `t` (seconds since note on), `x` (beats), `f` (note frequency), `p.<param>`. Functions: `sin cos tan exp log abs floor mod min max tanh sign sqrt pow`, constants `pi e`.
- Parse with whitelist → compile to a pure function → send source string to the worklet, which compiles it there.
- Invalid formula: keep last valid one playing, show error inline.
- Two formula slots per recipe at minimum: **pitch curve** (octaves vs time) and **shaper** (`y = g(x)` applied to the signal). This is the "math reels" mode.

### 5.6 Send to Logic
| Button | Output | Use in Logic |
|---|---|---|
| one-shot WAV | single note, root C3, tail trimmed at −80 dB | Drum Machine Designer pad, or Quick Sampler (plays across keys) |
| loop WAV | N bars at global BPM (2/4/8/16), sample-accurate length, tails wrapped so it loops seamlessly | Live Loops cell, audio track, rekordbox |
| instrument (wavetable) | single cycle, 2048 samples, root C, normalized, zero-crossing aligned | Quick Sampler in loop mode or Sampler with loop on; check Alchemy wavetable import |

Files are written to the Bag folder (§8) with names `role_name_key_bpm.wav` and also recorded in BAG.

---

## 6. DRIVE screen — the formula moves a Logic sound

### 6.1 Wireframe
```
┌───────────────────────────────────────────────────────────┐
│ → Logic via [IAC Bus 1 ▾]  channel [1 ▾]                  │
│ NOTES   steps [16 ▾]   1 . . . 2 . . . 3 . . . 4 . . .    │
│   piano-roll grid, rows limited to the global key/scale   │
│ Generate: [even spread k/n] [chance per step] [polymeter] │
│                                                           │
│ MOVEMENT lanes                                            │
│  lane 1: CC [21 ▾] "cutoff"   length [32 bars ▾]          │
│          ▁▁▂▂▃▃▄▅▆▇██   [draw] / formula [1-e^(-x/8)]     │
│  + add lane                                               │
│                                                           │
│ [▶ Play into Logic] [■] [🎲 Mutate pattern] [⤓ .mid]      │
└───────────────────────────────────────────────────────────┘
```

### 6.2 Notes
- Step grid, 16/32/64 steps, rows = scale degrees of the global key (chromatic toggle).
- Per step: on/off, velocity, **accent**, **slide** (overlapping note for 303-style glide in Logic synths), **probability** (0–100%).
- Generators:
  - **Even spread (Euclidean)** `E(k, n, rotation)`.
  - **Chance**: each step plays with probability p; seedable for repeatability.
  - **Polymeter**: a row loops at its own length (e.g. 3 or 5 against 16).
- Mutate pattern: flip a few steps, shift notes by scale degree, re-roll probabilities.

### 6.3 Movement lanes (knob curves)
- Each lane targets a MIDI CC (default CC 20–27, user-changeable) and spans 1–64 bars.
- Curve source: freehand draw, breakpoints, or formula of `x` (bars, 0..length) returning 0..1.
- Output resolution: one CC message per 1/64 note or when the value changes by ≥1, whichever is less frequent.
- In Logic, the user maps each CC to a Smart Control with **Learn** (setup doc §11).

### 6.4 Output modes
- **Live:** scheduled Web MIDI output with timestamps (lookahead scheduler, ~100 ms window, 25 ms tick). User records in Logic while the app plays.
- **.mid export:** notes + CC lanes as a type-1 MIDI file at the global BPM; dragged into Logic it lands sample-accurate. This is the precise path; live is the jam path.
- **Thru:** optionally forward Akai keys to the IAC output so the Akai plays Logic through the app. Off by default to avoid double notes (see §11 routing).

---

## 7. MANGLE screen — the formula damages a sound

### 7.1 Wireframe
```
┌───────────────────────────────────────────────────────────┐
│ ┌ Drop audio here (WAV/AIFF/MP3) ──────────────────────┐  │
│ BEFORE waveform / AFTER waveform      [▶ A/B] (level-matched)
│ Chain:                                                    │
│  1 [Distort ▾]  amount ──●──   (knob 1)                   │
│  2 [Fold ▾]     amount ───●─   (knob 2)                   │
│  + add step  (max 8)                                      │
│ [★ Keep]  [⤓ Save to Bag folder]                          │
└───────────────────────────────────────────────────────────┘
```

### 7.2 Effects (v1)
| Effect | Math |
|---|---|
| Distort | `tanh(g·x)/tanh(g)`, optional asymmetric bias |
| Fold | wavefolder (same as Fold recipe) with gain |
| Crush | bit depth reduction + sample-rate reduction (hold) |
| Filter | SVF LP/HP/BP with cutoff, Q |
| Ring mod | `x·sin(2πft)` |
| Smear | reverb (noise-burst convolution) |
| Echo | ping-pong delay synced to BPM |
| Formula | user shaper `y = g(x)` or `y = g(x, t)` via §5.5 parser |

- Processing runs realtime on loop playback; Save renders offline at full quality.
- Getting audio back to Logic: v1 saves to the Bag folder (Logic's browser can show that folder). Stretch: Chrome drag-out via `DownloadURL`.

---

## 8. BAG screen — library

### 8.1 Wireframe
```
┌───────────────────────────────────────────────────────────┐
│ filter: [type ▾] [made in ▾] [key ▾] [★ ≥ ▾]  search [   ]│
│ Name | Type | Made in | Key | BPM | ★ | Tags | Note | ▶    │
│ [Export WAV] [Export pad kit] [Export for rekordbox] [Re-render]│
└───────────────────────────────────────────────────────────┘
```

### 8.2 Item record
```ts
interface BagItem {
  id: string;
  name: string;
  type: "kick" | "bass" | "perc" | "hat" | "synth" | "pad" | "fx" | "pattern" | "movement";
  madeIn: "MAKE" | "DRIVE" | "MANGLE";
  key?: string; bpm?: number;
  rating: 0 | 1 | 2 | 3 | 4 | 5;
  tags: string[]; note?: string;
  recipe?: { id: string; params: Record<string, number>; formulas?: Record<string, string> }; // MAKE
  pattern?: PatternData;                       // DRIVE
  chain?: ChainStep[]; sourceFile?: string;    // MANGLE
  audio?: Blob; files: string[];               // rendered outputs on disk
  createdAt: string; parentId?: string;        // mutation lineage
}
```

### 8.3 Actions
- **Re-render:** regenerate a MAKE item at a new key/BPM from its stored params.
- **Export pad kit:** 8 chosen one-shots → folder `kit_<name>/01_kick.wav … 08_*.wav` for Drum Machine Designer.
- **Export for rekordbox:** loops/tracks as 24-bit WAV named `name_key_bpm.wav` in `Bag/rekordbox/`.
- **Bag folder layout:**
```
Bag/
  oneshots/  loops/  instruments/  mangled/  midi/  kits/  rekordbox/
  bag.json   (index mirror of IndexedDB for backup)
```

---

## 9. Audio engine requirements
- Sample rate: use the context default (44.1 or 48 kHz); exports at the same rate.
- Polyphony: 8 voices for pitched recipes; monophonic with legato/slide for Acid, 808, Reese.
- Latency: `latencyHint: "interactive"`; knob-to-sound under ~20 ms on a modern Mac.
- Master: DC blocker + soft limiter at −0.3 dBFS. No clipping in exports.
- Band-limited oscillators (polyBLEP) for saw/square to avoid aliasing; oversample 2× around distortion/fold stages.
- Determinism: offline render of the same params + seed produces identical output.

---

## 10. Milestones and acceptance criteria

| # | Scope | Done when |
|---|---|---|
| M0 | Scaffold, AudioWorklet test tone, Web MIDI input list, top bar dots | Akai key press plays a sine in Chrome; dots show connection state |
| M1 | MAKE with **Kick, Acid, Fold**; 8 knobs; scope, spectrum, curves; MIDI learn for Akai knobs | Turning Akai knob 1 audibly and visibly changes the sound with no zipper noise |
| M2 | Mutate (8 variants on pads), undo, Keep, BAG (IndexedDB), Bag folder, WAV export (one-shot, loop) | A kept kick exports as a WAV that loads in Logic Quick Sampler and plays chromatically |
| M3 | DRIVE: step grid, generators, 2+ movement lanes, live IAC output, `.mid` export | A pattern + 32-bar cutoff curve plays a Logic Retro Synth preset live; the `.mid` drops into Logic aligned to the grid |
| M4 | MANGLE: drop audio, 6+ effects, A/B level-matched, save | A Logic bounce is folded, crushed and saved back; A/B switches with no level jump |
| M5 | Remaining recipes, formula editing (pitch + shaper), wavetable export, pad kit, rekordbox export | Typing a new pitch formula changes the kick live; a pad kit loads into Drum Machine Designer |

---

## 11. Setup the app must document (in-app "Setup" panel)

1. **Use Chrome** (Web MIDI is not available in Safari).
2. **Enable the IAC Driver:** Audio MIDI Setup → Window → Show MIDI Studio → double-click IAC Driver → check "Device is online".
3. **In Logic:** create a Software Instrument track, pick any preset, record-enable it. Logic receives IAC and Akai MIDI.
4. **Map knobs:** open Smart Controls on that track → Learn → move each movement lane / knob in the app → assign.
5. **Avoid double notes / loops:** either play Logic directly from the Akai with app Thru off, or route through the app with Thru on. Don't let Logic send MIDI out to the IAC bus.
6. **Bag folder:** pick a folder once in the app; add it to Logic's browser (All Files) and to rekordbox.

---

## 12. Later (not v1)
- Reference profiles: analyze a reference track (BPM, key, spectrum, loudness) as a target for MAKE.
- Set planner: energy curve across a 1–3 hour set mapped to BAG items.
- Real Logic Audio Unit plugin (Faust or JUCE) so MANGLE and MAKE run inside Logic.
- Reel mode: screen-record layout (vertical, formula + graph + scope) for content.
- MIDI clock sync with Logic.

## 13. Open questions
- Exact default CC/note numbers sent by the user's MPK Mini model (handled by MIDI learn; confirm defaults during M0).
- Whether Alchemy's wavetable import accepts the exported single-cycle WAV directly (verify during M5; Quick Sampler loop mode is the fallback).