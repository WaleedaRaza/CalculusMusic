# Sound Bench journal

A running record of why this exists and how it got built. Newest entry at the bottom. It is raw material for the blog post, the landing page and the later education section.

## Purpose

- A sound is a line: pitch as a function of time. If you can see the line and its equation, you can make the sound, change it and understand it.
- The bench is for exploring those lines by ear and by eye, then sending them to Logic Pro, where instruments and arrangement happen. It is not a DAW.
- Nobody should need calculus to start. You pick a curve by its sound name, turn knobs named for what they do, and the equation is always shown next to it. The math is underneath, visible, and optional.
- Waleed's own use comes first: open the last project, add lines fast, tweak, erase, try sounds, export. Friends and a public page come after that works well for him.

## Process so far

### Dec 20–21, 2026: from idea to design

- Started from a Cursor/Grok proof of concept (a graph player) and a first milestone that only played a sine from the Akai.
- Before any code: a walk through the basics. Waveform versus pitch line, `s(t) = sin(2π∫f dt)`, the three dials (pitch, shape, tone), audio versus MIDI.
- The design went through five mocks. What each one taught:
  1. A copy of the Warb look. Rejected: it should have its own look and it "looked like it was trying to be a DAW".
  2. Own look: near-black, chrome, bone rules, Evangelion-style condensed titles. "Look is right."
  3. Color only ever means a line. Primaries (yellow, blue, red, green), no gradients except chrome.
  4. The line card was "cluttered slop words". Became one organized row per line with a small spec strip.
  5. The graph "didn't feel like math". Fix: one wide plot on top, curves drawn as continuous functions (solid where they sound, dotted where they rest), two bars visible at a time, formulas full-width underneath like a legend. "Reads as math."

### Dec 21–22, 2026: the first real build

- Built the app from mock 5: typed math, notes and code, drawing, sound through an AudioWorklet, Record into takes, stacks, and a zip of WAV and MIDI for Logic.
- One decision carried everything: whatever a line is written as, it is sampled into one table. The graph, the speaker and the export all read that table, so they can never disagree.
- Rule that fell out of the math: a line made of flat steps is held notes, so it exports as MIDI. A line that glides (a kick drop, a riser) falls between piano keys, so it exports as audio.

### Dec 22, 2026: from proof of concept to something usable

- Waleed wrote a UX spec that widened the audience (people from reels, students, producers). The feature set was then cut back to what he needs first: projects, a bank of curves, sound choice, knobs with sound names, paste-a-song-from-AI, undo.
- Built all of that. The bank has 19 curves across drums, basses, leads, risers and effects, each with a graph and an equation.
- Verdict after using it: the app is proven. Bank feels done. The split / repeat / reverse / silence buttons were confusing and are shelved. Drawing as steps felt wrong. The line card is too wide and its tools are poorly laid out. Project saving and naming is unclear.
- New direction for editing: select a line, see that line drawn in its own editor, drag across a stretch of it, then apply a tool (silence, repeat, reverse, move, bend, redraw). The equation updates to show what the tool did.

### Dec 22, 2026: phase 1, the line editor

- Plan agreed in four phases: the line editor, clearer projects, getting it online, then a landing page.
- Built the editor. Clicking a line opens it: that one line drawn over the whole loop, a row of tools, and its knobs. You drag across the plot to pick a stretch, then press silence, repeat, reverse, move or bend. A pencil redraws a stretch by hand, smooth by default.
- Every edit is written back as math under the plot. Silence is a condition. Repeat is `mod`. Move later is `f(x − a)`, move up is `+ k/12`. Reverse is `f(a + b − x)`. Bend adds a `sin²` bump. A hand-drawn stretch has no formula, so the line becomes piecewise. This is the transformations chapter of an algebra book, heard.
- Under the hood an edit is a wrapper around the line so far, applied in order. The old split-into-pieces buttons on the graph are gone.
- A line can be rewritten as another kind where the math allows it: math to code always, steps to notes, anything to a drawing. A drawing can't go back to a formula, and the menu says why.
- Every row now shows a small plot of its line. The bank can be resized by dragging the bar beside it.

## Ideas parked for later

- A visualizer for generated sounds and finished songs, using the ASCII engine from the portfolio site.
- Public profiles and a marketplace of shared lines.
- Lessons for algebra-to-calculus students ("what f(x) + 1 sounds like").
- Akai MPK Mini: knobs mapped to the selected line, pads to takes.
