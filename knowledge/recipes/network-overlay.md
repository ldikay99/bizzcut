# Network overlay

A glowing network of nodes and edges laid out in columns - inputs, process stages, outputs - with small step labels
and pulses travelling along the edges. In 9:16 it floats over or beside a talking head in screen blend; in 16:9 it
fills the frame and the person sits in a corner. It makes "the system behind it" visible without a generic AI image.

## Intent
- en: "network", "neural network", "show how the AI works", "system diagram", "nodes and connections", "data flowing"
- es: "red de nodos", "red neuronal", "cómo funciona la IA", "diagrama del sistema", "conexiones", "datos fluyendo"

## Use when / avoid
- Use when the speaker explains a system, an automation, a model or a pipeline: things come in, get processed, a
  result comes out. Good for AI, software, data and operations topics.
- Name the columns with what the speaker says ("messages", "agent", "calendar"); labels are real parts of the flow.
- Avoid when the business is not a systems topic (a bakery's opening hours); avoid it as decoration over a line that
  says something concrete (show that thing instead); prefer `connected-operation` when the parts are real tools.

## Duration
4-10 s as an overlay; 6-14 s as a 16:9 full-frame graphic.

## Beats (7 s overlay)
- 0-0.6 s: the input column of nodes fades in, 0.08 s stagger, at 0 % -> 100 % of the overlay opacity.
- 0.6-1.6 s: edges draw from inputs to the process column; then process nodes light; then edges to outputs.
- 1.6-4.5 s: pulses travel input -> process -> output, 2-3 waves, 0.9 s per hop; the node a pulse reaches flares.
- On the speaker's key word (the result): the output node glows to full, its label rises.
- 4.5-6.2 s: step labels ("read", "sort", "reply") tick on the main path; the path brightens, the rest dims to 30 %.
- 6.2-7.0 s: network fades back to 20 % or out, 0.5 s.

## Layout
### 9:16 (1080 x 1920)
- Network inside y 160-1260 on the empty side, or above the head: 3-5 columns, 3-6 nodes each, column spacing 180-220 px,
  node rows 120-160 px apart. Layout from fixed formulas (column x, row y offset by `sin(i * 1.7) * 18` px), never
  random per render.
- Mask a soft ellipse around the face (feather 80-120 px) so no node or edge crosses it; caption band empty.
- Overlay in screen blend at 50-70 % opacity; on bright footage use the Field look panel behind it instead.
### 16:9 (1920 x 1080)
- Full-frame network x 160-1500, the person in a circular or rounded inset at the bottom right (360 x 360 px, x 1460,
  y 560); or the person in the right third and the network in x 120-1200.

## Motion
- Nodes: scale 0.6 -> 1 + fade, 0.4 s `back.out(1.6)`; idle breathing glow 3-5 s period with phases `i * 0.7`.
- Edges: stroke draw 0.4 s `power2.out`, starting and ending at node edges; slight curves (control points offset
  40-80 px), 1.5-2 px wide.
- Pulses: a 10-14 px bright dot with a 40-60 px tail, positions sampled into 12-16 keyframes per edge, ease-in-out.
- Step labels: set (no tween), 22-24 px, appear 0.2 s after the pulse passes.
- Camera: a 1.04 push on the network layer only; a 6 px parallax drift between columns.

## Palette
- Over dark footage: cyan, mint or the brand accent as the glow colour on transparent; nodes white cores with a 16-24 px
  coloured halo; edges at 40 % of the glow colour, the active path at 100 %.
- 16:9 field: near-black tinted 8 % toward the brand hue; one accent only, plus white.

## Typography
- Column headers in tracked caps 24-28 px at 70 %; node labels 22-26 px; step labels in a monospace 22-24 px at 60 %.
- Output label 34-40 px, weight 700, in the accent.

## Sound events
`whoosh` as the edges draw (one), `tick` for pulses arriving (first three), `success` when the output lights on the
key word.

## Variations
1. **Editorial wiring:** the brand colour as a flat field, white hairline edges with right-angle bends, square nodes,
   no glow; pulses as short white dashes; looks like a printed schematic.
2. **Material board:** nodes as cream pucks on a dark wood board tilted 12 deg, edges as taut threads; pulses as light
   running along the threads; long soft shadows.
3. **Single path:** one horizontal chain of 4-5 nodes across the top of the frame (y 200-360), the speaker below; each
   node lights on its spoken word, then the chain fades.

## Common mistakes
- A random, different network on every render; the layout comes from fixed formulas.
- Nodes or edges over the face; mask the face area.
- A generic brain, globe or galaxy instead of a readable flow with real labels.
- Decimal weights or scores on nodes: they read as measurements. Use words, or real figures the user gives.
- Everything pulsing at once; one wave, one path, one result.
