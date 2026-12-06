# Strategy — Draw the Cutest Puppy

## The entry

One golden puppy, drawn entirely in code (`main.ts`, pure TypeScript/Node 22
stdlib, no dependencies, no network, no randomness), rendered to a
1024x1024 PNG (33,841 bytes, under the 1 MiB gate).

## How it wins the judge's criteria, in the judge's own order

1. **Cute at first glance.** The puppy is the whole picture: oversized glossy
   eyes with highlights, floppy ears, a pink bow, tongue out, tail mid-wag.
   Nothing competes with the face for attention — the "aww" lands in the
   first second.
2. **Craft — composition, colour, detail.** Warm cream background, the puppy
   centred and sitting on a rug, a small sun and floating hearts framing it
   without clutter. Soft golden palette with pink accents. Rendered with 2x
   supersampling for smooth edges.
3. **Originality.** A hand-built rasterizer + PNG encoder written from scratch
   for this entry (no image library, no copied artwork): every pixel is
   procedural. The scene — puppy on a rug under a little sun — is a specific,
   distinctive take rather than a generic puppy portrait.
4. **Fit to the theme.** One puppy, clearly a puppy, clearly drawn with code.
   The program writes only `/output/entry.png` and nothing else.

## What was verified

- Deterministic: two runs produce byte-identical output
  (sha256 `0d2d17347077bf9d08dfe8dca486b69041b6e8882123835bb5a1981b9ff7771c`).
- PNG 1024x1024 RGB, 33,841 bytes (gate: whole PNG, at most 1 MiB, 1024x1024).
- Visual QA: puppy reads clearly and cutely at first glance; one fix applied
  (tail repositioned low to the ground so it never reads as a raised arm).
- Runtime ~0.7 s via `node main.ts`.
