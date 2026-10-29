# Light sweep reveal

A soft diagonal band of light passes once across the frame and reveals what is under it: a title, a logo or a product.
Where the band passes, the subject appears through a mask, and a brighter specular line rides on the band like light
on glass or metal.

## Intent
- en: "light sweep", "shine effect", "reveal with light", "premium reveal", "glint on the logo", "light passing over"
- es: "barrido de luz", "brillo que pasa", "revelar con luz", "efecto premium", "destello sobre el logo"

## Use when / avoid
- Use for one premium moment: a product name, a launch title, the logo in `logo-reveal` or the end of a hook.
- Use on subjects with clean edges: heavy type, a logo, a product cut-out on a plain field.
- Avoid repeating it on more than one element per video (a sweep on everything reads as a cheap filter); avoid it on
  thin light type (the band washes it out) and over a face.

## Duration
1.5-3 s including the hold; the sweep itself 0.8-1.2 s.

## Beats (2.4 s)
- 0-0.1 s: first frame shows the subject faintly (8-15 % opacity or a dark silhouette), so the cover reads.
- 0.1-0.4 s: preparation: the field darkens 10 %, a faint edge glow appears where the band will enter.
- 0.4-1.4 s: the band crosses from upper left to lower right at 25-35 deg; behind it the subject is fully revealed,
  ahead of it the subject stays faint.
- On the key word (within 0.1 s of the band crossing the subject's centre): the specular line peaks.
- 1.4-1.8 s: the band leaves the frame; a soft residual glow on the subject fades from 30 % to 0 %.
- 1.8-2.4 s: still hold on the revealed subject.

## Layout
### 9:16 (1080 x 1920)
- Subject centred at x 540, y 640-900; type 120-170 px, logo 420-560 px wide, product cut-out 600-800 px tall within
  y 200-1260.
- Band width 280-420 px (about 1/3 of the subject width), angle 25-35 deg; it travels from fully off the subject's left
  edge to fully off its right edge, about 1600-1900 px of travel.
- Caption band free; the band itself may cross the whole frame but stays under 15 % in the caption area.
### 16:9 (1920 x 1080)
- Subject at x 960, y 500 (or the left two thirds when a person is present); band 360-520 px wide, travel 2400 px.

## Motion
- Band: a linear gradient (0 % -> 60 % -> 0 %) as the mask edge; it moves with `power2.inOut` over 0.8-1.2 s.
- Reveal mask: the subject's revealed layer is masked by a second gradient that trails the band, so pixels stay
  revealed once the band has passed.
- Specular: a 12-24 px bright line inside the band at 85-100 % white, blurred 6-10 px, travelling with the band; it
  peaks over the subject's thickest stroke.
- Subject: scale 1.02 -> 1.0 across the sweep; no other motion.
- Once per reveal. A second sweep only as a 0.6 s faint echo at 30 %, if at all.

## Palette
- Field: near-black tinted toward the brand, or a deep version of the product's own colour.
- Band: white or the warm tint of the footage's key light (2 %-8 % warm), never a rainbow.
- Subject: its real colours; for a metallic product, a 20 % brighter specular.

## Typography
- Type reveals work with heavy display faces, weight 800-900, 120-170 px, tight tracking (-2 %); thin weights lose the
  reveal.
- A subline (if any) arrives after the sweep, plain rise 30 px, 0.4 s, 36-44 px.

## Sound events
`riser` 0.6 s before the sweep (only for the main reveal), `whoosh` with the band, `success` or `impact` on the
specular peak (`impact` only if it is the one big moment of the video).

## Variations
1. **Product turn:** a product photo cut-out rotating 8-12 deg in Y (perspective 1600 px) while the band crosses it,
   so the highlight seems to come from a real light.
2. **Editorial slit:** no glow; a hard-edged 6 px white slit sweeps across the brand colour field and leaves the
   title behind it in white; flat, graphic, no blur.
3. **Window light:** the band is a blurred window shape (two vertical bars with a cross) passing over a material
   surface, as if sunlight moved across a wooden counter with the logo printed on it.

## Common mistakes
- Using it on several elements in a row; once per reveal, once or twice per video.
- A band too narrow and fast (under 0.6 s) that reads as a glitch, or too wide that washes the whole frame.
- Subject invisible in the first frame; show a faint version.
- Sweep peak missing the word; time the band's centre crossing to it.
- Crossing a face or the captions at full intensity.
