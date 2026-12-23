# Sound Bench handoff

Written 20 Dec 2026 so another session, or another model, can continue without losing the thread.

Repo path: `c:\Users\war\Desktop\mewzik`

This folder is the project. It is not a git repository.

---

## Who wrote this

I am Grok 4.7, a coding assistant in Cursor. In this conversation I:

- Read `doc.md` and `docc.md`
- Built M0: Akai key plays a sine in Chrome
- Built several canvas mockups that missed the point
- Eventually built the Graph Player canvas, which is the direction that landed
- Did not turn the Graph Player into the real web app yet

I am not Claude. The earlier product thinking lives in the Claude chat exported as `doc.md`.

---

## Files that matter

| Path | What it is |
|---|---|
| `c:\Users\war\Desktop\mewzik` | Repo root |
| `doc.md` | Claude conversation that led to the idea |
| `docc.md` | Earlier product spec: MAKE / DRIVE / MANGLE / BAG |
| `README.md` | How to run M0 |
| `src\` | M0 app: Vite + React + AudioWorklet + Web MIDI |
| `HANDOFF.md` | This file |

Graph Player canvas, outside the repo:

`C:\Users\war\.cursor\projects\c-Users-war-Desktop-mewzik\canvases\sound-bench-graph-player.canvas.tsx`

Older canvases, superseded:

- `sound-bench-screen-mockups.canvas.tsx`
- `sound-bench-function-pad.canvas.tsx`

The Python reference scripts named in `docc.md` (`make_sounds.py`, `graph_to_sound.py`) were never in this folder.

M0 localhost (`http://localhost:5173/`) is not running. That server stopped on 4 Dec 2026.

---

## What the user is trying to make

A local web app, Sound Bench, that sits beside Logic Pro, Ableton, and an Akai MPK Mini.

The core object is a **pitch line**:

- x = time in beats
- y = pitch in octaves from C3
- a plain tone follows the line
- the line is not the speaker waveform

This is the reel trick: calculus-looking graphs that are actually pitch over time. A kick is a tone whose pitch falls fast. A bassline is a tone sitting on a few notes. A melody is a stepped line.

The user has years of calculus, is handy with LLMs, knows techno song parts, understands chords conceptually, and is still getting better at playing them by ear. They want math and code as a fast way to invent pitch motion, then take that into a DAW.

They do not want Sound Bench to replace Logic, Ableton, the Akai, or a Pioneer mixer.

---

## Stack, as agreed

```
HOME
  Sound Bench   invent pitch lines, tag them, hear them, export them
  Logic / Ableton   arrange, time, mix, record, apply sound packs
  Akai          play, knobs, later trigger and tweak

VENUE
  Pioneer / rekordbox   mix bounced tracks
```

Sound packs and plugins are the finished sound. Sound Bench is leverage for inventing movement.

Two export paths:

1. **WAV** — Sound Bench renders the line with a simple tone. Drop it into Logic or Ableton. Arrange, layer, process.
2. **MIDI** — later. The same line becomes notes or pitch movement. A Logic or Ableton preset, or a sampler, makes the sound.

Samples belong later: a line can trigger a sampler. The sample is not drawn on the graph.

Live DJ sets should not depend on Sound Bench being open. Bounce first.

---

## What landed in the Graph Player

The canvas Graph Player currently:

- Shows several colored pitch lines on one graph
- Plays an 8-beat loop
- Lets each line have a formula and a simple tone: sine, warm, saw, square
- Updates sound while editing
- Draws a playhead
- Draws a traveling dot on each sounding line
- Starts with the reel kick+bass formula and a stepped melody
- Can add preset lines: Kick + bass, Step melody, Siren, Riser, Offbeat stabs, Flat note

Limits of that sketch:

- Formula language is small
- Invalid formulas keep the last working version
- Graph view is about ±3 octaves around C3
- No tags, no save library, no WAV/MIDI export
- No Akai, no Logic, no Ableton
- No knob strip for named numbers
- Visual design is still a sketch, not the finished look

The user was entertained by hearing the lines. They also said earlier versions were unusable because it was unclear where sound came from.

---

## Goals and desires, in the user's terms

Make pitch waves quickly, with any medium:

- presets
- mathematics
- code of different kinds

Better than Desmos for this job: hear it, see several lines, edit fast.

Presets by musical role: kick, bass, synth line, stab, riser, siren. Chord ideas can become stepped lines or stacked lines.

Tags on kept pieces, including:

- mathematical kind
- wave / tone kind
- genre
- performance use
- pack / role

Clear export into Logic Pro or Ableton, then try the same pitch idea with different sounds, and mix pieces together.

Akai later: see the graph while playing, map knobs, use it as a workbench.

Strudel later, as a rhythm/pattern layer, not as the first screen.

Visuals: utilitarian, beautiful, unique. Not generic AI product language. Not slop. The visualizer should look good, but the tool has to be fast to work in.

The user wants this to become a real web app.

They want Sound Bench to be a unique advantage, not the only way they know how to make music.

---

## UI the user asked to think in

Main screen:

- Top bar: Play, BPM, key, Akai light, Export
- Pitch graph: colored lines, traveling dots, playhead
- Preset rail: Kick, Bass, Synth line, Stab, Riser, Siren
- Line list: color, name, formula, tone, mute, tags
- Knob strip: named numbers inside the selected preset
- Formula bar: `y = ...`
- Export: WAV first, MIDI later

Working order: preset, then knobs, then formula or code.

---

## Conversation arc

1. User asked to read the repo. Only docs existed.
2. User said go. M0 was built. User confirmed Akai key played the sine.
3. User asked for real progress. Work jumped toward synth recipes too fast.
4. User said the vision felt lost. MAKE / DRIVE / MANGLE / BAG was restated.
5. User asked for mock screens. Several canvases followed.
6. User said the mocks hid where sound came from, then that a single hit did not loop, then that the Function Pad was unfriendly.
7. The Graph Player finally matched the reels: lines are pitch, tones follow them.
8. User asked where sound comes from and how this scales to Logic, packs, Akai, live mixing, Pioneer.
9. User asked for traveling dots. Dots were added to the Graph Player.
10. User asked to scale Sound Bench, starting with presets, toward a web app.
11. User asked to talk in UI components and user stories.
12. User asked for tags, stronger visuals, export to Logic or Ableton, no slop language, this handoff, then goodbye.

---

## What to build next, if work continues

Turn the Graph Player into the real first screen of the web app in this repo:

1. Graph, dots, play, several lines
2. Role presets with knobs
3. Formula still editable
4. Tags on a kept line or loop
5. WAV export for Logic and Ableton

Do not start by rebuilding MAKE / DRIVE / MANGLE / BAG. Do not make Sound Bench a DAW. Do not put the venue set inside this app.

Design and copy should follow the user's language from `doc.md` and this conversation: direct, musical, no filler.

---

## How to run what exists

M0 app, from `c:\Users\war\Desktop\mewzik`:

```
npm.cmd ci
npm.cmd run dev
```

Open the printed localhost URL in desktop Chrome.

Graph Player: open the canvas path above beside the chat, press Play.
