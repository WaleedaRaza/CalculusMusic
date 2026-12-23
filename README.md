# CalculusMusic

# Math is lowkey useful after school. 
Every instrument in a loop (bass, kick, synth, guitar, voice) is a line of pitch moving through time, and this tool lets you model those lines and bend them with calculus, code, or by drawing. It's not a DAW. I use it to build the lines I play in live techno, acid, house, trance, hardtech and jumpstyle sets, then send them to Logic or Ableton. Write pitch lines as math, notes, code or by drawing. Hear them at once, record takes, and send WAV and MIDI files to Logic or Ableton.x is time in beats. y is pitch in octaves from C3, so `1/12` is one piano key and `f = 130.81 · 2^y` Hz.

## Run

Requires desktop Chrome or Edge and a current Node.js LTS release.

```sh
npm ci
npm run dev
```

In PowerShell, use `npm.cmd` if your execution policy blocks `npm`. Open the localhost URL Vite prints, then click **Sound off** to turn sound on.

Run `npm test` for the tests and `npm run build` for the type check and production bundle.

## Writing lines

| Kind | Example | Notes |
| --- | --- | --- |
| math | `K(x) = A*e^(-λ*(x mod 1)) - 2, x mod 1 < 1/2` | A condition after the comma says where the line sounds. Any new letter becomes a slider. Note names work as numbers: `{C2, Ab1}[x/4]`. `len` is the loop length in beats. |
| notes | `[~ C2]*4 \| C3 _ ~ Eb3` | One bar is split evenly. `~` rest, `_` hold, `[a b]` share a slot, `*4` repeat, `\|` next bar. |
| code | `x => floor(x) % 2 ? 7/12 : 0` | Any JavaScript that returns pitch or `null`. `sin`, `exp`, `floor`, `note("C4")`, `seq("C4 Eb4")`, `pick(list, i)` are in scope. |
| draw | drag in the line's editor with the pencil | Right-drag rubs out. Smooth by default; **snap to keys** draws steps. |

Lines made of held notes on piano keys export as MIDI and WAV. Lines that glide export as WAV only.

## Getting around

- **Projects:** the button beside the wordmark lists your projects, starts one from a template, and pastes a song written by an AI.
- **Bank:** bottom right. Hover a card to hear it over the loop (sound on), click to add it as a line. `to bank` on a line saves it as your own card.
- **Sound:** the small menu on each line picks the sound it is tried with, or uploads a sample for lines made of held notes.
- **Editing a line:** click a line to open its editor. Drag across the plot to pick a stretch, then press a tool: silence, repeat, reverse, move, bend. The pencil redraws a stretch by hand. Each edit is listed as math under the plot and can be removed.
- **Written as:** the dashed button in the editor rewrites a line as math, notes, code or a drawing, where that is possible.
- **Resize:** drag the bar between the lines and the bank.
- **Undo:** Ctrl+Z, redo with Ctrl+Shift+Z.

## Layout

- `src/bench/bank.ts`, `song.ts`: the bank's curves and sounds, and the pasted-song format.

- `src/bench/expr.ts`, `pattern.ts`, `lines.ts`: read a line and sample it into a table.
- `src/bench/synth.ts`, `processor.ts`, `engine.ts`: the sound, in an AudioWorklet.
- `src/bench/graph.ts`, `editor.ts`, `describe.ts`: the figure, the line editor and the explanations.
- `src/bench/store.ts`, `files.ts`: state, takes, and the export zip.
- `design/bench-mock.html`: the design mock the app was built from.
- `m0-backup/`: the first Akai-to-sine test screen. `src/audio` and `src/midi` still hold its tested pieces for when the Akai is wired in.
