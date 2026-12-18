"""How to use every effect: the part of the catalog that says what an effect is FOR, when to pick it, where it sits on
screen and what each param means in plain units. Read by people (the editor's help), scripts and any connected model
(MCP `describe_effect`, REST `/api/catalog`), so a client can choose the right effect for a request and fill every
param correctly without reading the engine.

catalog.build() calls enrich(spec) on every EffectSpec and adds GUIDE_RULES as the catalog's top-level `guide`:
  spec.purpose      one sentence: what the effect is for
  spec.use_when     when to pick it            spec.avoid_when   when not to (editorial rules included)
  spec.status       recommended | ok | sparingly | rejected   (rejected = the user asked never to use it)
  spec.instead      better effects for the same job (rejected / sparingly ones)
  spec.intents      words a request may use for it (search; English and Spanish)
  spec.depth        behind | front | mixed | full-frame | camera | cut  (where it draws relative to the person)
  spec.position     {model, params, how}: how to move it on screen
  spec.duration     {min, typical, max} seconds of the clip
  spec.media        [{key, accepts, format}] params that take images / clips / files
  spec.example      an add_clip call that works as is
  param.unit / param.role / param.help (always present) / param.option_help {value: meaning} / param.relative
Curated text below wins; units, roles and help are inferred for anything not written here (new params included).
Keep entries one line of facts each. Times are seconds in EDIT time (the cut video) unless a param says relative.
"""
import re

# ---------------------------------------------------------------------------------------------------------------
# catalog-wide rules (the catalog's `guide` object)
# ---------------------------------------------------------------------------------------------------------------
GUIDE_RULES = {
    'time': 'Every time is seconds in EDIT time: the timeline of the cut video, 0 = its first frame. Clip start/end, `at`, '
            '`times`, `ticks`, `from`/`to` of progress-bar and `@t` frame references all use it (only the EDL uses source time). '
            'Params marked "relative": true count from the clip start instead.',
    'values': 'Params are strings or numbers. Booleans are written "1" / "0" (true/false are accepted and stored as "1"/"0"). '
              'A missing param uses its default; null in an update removes it (back to the default).',
    'text': 'Multi-line text params split lines (or items) with "|". Some take "value::label" pairs per item, e.g. '
            '"Hook::0:01|Captions::auto". Keep on-screen words short: 1-4 words per line on a vertical video.',
    'colors': 'Colours: "#RRGGBB" opaque, "#RRGGBBAA" with alpha (80 = about half, FF = opaque); also #RGB, #RGBA, rgb(), '
              'rgba(r,g,b,0.5), names white/black/transparent. Drawn things blend at that alpha; colours that tint the picture '
              '(dip, flare, vignette, split-tone) use alpha as strength. Write #RRGGBBAA when in doubt.',
    'media': 'Media params (images, source, file) take items separated by "|": "@12.4" = the frame of THIS edited video at '
             '12.4 s (live cards play from there), "C:/path/clip.mp4@3" = another clip from 3 s, an image file, or a folder of '
             'images. Upload a file first (add_asset / POST /api/uploads purpose=asset) and use the path it returns.',
    'position': 'Every graphic can be placed (describe_effect "position" names its params): (1) its own position params '
                '(text/counter pos=custom + x/y + size, sticker/emoji anchor=custom + x/y + size + angle, callout target=point + '
                'x/y + size, media layout=custom + x/y/w/h, captions y + size, highlight-box x/y/w/h, tap x/y); x/y are fractions '
                'of the frame, 0,0 = top-left, 1,1 = bottom-right; (2) the layer transform on every other graphic (kinetic, '
                'lower-third, headline-box, comment-box, messages, todo, orbit, noise, lineup, backdrop-word, led-sign, ... = '
                'position.model "layer"): it is first laid out automatically around the tracked face, then layer_x / layer_y '
                'shift it by fractions of the frame (+ = right / down; layer_y -0.25 lifts it a quarter of the frame) and '
                'layer_scale (1 = as designed, 0.2-4) sizes it about the frame centre - use them to keep a graphic off the face; '
                '(3) full-frame effects, transitions, grades and camera moves have nothing to place. plan.framing {zoom, x, y} reframes the whole base video before any effect. Push / split layouts '
                '(refs mode=push, split-headline, broll-split, split-screen, media split layouts) frame the video on the person inside '
                'the space they leave; frame_x / frame_y (fractions of the frame, + = right / down) and frame_zoom (x, 1 = fills the '
                'space) adjust it, and height / ratio set how much of the frame the panel takes. pop_out = 1 (split-screen top-bottom '
                'with me second, split-headline, refs mode=push, media layout top) lifts the person so the top of the head rises '
                'pop_height (fraction of the frame height, 0.07 default) over the panel edge, cut out of the room. split-screen '
                'ref_x / ref_y (fractions of the frame) and ref_zoom (1 = fills its pane, below 1 the whole picture on bg) move / '
                'zoom the reference in its pane. Media clips turn with angle (degrees, counter-clockwise, like stickers).',
    'lanes': 'Lanes (clip.track): camera (moves the frame), grade (colour/filters, stack in order), overlay (graphics, cards), '
             'text (titles), captions, transitions (on a cut), audio. Render order: camera, grade, overlay/text/captions in plan '
             'order, transitions last. Use the effect\'s own lane (the catalog `track`).',
    'generic': 'Every clip also takes opacity 0-1, fade_in / fade_out (s), keyframes {"param": [[t_rel, value, ease]]} (t relative '
               'to the clip start, ease linear|in|out|inout|hold), sfx ("off" or a sound name) and sfx_gain (dB).',
    'editorial': [
        'Hook (first ~6 s) is the strongest part: show examples of what is coming (refs mode=push live=1 with @t clips of later shots, '
        'orbit of @t cards), not just a headline.',
        'One graphic layer at a time: do not stack overlays/text over each other; leave clean seconds between strong moments.',
        'Captions only where nothing else is on screen, and never repeating text that is already shown.',
        'A transition on every cut point, chosen by what the cut does: zoom-in (rush into a problem/example), zoom-through (into a '
        'cutaway or new idea), zoom-out (reveal an object or the room), crash-zoom (punch line, strong claim), spin-zoom (playful, max '
        'once per video), light-leak / blur-dissolve (soft topic change), flash (reveal), dip black (chapter/time jump), shake-cut '
        '(punch line, big number).',
        'Rejected by the user, never use unless asked by name: whip ("page turn" feel), push-transition, slide (they leave a line '
        'across the frame), the-bill (receipt graphic that never fits the context).',
        'Never cover the face. Text centred behind a head is split by it: keep words short or move them. Small labels (callout text, '
        'sticker text, tap) must never sit behind the person: put them in empty space (use still / grab_frame to see where it is).',
        'References go where the person leaves empty space (above the head, beside them, over a desk); pushing the video down to make '
        'room (refs mode=push, split-headline) works well.',
        'When a layout pushes or splits the video (refs mode=push, split-headline, broll-split, split-screen, media top/bottom/left/right), '
        'check that the face stays well framed in the space left: the whole head visible, eyes around the upper third, the chin '
        'inside, the face not below ~85 % of the frame height. The framing is automatic (frame_x = frame_y = 0, frame_zoom = 1); on '
        'a close-up shot look at a still, and if the face is cut or too low, raise it with a negative frame_y (e.g. -0.05), shrink it '
        'with frame_zoom (e.g. 0.85) or make the panel smaller (height / ratio). check_edit and render warnings flag cut faces.',
        'Pop-out (pop_out=1) on a talking head under a panel (split-screen top-bottom, split-headline, refs mode=push, media top): '
        'the top of the head crosses the line over the reference - a strong, premium look for the hook or a reveal. Use it on '
        'medium / close-up shots with the head inside the frame; skip it when the head is cut by the top of the shot or the '
        'person moves a lot. Look at a still: the hair edge must be clean.',
        'Graphics must fit the context literally (what is being said at that moment), not be a gimmick. Illustrative messages are fine; '
        'real numbers only when the user gives them.',
        'Check the result: render a still at the middle of every new clip and look at it before calling the edit done.',
    ],
}

# ---------------------------------------------------------------------------------------------------------------
# per-effect guidance:  name: (purpose, use_when, avoid_when, intents, extra)
# extra keys: status, instead, depth, position (how text), duration (min, typical, max)
# ---------------------------------------------------------------------------------------------------------------
T_ZOOM = 'zoom transition across a cut'


def G(purpose, use, avoid='', intents='', **kw):
    return {'purpose': purpose, 'use_when': use, 'avoid_when': avoid, 'intents': [w.strip() for w in intents.split(',') if w.strip()], **kw}


TRANS = dict(depth='cut', duration=(0.2, 0.45, 1.2))
GRADE = dict(depth='full-frame', duration=(1.0, 5.0, 600.0))
CAM = dict(depth='camera')

EFFECTS = {
    # ---------- transitions ----------
    'zoom-in': G('Zoom transition: the shot rushes in and the next one lands from close up.', 'a cut that rushes into a problem, an example or the next point; the default energetic cut for talking heads',
                 'calm or emotional moments (use blur-dissolve)', 'transition, cut, zoom, zoom in, punch, transicion, corte, acercar', status='recommended', **TRANS),
    'zoom-out': G('Zoom transition: the shot pulls away and the next one grows back.', 'a cut that reveals: an object, the room, the result, a wider view',
                  'every cut in a row (vary with zoom-in / zoom-through)', 'transition, cut, zoom out, reveal, pull back, transicion, alejar', status='recommended', **TRANS),
    'zoom-through': G('Zoom transition in and out: punches into the shot, the next arrives pulling back.', 'cuts into a cutaway, a new idea or a new topic',
                      '', 'transition, cut, zoom in out, new idea, transicion, zoom', status='recommended', **TRANS),
    'crash-zoom': G('Violent punch into the face right before the cut; the next shot snaps in.', 'punch lines, strong claims, the payoff of the hook',
                    'more than 2-3 times per video; soft topics', 'transition, crash zoom, punch line, impact, golpe, remate', status='recommended', **TRANS),
    'spin-zoom': G('Rotating zoom through the cut with motion blur.', 'a playful beat or a big switch', 'more than once per video; serious content',
                   'transition, spin, rotate, playful, giro', status='sparingly', instead=['zoom-through', 'zoom-in'], **TRANS),
    'zoom-blur': G('Short punch-in with radial blur through a cut.', 'fast montages, quick jump cuts', '', 'transition, zoom blur, radial blur, fast cut', **TRANS),
    'warp-zoom': G('Fisheye-like lens warp while zooming through the cut.', 'hype moments, montages, tech energy', 'calm or premium content',
                   'transition, warp, fisheye, hype, montage', status='sparingly', **TRANS),
    'flash': G('Soft white flash (with bloom) on a cut.', 'a reveal, a before/after, the moment the result appears', 'many cuts in a row', 'transition, flash, white, reveal, destello', status='recommended', **TRANS),
    'dissolve': G('Plain cross-dissolve between the two shots.', 'slow, calm or emotional moments; time passing', 'energetic reels (feels slow)', 'transition, dissolve, crossfade, fundido', **TRANS),
    'blur-dissolve': G('The shot defocuses into the next one, which pulls back into focus.', 'calm, premium topic changes', '', 'transition, blur, defocus, soft, premium, desenfoque', status='recommended', **TRANS),
    'dip': G('Dip to black, white or a colour through the cut.', 'black: a chapter or time jump; white: a reveal; brand colour: a section break', '', 'transition, dip, fade to black, fade to white, chapter, negro', **TRANS),
    'luma-fade': G('The next shot appears through the brightest (or darkest) parts first.', 'atmospheric, cinematic moments', 'fast talking-head pacing', 'transition, luma, atmospheric, cinematic', **TRANS),
    'light-leak': G('A film light leak washes over the cut.', 'soft topic changes, warm vlog moments, chapter cards', '', 'transition, light leak, warm, film, vlog, luz', status='recommended', **TRANS),
    'flare': G('Anamorphic lens flare streaks across the frame on the cut.', 'tech or cinematic beats, reveals', 'every cut', 'transition, flare, lens flare, streak, destello', **TRANS),
    'film-burn': G('A white-hot film burn blooms from an edge and burns away.', 'vlog, nostalgic or retro moments', 'corporate or technical content', 'transition, film burn, retro, nostalgic, quemado', status='sparingly', **TRANS),
    'rgb-split': G('Colour channels tear apart and smear through the cut.', 'tech, glitchy energy, once in a while', 'more than once or twice per video', 'transition, rgb, chromatic, glitch, tech', status='sparingly', **TRANS),
    'shake-cut': G('Small push before the cut, then the next shot lands with a camera jolt.', 'punch lines, big numbers, beat drops', '', 'transition, impact, shake, jolt, punch line, sacudida', status='recommended', **TRANS),
    'spin': G('The shot whirls into the next one with rotational blur.', 'playful content, a big change of scene', 'serious content; more than once per video', 'transition, spin, whirl, rotate', status='sparingly', instead=['spin-zoom', 'zoom-through'], **TRANS),
    'speed-ramp': G('The footage slows, then rushes into the cut and eases out after it.', 'B-roll and action shots only', 'speech: the voice drifts up to 0.15 s near the cut', 'transition, speed ramp, slow motion, action, b-roll, velocidad',
                    status='sparingly', depth='cut', duration=(0.6, 1.0, 2.0)),
    'whip': G('Whip-pan transition with motion blur.', 'only when the user asks for a whip by name', 'always otherwise: the user rejected it (feels like turning a page)', 'transition, whip, whip pan, barrido',
              status='rejected', instead=['zoom-in', 'zoom-through', 'crash-zoom'], **TRANS),
    'push-transition': G('The next shot pushes the current one out of the frame.', 'only when the user asks for a push by name', 'always otherwise: rejected, it leaves a seam line across the frame',
                         'transition, push, empujar', status='rejected', instead=['zoom-through', 'zoom-in'], **TRANS),
    'slide': G('The next shot slides in over the current one.', 'only when the user asks for a slide by name', 'always otherwise: rejected, it leaves an edge line across the frame', 'transition, slide, deslizar',
               status='rejected', instead=['zoom-in', 'blur-dissolve'], **TRANS),
    # ---------- camera ----------
    'lean-in': G('Fast punch-in on one word (or a slow push with speed 3-4).', 'emphasis on a key word; with speed=4 a slow push that also works on screen recordings', '', 'zoom, punch in, emphasis, word, acercar, enfasis', status='recommended', duration=(0.5, 1.0, 4.0), **CAM),
    'punch-in': G('Fast zoom on the face or a point that overshoots and settles.', 'emphasis on a word or a claim; pacing on long talking shots', 'back-to-back with other camera moves',
                  'zoom, punch in, emphasis, acercar, enfasis', status='recommended', duration=(0.6, 1.5, 4.0), **CAM),
    'slow-push': G('Slow cinematic push-in to the face while the room melts out of focus.', 'serious or emotional lines, a reveal of a tip', '', 'slow push, cinematic, push in, dramatic, dramatico', duration=(2.0, 4.0, 8.0), **CAM),
    'zoom-point': G('Push in on a point (or the face), hold, ease back out.', 'show a detail: a screen, a product, a tool in hand', '', 'zoom to point, detail, zoom in, mostrar detalle, acercar', duration=(1.0, 2.0, 5.0), **CAM),
    'locked-on': G('Corner brackets snap onto the face and the camera follows it.', 'introducing the speaker, a "target" moment', '', 'brackets, target, lock, focus, enfocar', duration=(1.0, 2.0, 4.0), **CAM),
    'over-the-shoulder-zoom': G('The camera pushes into one corner with a glass graph beside the head, then the other corner with a second graph.', 'two numbers to compare (this reel vs total)',
                                'when no numbers are said', 'graph, numbers, stats, compare, grafica', duration=(3.0, 5.0, 7.0), **CAM),
    'rabbit-hole': G('The frame tunnels into itself, spinning.', 'a "down the rabbit hole" / going deeper line', 'normal talking moments', 'tunnel, infinite, deeper, recursion, tunel', status='sparingly', duration=(1.5, 2.5, 4.0), **CAM),
    'shake': G('Camera shake: handheld wobble or an impact jolt that decays.', 'impacts, a drop, an exclamation', 'long stretches (tiring)', 'shake, impact, earthquake, jolt, temblor', duration=(0.3, 0.8, 2.0), **CAM),
    'handheld': G('Subtle handheld drift: the frame floats like a hand-held camera.', 'life on static shots, stills or screen recordings', 'shots already filmed handheld', 'handheld, drift, float, organic, camara en mano', duration=(2.0, 4.0, 60.0), **CAM),
    'pan': G('Slow pan or tilt across the shot.', 'wide shots, stills, B-roll', 'talking heads (the face drifts off centre)', 'pan, tilt, drift, paneo', duration=(2.0, 4.0, 10.0), **CAM),
    'ken-burns': G('Slow push (or pull) with a gentle drift toward the face or a point.', 'stills, B-roll, faceless and voice-over videos', '', 'ken burns, slow zoom, still, photo, foto', duration=(3.0, 5.0, 12.0), **CAM),
    'glitch': G('Digital glitch: RGB split, displaced slices, scanlines (spikes at `at`).', 'tech topics, an error, a "broken" moment', 'more than once or twice', 'glitch, error, digital, broken, falla',
                status='sparingly', depth='camera', duration=(0.3, 0.6, 1.5)),
    'bg-replace': G('Replaces everything behind the person (blur, image, video, colour, gradient) with clean edges.', 'a messy background, a branded backdrop, faking a studio',
                    'when the background is part of the story (jobsite, product)', 'background, replace background, blur background, green screen, fondo, cambiar fondo', depth='behind', duration=(2.0, 5.0, 600.0)),
    'chroma-key': G('Keys out a green or blue screen behind the person (auto screen colour, clean plate, despill, refined hair) and puts a colour, image, video, blur or the Video rows behind them.',
                    'footage shot on a green or blue screen: put the person in a set, over a B-roll clip (mode transparent + a full clip on a Video row), or over a brand colour',
                    'footage with no screen behind the person (use bg-replace); a screen that only covers part of the frame without a garbage matte (person = on)',
                    'chroma key, green screen, blue screen, key out, keying, cutout, screen, croma, pantalla verde, fondo verde, recortar',
                    status='recommended', depth='behind', duration=(1.0, 5.0, 3600.0)),
    # ---------- objects and depth (track_object / depth_at first) ----------
    'object-hide': G('Blurs, pixelates or covers a tracked object for as long as it is on screen.', 'a logo, a screen, a number plate, a document that must not be read',
                     'removing watermarks or marks of other people\'s work', 'hide, blur logo, pixelate, censor, privacy, ocultar, pixelar, difuminar', depth='front', duration=(1.0, 4.0, 600.0)),
    'object-spotlight': G('Everything but the tracked object goes darker, so the eye goes to it.', 'the product, the tool, the screen the person talks about',
                          'long stretches (the room feels gloomy)', 'spotlight, focus, highlight object, look at this, destacar, enfocar objeto', depth='full-frame', duration=(1.0, 2.5, 6.0)),
    'object-outline': G('A glowing outline follows the tracked object.', '"look at this": a product, a part, a tool in the hand', 'several outlines at once',
                        'outline, glow, highlight, contour, contorno, resaltar', status='recommended', depth='front', duration=(1.0, 2.5, 6.0)),
    'object-sticker': G('A live cut-out copy of the tracked object pops onto the frame, bigger, with a white border and a shadow.', 'showing the product big next to the person; a playful callout',
                        'over the face (choose x / y with find_space)', 'sticker, cutout, cut out, product, recorte, pegatina', depth='front',
                        position='x / y = centre of the sticker (fractions of the frame); scale, rotate', duration=(1.5, 2.5, 5.0)),
    'object-front': G('Keeps the tracked object in front of graphics that go behind the person: a title BEHIND the object.', 'a big word behind a held product, a laptop, a car',
                      'objects that move fast or are thin (the edge shows)', 'behind object, text behind, depth, occlusion, detras del objeto', depth='behind', duration=(1.0, 3.0, 10.0)),
    'depth-focus': G('Focus pull by depth: what is far from the focal plane goes soft; keyframe focus to pull between the person and the room.', 'a cinematic reveal, drawing the eye to the person or to something behind them',
                     'screen recordings, flat graphics', 'focus pull, rack focus, depth of field, bokeh, blur background, desenfoque, foco', depth='full-frame', duration=(1.0, 3.0, 20.0)),
    'depth-front': G('Everything nearer than a depth plane stays in front of graphics that go behind the person: a title placed at a depth.', 'a word between the wall and the desk, text behind the furniture and the person',
                     'flat scenes with nothing in front of the wall', 'depth text, text at depth, behind furniture, 3d text, profundidad', depth='behind', duration=(1.0, 3.0, 10.0)),
    'photo-depth': G('A still photo as a slow 2.5D camera move: near things move more than far ones.', 'photos, product shots, references that would otherwise sit still',
                     'screenshots and flat graphics (nothing to separate)', 'parallax, 2.5d, photo move, ken burns 3d, foto, paralaje', depth='full-frame', duration=(2.0, 4.0, 10.0)),
    # ---------- captions ----------
    'captions': G('Short animated captions with the spoken word highlighted, read from the corrected words.', 'support text where nothing else is on screen; long talking stretches',
                  'over other text or graphics; repeating words already on screen', 'captions, subtitles, subtitulos, texto, words, transcript', status='recommended', depth='front',
                  position='y = height of the caption line (fraction of the frame height, 0.76 default = lower third); size = letter size', duration=(1.0, 4.0, 600.0)),
    # ---------- text ----------
    'text': G('Animated title (pop, typewriter, highlight, slide, reveal, bounce, glitch, fade) with optional boxes; the general-purpose text effect.',
              'any title, label, keyword or quote on screen', 'over other text; long sentences', 'text, title, headline, label, word, quote, titulo, texto, frase', status='recommended', depth='front',
              position='pos = auto | above-head | top | middle | bottom | custom; with custom, x / y are the centre (fractions of the frame); behind=1 tucks it behind the person', duration=(1.0, 3.0, 10.0)),
    'kinetic': G('Big words slam in behind the person, one line per spoken beat.', 'a spoken line of 2-4 short beats; the hook', 'long lines (they get split by the head)', 'kinetic text, words, behind head, typography, texto detras',
                 status='recommended', depth='behind', duration=(1.5, 2.5, 5.0)),
    'headline-box': G('Punch-in with a clean two-line headline, the second line in a white box.', 'the topic of the video, a claim', '', 'headline, title, box, claim, titular', depth='front', duration=(2.0, 3.0, 5.0)),
    'split-headline': G('A headline card slides down and pushes the video into the bottom of the frame, framed on the person.', 'opening a section with a headline while the speaker keeps talking', '',
                        'headline, split, push down, card, titular', status='recommended', depth='full-frame', duration=(2.0, 3.0, 6.0),
                        position='height = how much of the frame the card takes; frame_x / frame_y / frame_zoom move / scale the video under it (0 / 0 / 1 = automatic, face framed); '
                                 'pop_out = 1 lifts the top of the head pop_height over the card'),
    'backdrop-word': G('A giant word drops in behind the person.', 'one big keyword', 'more than one word', 'big word, backdrop, behind, keyword, palabra', depth='behind', duration=(1.5, 2.5, 4.0)),
    'spotlight': G('Lights go down, the person stays lit, a title behind the head (look=sparkle: golden rays).', 'a reveal: "my tip", "the secret"', '', 'spotlight, reveal, tip, title behind, foco, revelar',
                   status='recommended', depth='behind', duration=(2.0, 3.0, 5.0)),
    'led-sign': G('Lights drop and a glowing LED sign types itself out behind the person.', 'a brand word, a mood word', '', 'neon, led, sign, glow, letrero', depth='behind', duration=(2.0, 3.0, 5.0)),
    'red-collage': G('Black and white person, a giant red word behind, stacked type beside.', 'a bold editorial moment', 'serious or technical content', 'collage, editorial, red, bold', status='sparingly', depth='mixed', duration=(2.0, 3.0, 5.0)),
    'pastel-word': G('Soft lavender backdrop, a giant word behind and a profile card that gets followed.', 'creator intros, follow calls', '', 'pastel, profile, follow, intro', depth='mixed', duration=(2.0, 3.0, 5.0)),
    'cover-star': G('The person becomes a magazine cover, the title behind the head.', 'a playful "cover" moment, creator intros', '', 'magazine, cover, revista, portada', status='sparingly', depth='mixed', duration=(2.0, 3.0, 5.0)),
    'reject-stamp': G('A big red stamp slams onto the screen.', 'saying no to a bad idea, a myth, a wrong way', 'over the face (it sits under the chin by default)', 'stamp, rejected, no, wrong, myth, rechazado, sello', depth='front', duration=(1.0, 1.5, 3.0)),
    'match-cut': G('News pages cut on one word, locked behind the head.', 'a word that is "in the news" or a trend', '', 'match cut, news, headlines, noticia', status='sparingly', depth='behind', duration=(1.5, 2.0, 3.0)),
    'headline-wall': G('A wall of headlines piles up behind the head, then a total pops in front.', 'showing a body of work: many titles + a total', 'when no list of titles exists', 'headlines, wall, portfolio, results, titulares',
                       depth='mixed', duration=(2.0, 3.0, 5.0)),
    'lower-third': G('Name and role slide in at the bottom.', 'introducing the speaker or a guest', 'over captions (same zone)', 'lower third, name, title, intro, nombre, presentacion', status='recommended', depth='front',
                     position='y = height (fraction of the frame), side = left | right', duration=(2.5, 4.0, 6.0)),
    'counter': G('A number counts up (or down) with a punch at the end.', 'any number said aloud: money, views, percentages, time saved', 'numbers the user did not give', 'number, counter, count up, stat, money, numero, contador, cifra',
                 status='recommended', depth='mixed', position='pos = auto | above-head | top | middle | bottom | custom (+ x / y); behind = behind the person', duration=(1.5, 3.0, 5.0)),
    # ---------- cards / references ----------
    'refs': G('Reference cards pop into the empty space, or the video slides down under a panel of them.', 'the hook (examples of what is coming); showing examples, sources, other clips',
              'more than 6 cards; over the face', 'references, examples, cards, clips, b-roll, referencias, ejemplos', status='recommended', depth='front',
              position='mode=space puts cards in the empty zone (zone auto|top|left|right); mode=push slides the video down under a panel (height = panel size; '
                       'frame_x / frame_y / frame_zoom move / scale the video under it, 0 / 0 / 1 = automatic, face framed; pop_out = 1 lifts the top '
                       'of the head pop_height over the panel); layer_x/layer_y/layer_scale move the cards', duration=(2.0, 2.5, 6.0)),
    'orbit': G('Cards circle the head: in front at the bottom, behind at the top.', 'the hook: showing many examples at once', 'serious topics', 'orbit, cards, examples, hook, circle, orbita',
               status='recommended', depth='mixed', duration=(2.0, 3.0, 5.0)),
    'noise': G('Cards pile up behind the head, one every quarter second.', '"so much content / noise" lines', '', 'pile, cards, noise, overload, saturation', depth='behind', duration=(2.0, 3.0, 4.0)),
    'lineup': G('Numbered tiles fan out in an arc above the head.', 'a list of names, steps or options', '', 'list, tiles, ranking, lineup, lista', depth='behind', duration=(2.0, 3.0, 5.0)),
    'carousel-spin': G('Cards spin around the person in a 3D carousel, then stop.', 'showing a collection of work', '', 'carousel, spin, cards, collection, carrusel', depth='mixed', duration=(2.0, 3.0, 5.0)),
    'phone-fan': G('Phones fan out in front of the person under a two-line headline.', 'showing several reels / app screens', '', 'phones, fan, screens, apps, telefonos', depth='front', duration=(2.0, 3.0, 5.0)),
    'profile-wall': G('A profile grid fills the wall behind while a counter ticks up.', 'showing a creator profile and its numbers', '', 'profile, grid, followers, views, perfil', depth='behind', duration=(2.0, 3.0, 5.0)),
    'place-in-grid': G('The person shrinks into the centre tile of a 3x3 grid while 8 cards pop in around.', 'showing a feed or a body of work around the speaker', '', 'grid, feed, profile, cuadricula', depth='full-frame', duration=(2.0, 2.5, 4.0)),
    'broll-split': G('Split screen: B-roll on top with a sticker, the person on the bottom (framed on the face).', 'showing an example while still talking', '', 'split, b-roll, example, pantalla dividida', depth='full-frame', duration=(2.0, 3.0, 6.0),
                     position='height = how much of the frame the b-roll takes; frame_x / frame_y / frame_zoom move / scale the video in the bottom part'),
    'split-screen': G('Split screen: a reference (photo, frame or live clip) and the person, top/bottom or side by side.', 'before/after, showing what is talked about while talking', 'when a thin divider line would bother (set divider=0)',
                      'split screen, side by side, before after, comparison, pantalla dividida', depth='full-frame', duration=(2.0, 3.0, 10.0),
                      position='layout top-bottom | left-right, me first | second, ratio = the reference share; frame_x / frame_y / frame_zoom move / scale the video in your pane; '
                               'ref_x / ref_y / ref_zoom move / scale the reference in its pane (0 / 0 / 1 = fills it; ref_zoom below 1 shows the whole picture on bg); '
                               'top-bottom with me second: pop_out = 1 lifts the top of the head pop_height over the reference'),
    'cutaway': G('Full-frame B-roll: a clip or image covers the shot while the voice keeps going.', 'showing the thing being talked about; hiding a jump cut', 'covering the speaker for too long (> 4 s)',
                 'b-roll, cutaway, insert, footage, clip, image, recurso, inserto', status='recommended', depth='full-frame', duration=(1.0, 2.0, 6.0)),
    'media': G('Another video, photo or sound of the project on a Video row: a face cam in a corner over a screen recording, a split, side by side, or a full-frame cutaway.',
               'combining recordings (face cam + screen), showing a second angle or a photo in a box, switching the main picture for a section, adding a sound of the project',
               'a still frame of this video (use cutaway / refs with @t)',
               'media, video, clip, picture in picture, pip, face cam, webcam, screen recording, screen, split, side by side, second camera, angle, b-roll, '
               'camara, pantalla, grabacion de pantalla, dividida, otro video', status='recommended', depth='front', duration=(1.0, 5.0, 3600.0),
               position='layout = full | pip-br | pip-bl | pip-tr | pip-tl | top | bottom | left | right (the box follows the picture shape), '
                        'or layout custom + x / y (centre) and w / h (size), fractions of the frame; crop_* trims the file first; split layouts with push: '
                        'frame_x / frame_y / frame_zoom move / scale the main video in the other half (layout top: pop_out = 1 lifts the top of the head '
                        'pop_height over the clip); angle turns the clip (degrees, counter-clockwise)'),
    'check-pills': G('Grid-paper room, cards pinned behind, blue pills that get clicked.', 'a feature list for a product or a workflow', '', 'pills, features, checklist, buttons', depth='mixed', duration=(2.0, 3.0, 5.0)),
    # ---------- social / data ----------
    'comment-box': G('A comments sheet above the head types a comment, posts it, gets a heart and a reply.', 'answering a viewer comment; "comment X to get Y" calls to action', '', 'comment, reply, viewer, cta, comentario, responder',
                     status='recommended', depth='front', duration=(2.5, 3.5, 6.0)),
    'messages': G('Message notifications pop in one after another, stacking up.', 'what people say / ask; DMs; showing several comments', 'more than 5 messages', 'messages, notifications, dms, comments, chat, mensajes, comentarios, notificaciones',
                  status='recommended', depth='front', position='y = where the bottom of the stack sits (fraction of the frame height); layer_x/layer_y/layer_scale move the stack', duration=(2.0, 3.0, 6.0)),
    'todo': G('A checklist card beside the head that ticks items off as they are said.', 'a list of steps said aloud: tick each one on its word', '', 'todo, checklist, steps, list, tick, pasos, lista',
              status='recommended', depth='front', duration=(2.5, 3.5, 8.0)),
    'checklist': G('A task list builds under the chin: each step spins, then ticks green.', 'a process or a set of results', '', 'checklist, process, steps, tasks, lista', depth='front', duration=(3.0, 4.0, 8.0)),
    'apple-toggles': G('A phone settings card flips its switches on, one line at a time.', 'turning things "on": features, habits, settings', '', 'toggles, switches, settings, on off, interruptores', depth='front', duration=(2.0, 3.0, 6.0)),
    'tier-list': G('A tier list drops in and the pick flies into S tier.', 'ranking options, "the best way to..."', '', 'tier list, ranking, best, compare, ranking', depth='front', duration=(2.5, 3.0, 5.0)),
    'tap': G('A Follow button pops up and flips to Following.', 'a follow call to action at the end', 'over the face (set x / y into empty space)', 'follow, cta, subscribe, button, seguir',
             depth='front', position='x / y = button centre (fractions of the frame); at = when it is tapped', duration=(1.5, 2.0, 3.0)),
    'pause-point': G('Freezes the frame and points at something with a hand-drawn arrow and a label.', 'pointing at a detail on screen', '', 'pause, point, arrow, freeze, look here, senalar',
                     depth='front', position='label_x = horizontal position of the label (fraction of the frame width)', duration=(1.5, 2.0, 3.0)),
    'uninstall': G('A glitchy uninstall bar breaks the frame apart.', 'quitting a habit or an app', '', 'uninstall, delete, quit, glitch, desinstalar', status='sparingly', depth='front', duration=(1.5, 2.0, 3.0)),
    'reel-frame': G('The video shrinks into a reel card with like / comment / share icons.', 'talking about a reel or a post', '', 'reel, post, frame, instagram, tiktok, publicacion', depth='full-frame', duration=(2.0, 2.5, 4.0)),
    'glass-widgets': G('Frosted glass phone widgets float around the head with an Edited-by pill.', 'a tech / productivity aesthetic moment', 'busy shots', 'widgets, glass, dashboard, ui, aesthetic',
                       status='sparingly', depth='mixed', duration=(3.0, 4.0, 6.0)),
    'the-bill': G('Prints instructions like a receipt into the wall above the head.', 'only when the user asks for a receipt by name', 'always otherwise: rejected, it never fit the context',
                  'receipt, bill, ticket, recibo', status='rejected', instead=['todo', 'checklist', 'messages'], depth='behind', duration=(2.0, 3.0, 4.0)),
    'sticker': G('A hand-drawn doodle or illustration (check, arrow, star, warning...) draws itself on next to the person.', 'a small accent on a word: check, warning, idea, money, time', 'over the face; behind the person',
                 'sticker, doodle, icon, drawing, arrow, check, star, dibujo, icono', status='recommended', depth='front',
                 position='anchor = face-right | face-left | above-head | corners | center | custom (+ x / y); size, angle', duration=(1.0, 2.0, 4.0)),
    'emoji': G('An emoji or sticker of our own library (faces, hands, hearts, symbols, arrows, money, time, chat, business, clinic, food, nature), flat or soft 3D, pops in next to the person.',
               'a reaction or an accent on a word: love, laugh, idea, money, booked, done, fire; several in a row as a mood', 'over the face; more than one or two at once',
               'emoji, sticker, reaction, icon, heart, like, laugh, fire, money, emoticono, pegatina', status='recommended', depth='front',
               position='anchor = face-right | face-left | above-head | corners | center | custom (+ x / y); size, angle', duration=(1.0, 2.0, 4.0)),
    'callout': G('A circle, arrow, box or brackets draw around the face (or a point) with a label.', 'pointing at the speaker or a detail with a short label', 'labels behind the person (keep them in empty space)',
                 'callout, circle, arrow, highlight, label, marcar, circulo, flecha', status='recommended', depth='front',
                 position='target = face | point (+ x / y); label_side = auto | left | right | top', duration=(1.5, 2.5, 4.0)),
    'highlight-box': G('For screen recordings: dim everything except a box, or outline / mark it, with optional zoom.', 'screen recordings, documents, a detail in the shot', 'talking-head shots',
                       'highlight, box, screen recording, focus, resaltar, pantalla', depth='front', position='x / y = top-left corner, w / h = size (fractions of the frame)', duration=(1.5, 3.0, 8.0)),
    'progress-bar': G('A thin progress bar (or chapter segments) fills along the top or bottom.', 'long videos, tutorials, step-by-step chapters', '', 'progress, bar, chapters, timeline, progreso, barra',
                      depth='front', position='pos = top | bottom', duration=(5.0, 10.0, 3600.0)),
    'shortcut-rain': G('Keyboard keys rain down behind the person.', 'talking about shortcuts, software, speed', '', 'keys, keyboard, shortcuts, rain, teclado, atajos', depth='behind', duration=(2.0, 3.0, 5.0)),
    'countdown-flip': G('A 3-2-1 flip clock above the head.', 'a countdown before a reveal', '', 'countdown, timer, 3 2 1, cuenta regresiva', depth='front', duration=(2.0, 3.0, 5.0)),
    'scribble': G('Marker doodles draw themselves around the person.', 'a playful "this is me" or emphasis moment', '', 'scribble, doodle, marker, garabato', depth='front', duration=(1.5, 2.5, 4.0)),
    'dot-reveal': G('The shot builds itself out of glowing dots, then snaps into the full picture.', 'an opening or a tech reveal', '', 'dots, reveal, intro, pixels, puntos', status='sparingly', depth='full-frame', duration=(1.5, 2.0, 3.0)),
    'liquid-glass-graph': G('A liquid glass card under the chin with a climbing graph and a counting number (look=bento: a dashboard).', 'growth, results, a KPI said aloud', 'numbers the user did not give',
                            'graph, chart, growth, kpi, results, stats, grafica, crecimiento', status='recommended', depth='front', duration=(2.0, 3.0, 5.0)),
    'timeline': G('Dark red cinematic grade with an editing timeline, a REC timecode and a playhead.', 'talking about editing or video production', '', 'timeline, editing, rec, timecode, edicion', status='sparingly', depth='mixed', duration=(2.0, 3.0, 5.0)),
    # ---------- grade / filters ----------
    'moody': G('A moody colour grade: darker, softer, teal shadows.', 'a dramatic stretch', '', 'moody, dark, grade, color, oscuro', depth='full-frame', duration=(1.0, 3.0, 600.0)),
    'swipe': G('A before / after slider that sweeps across the frame.', 'showing a before and after of a grade or a change', '', 'before after, swipe, slider, comparison, antes despues', depth='full-frame', duration=(2.0, 3.0, 5.0)),
    'adjust': G('Basic colour correction in one pass (exposure, contrast, highlights, shadows, temperature, saturation...).', 'fixing a shot: too dark, too warm, flat', '', 'color correction, exposure, brightness, contrast, corregir color, brillo', **GRADE),
    'exposure': G('Brighten or darken in stops with a soft highlight roll-off.', 'a shot that is too dark or too bright', '', 'exposure, brightness, darker, brighter, brillo, exposicion', **GRADE),
    'contrast': G('An S-curve for more punch (or flatter with negative values).', 'flat or washed-out footage', '', 'contrast, punch, contraste', **GRADE),
    'saturation': G('Saturation and vibrance (vibrance spares skin).', 'dull or over-saturated colours', '', 'saturation, vibrance, colorful, saturacion', **GRADE),
    'white-balance': G('Temperature (cool / warm) and tint (green / magenta).', 'a colour cast: too blue, too orange, too green', '', 'white balance, temperature, warm, cool, tint, balance de blancos', **GRADE),
    'curves': G('Tone curves: master and per-channel points.', 'precise tonal grading', '', 'curves, tone curve, curvas', **GRADE),
    'lut': G('Apply a .cube colour LUT.', 'the user gives a LUT / a brand look', '', 'lut, cube, look, color grade', **GRADE),
    'black-white': G('Black and white with a channel mixer and optional toning (sepia...).', 'flashbacks, dramatic or retro moments', '', 'black and white, bw, monochrome, sepia, blanco y negro', **GRADE),
    'split-tone': G('Tints shadows and highlights with two colours (teal / orange by default).', 'a cinematic look', '', 'split tone, teal orange, cinematic, look', **GRADE),
    'film-look': G('A finished film look in one clip: colour, grain and vignette.', 'a cinematic or vintage feel for a section', '', 'film look, cinematic, vintage, grain, pelicula', **GRADE),
    'vignette': G('Darkens (or lightens) the frame edges; can follow the face.', 'drawing the eye to the speaker', '', 'vignette, edges, focus, vineta', **GRADE),
    'sharpen': G('Unsharp mask on the brightness only.', 'slightly soft footage', 'noisy footage', 'sharpen, sharp, detail, nitidez', **GRADE),
    'grain': G('Film grain, mono or colour.', 'a filmic texture', '', 'grain, film, texture, grano', **GRADE),
    'blur': G('Blur the frame: gaussian, tilt-shift band, or background only (portrait mode).', 'background blur for focus, a dreamy moment, a tilt-shift look', 'covering text that must be read',
              'blur, portrait, background blur, tilt shift, desenfoque', **GRADE),
}

# ---------------------------------------------------------------------------------------------------------------
# param meanings: (fx or '*', key) -> {help, unit, role, option_help, relative}
# ---------------------------------------------------------------------------------------------------------------
TARGET_HELP = {'face': 'the tracked face (the frame centre when no face is found)', 'center': 'the frame centre', 'point': 'the x / y point'}
POS_HELP = {'auto': 'the effect picks a free spot (above the head when there is room)', 'above-head': 'centred above the head', 'top': 'top of the frame',
            'middle': 'middle of the frame', 'bottom': 'bottom of the frame', 'custom': 'centre at x / y'}
ANCHOR_HELP = {'face-right': 'right of the face', 'face-left': 'left of the face', 'above-head': 'above the head', 'top-left': 'top-left corner', 'top-right': 'top-right corner',
               'bottom-left': 'bottom-left corner', 'bottom-right': 'bottom-right corner', 'center': 'frame centre', 'custom': 'centre at x / y'}
REFS_MODE = {'auto': 'space when there is empty room beside the person, else push', 'space': 'cards pop into the empty space', 'push': 'the video slides down under a panel of cards'}

PARAMS = {
    ('*', 'at'): dict(help='the cut point the transition is centred on, absolute edit time (default: the middle of the clip); put it exactly on a cut (get_timeline lists them) and keep it inside the clip',
                      unit='s (edit time)', role='timing'),
    ('*', 'target'): dict(help='what the move aims at', role='position', option_help=TARGET_HELP),
    ('*', 'images'): dict(role='media'),
    ('*', 'layer_x'): dict(role='position', unit='fraction of the frame width (+ = right)'),
    ('*', 'layer_y'): dict(role='position', unit='fraction of the frame height (+ = down)'),
    ('*', 'layer_scale'): dict(role='position', unit='scale factor (1 = as designed)'),
    ('*', 'seed'): dict(help='random seed: the same number gives the same pattern, change it for a variation', unit='integer', role='style'),
    ('*', 'times'): dict(help='when each line / word lands, absolute edit times separated by | (one per line; take them from the word times of the transcript)', unit='s (edit time) list'),
    ('*', 'mix'): dict(unit='0-1 strength'),
    ('*', 'mix_end'): dict(unit='0-1 strength'),
    ('text', 'pos'): dict(option_help=POS_HELP, role='position'),
    ('counter', 'pos'): dict(option_help=POS_HELP, role='position'),
    ('text', 'anim'): dict(help='how the text enters', option_help={'pop': 'scales in with a bounce', 'spring': 'springy scale', 'typewriter': 'typed letter by letter', 'highlight': 'words get a highlight box as they are said (use times)',
                                                                     'slide': 'slides up', 'reveal': 'a bar wipes it in', 'bounce': 'drops and bounces', 'glitch': 'glitches in', 'fade': 'fades in', 'none': 'static, no entrance'}),
    ('text', 'bg'): dict(option_help={'none': 'no box (shadow only)', 'box': 'a box behind each line', 'pill': 'a rounded pill behind each line'}),
    ('text', 'times'): dict(help='absolute edit times when each word lands / is highlighted, separated by | (anim typewriter / highlight / pop)'),
    ('sticker', 'anchor'): dict(option_help=ANCHOR_HELP, role='position'),
    ('emoji', 'name'): dict(help='the item: a name from list_emojis / search_emojis (English keywords: heart, laugh, thumbs-up, rocket, tooth, calendar-check...); an unknown name is refused with suggestions', role='content'),
    ('emoji', 'anchor'): dict(option_help=ANCHOR_HELP, role='position'),
    ('emoji', 'color'): dict(help="recolours the item's main colour: a brand colour (get_brand_kit palette), or a skin tone for hands", role='style'),
    ('sticker', 'icon'): dict(help='which drawing: line doodles (check, cross, arrow, circle, underline, scribble) or illustrations (pow, star, sparkle, heart, bubble, hardhat, calendar, clock, coin, cash, warning, tools, bulb, question)'),
    ('callout', 'target'): dict(option_help={'face': 'around the tracked face', 'point': 'around the x / y point'}, role='position'),
    ('callout', 'label_side'): dict(role='position', help='where the label goes; auto picks empty space (labels must never sit behind the person)'),
    ('refs', 'mode'): dict(option_help=REFS_MODE, role='position'),
    ('refs', 'zone'): dict(role='position', help='space mode: where the cards go (auto = the emptiest zone)'),
    ('refs', 'labels'): dict(help='one short label per card, separated by | (same order as images)'),
    ('*', 'frame_x'): dict(role='position', unit='fraction of the frame width (+ = right; 0 = face centred)'),
    ('*', 'frame_y'): dict(role='position', unit='fraction of the frame height (+ = down, - = up; 0 = automatic framing)'),
    ('*', 'frame_zoom'): dict(role='position', unit='x the automatic size (1 = fills the space; < 1 shows a blurred fill around)'),
    ('refs', 'live'): dict(help='1 = each card plays its clip from its @time (needs @t or clip.mp4@t items); 0 = still frames'),
    ('captions', 'words'): dict(help='leave empty: captions read the project\'s corrected words (words_out.json, edit time); set_words fixes spelling or timing', role='content'),
    ('captions', 'y'): dict(role='position', help='vertical position of the caption line (0 = top, 1 = bottom)'),
    ('captions', 'size'): dict(role='position'),
    ('captions', 'max'): dict(help='how many words show at once'),
    ('lower-third', 'y'): dict(role='position'), ('lower-third', 'side'): dict(role='position'),
    ('messages', 'y'): dict(role='position', help='where the bottom of the message stack sits (fraction of the frame height)'),
    ('messages', 'text'): dict(help='one message per item, separated by | (keep each under ~40 characters, at most 5)'),
    ('comment-box', 'text'): dict(help='the comment that gets typed (the viewer\'s word or question)'),
    ('comment-box', 'handle'): dict(help='user name shown on the comment, without @'),
    ('todo', 'ticks'): dict(help='absolute edit times when each item gets ticked, separated by | (one per item; use the word times where each step is said)'),
    ('apple-toggles', 'ticks'): dict(help='when each switch flips, seconds FROM THE CLIP START separated by | (one per row)', unit='s from the clip start, list', relative=True),
    ('apple-toggles', 'pos'): dict(role='position'),
    ('progress-bar', 'pos'): dict(role='position'),
    ('progress-bar', 'from'): dict(role='timing'), ('progress-bar', 'to'): dict(role='timing'),
    ('tap', 'at'): dict(help='when the button is tapped, absolute edit time (default 45% into the clip)'),
    ('tap', 'x'): dict(role='position'), ('tap', 'y'): dict(role='position'),
    ('glitch', 'at'): dict(help='optional: the glitch peaks at this absolute edit time (put it on a cut to hide the cut)'),
    ('highlight-box', 'x'): dict(role='position', help='left edge of the box (fraction of the frame width)'), ('highlight-box', 'y'): dict(role='position', help='top edge of the box (fraction of the frame height)'),
    ('highlight-box', 'w'): dict(role='position', help='box width (fraction of the frame width)'), ('highlight-box', 'h'): dict(role='position', help='box height (fraction of the frame height)'),
    ('pause-point', 'label_x'): dict(role='position'),
    ('reject-stamp', 'y'): dict(role='position'),
    ('media', 'src'): dict(help='ONE file of the project: a video, photo or sound (add_asset / the upload return its path; a bare name is looked up in assets/)', role='media', unit='one file path'),
    ('media', 'in'): dict(unit='s (file time)', role='timing'),
    ('media', 'speed'): dict(unit='x (1 = real time)', role='timing'),
    ('media', 'w'): dict(unit='fraction of the frame width (1 = the whole width)'),
    ('media', 'h'): dict(unit='fraction of the frame height (1 = the whole height)'),
    ('media', 'volume'): dict(unit='dB', role='style'),
    ('media', 'offset'): dict(unit='s (file time minus source time)', role='timing'),
    ('media', 'sync'): dict(role='timing'),
    ('media', 'angle'): dict(role='position', unit='degrees, counter-clockwise (-180..180)'),
    ('media', 'layout'): dict(option_help={'custom': 'the box x / y / w / h', 'full': 'covers the whole frame (switch the main picture for a section)',
                                           'pip-br': 'small box bottom right (face cam over a screen recording)', 'pip-bl': 'small box bottom left',
                                           'pip-tr': 'small box top right', 'pip-tl': 'small box top left', 'top': 'top half (split)', 'bottom': 'bottom half (split)',
                                           'left': 'left half (side by side)', 'right': 'right half (side by side)'}),
    ('cutaway', 'images'): dict(help='ONE item: "@t" (this video from t s, plays), "C:/clip.mp4@t" (another clip from t), or an image / folder'),
    ('split-screen', 'images'): dict(help='the reference: "@t" / "clip.mp4@t" (a frame, or plays with live=1) or image files; pick chooses which item'),
    ('bg-replace', 'source'): dict(role='media', help='mode image / video: an image or video file; "@12.5" = a frame of this video (video mode plays from 12.5 s); clip.mp4@3'),
    ('chroma-key', 'source'): dict(role='media', help='mode image / video: an image or video file of the project; "@12.5" = a frame of this video (video mode plays from 12.5 s); clip.mp4@3'),
    ('chroma-key', 'plate_at'): dict(role='timing', unit='s (edit time)'),
    ('chroma-key', 'view'): dict(role='style', option_help={'final': 'the result', 'matte': 'white = kept, black = removed, grey = see-through (look for grey holes in the person and grey noise in the screen)',
                                                            'spill': 'white where despill took screen colour out of the subject', 'plate': 'the clean plate: should look like an even, empty screen'}),
    ('lut', 'file'): dict(role='media', help='a .cube LUT file (upload it as an asset first)'),
    ('kinetic', 'text'): dict(help='one line per spoken beat, separated by | (2-4 lines of 1-2 words; the last line uses the accent colour)'),
    ('kinetic', 'overlap'): dict(help='how far the block tucks behind the head (x face width; 0 = sits above the head)', unit='x face width'),
    ('counter', 'to'): dict(help='the final number as shown: 250K, $1.2M, 97%, 4.8 (prefix / suffix are taken from it)'),
    **{('curves', c): dict(help=f'{c} channel curve: points x,y like Master (empty = unchanged)') for c in ('red', 'green', 'blue')},
    **{('black-white', c): dict(help=f'how much the {c} channel adds to the grey (channel mixer weight)') for c in ('red', 'green', 'blue')},
    ('liquid-glass-graph', 'to'): dict(help='the final value as shown, e.g. 59% or 12K'),
}

# keys that position an effect on screen (besides the ones written above)
POSITION_KEYS = {'frame_x', 'frame_y', 'frame_zoom', 'ref_x', 'ref_y', 'ref_zoom', 'pop_out', 'pop_height', 'ratio', 'x', 'y', 'w', 'h', 'pos', 'anchor', 'side', 'zone', 'label_x', 'label_side', 'layer_x', 'layer_y', 'layer_scale', 'align', 'layout', 'me', 'lines_y', 'right_y'}
STYLE_HINTS = {'font', 'color', 'accent', 'bg', 'look', 'style', 'grade', 'anim', 'out', 'shape', 'icon'}
DURATION_KEYS = {'fade_in', 'fade_out', 'fade', 'stagger', 'in', 'out', 'delay', 'count_for', 'draw_time', 'out_time', 'gap', 'hold'}


def _unit(fx, p):
    """A plain unit for a param, from its type, label and help."""
    k, ty = p['key'], p.get('type')
    lab = f"{p.get('label', '')} {p.get('help', '')}".lower()
    if ty == 'time':
        return 's (edit time) list' if p.get('multiple') else 's (edit time)'
    if ty == 'color': return 'colour #RRGGBB or #RRGGBBAA'
    if ty == 'bool': return '"1" / "0"'
    if ty == 'enum': return 'one of the options'
    if ty == 'emoji': return 'emoji name (list_emojis / search_emojis)'
    if ty == 'font': return 'font: a bundled option, a catalogue family "Family:700" (search_fonts) or user:<name>'
    if ty == 'media': return 'media items separated by |'
    if ty == 'words': return 'JSON words file'
    if ty == 'comments': return 'JSON list of {name, handle, avatar, text, image}, or Name::text lines'
    if ty == 'text': return 'text; items separated by |' if p.get('multiline') else 'text'
    if 'px at 1080' in lab: return 'px at 1080 wide (scales with the frame)'
    if '(deg' in lab or k in ('angle', 'rotation', 'spin'): return 'degrees'
    if '(hz' in lab or k == 'freq': return 'Hz'
    if 'stops' in lab: return 'stops (EV)'
    if 'radians' in lab: return 'radians per second'
    if 'chars/s' in lab: return 'characters per second (0 = auto)'
    if 'x face width' in lab: return 'x face width'
    if 'x size' in lab: return 'fraction of the text size'
    if 'speed' in k and ('clip' in lab or 'rate' in lab): return 'x playback speed'
    if '(s)' in lab or k in DURATION_KEYS: return 's (duration)'
    if 'x frame width' in lab or (k == 'size' and ty == 'float' and (p.get('max') or 9) <= 1): return 'fraction of the frame width'
    if k in ('x', 'label_x', 'w') or 'fraction of width' in lab: return 'fraction of the frame width (0 = left, 1 = right)'
    if k in ('y', 'h', 'lines_y', 'right_y', 'focus') or 'fraction of the frame height' in lab or 'fraction of height' in lab: return 'fraction of the frame height (0 = top, 1 = bottom)'
    if k in ('zoom', 'push', 'from') and ty == 'float' and (p.get('min') or 0) >= 1: return 'scale factor (1 = no zoom)'
    if k in ('temperature', 'tint') and (p.get('max') or 0) >= 100: return '-100..100 (cool / green .. warm / magenta)'
    if ty == 'int': return 'count' if k in ('count', 'max', 'segments', 'blocks', 'from', 'pick') else 'integer'
    lo, hi = p.get('min'), p.get('max')
    if ty == 'float' and lo is not None and hi is not None and lo >= -1 and hi <= 1: return '0-1 amount' if lo >= 0 else '-1..1 amount'
    if ty == 'float': return 'number'
    return ''


def _role(fx, p, spec):
    k, ty = p['key'], p.get('type')
    if ty == 'media': return 'media'
    if ty in ('time',) or k in ('times', 'ticks'): return 'timing'
    if ty == 'words': return 'content'
    if k in POSITION_KEYS and k not in ('align',): return 'position'
    if ty == 'text': return 'content'
    if k in STYLE_HINTS or ty in ('color', 'enum', 'font'): return 'style'
    return 'style' if ty in ('float', 'int', 'bool') else 'content'


def _help(fx, p, own=''):
    """The param in words: its label, what the engine's own note says, the range or options and the default."""
    lab = p.get('label') or p['key']
    ty = p.get('type')
    head = lab[0].upper() + lab[1:]
    if own and own.lower() not in head.lower(): head = f'{head}: {own}'
    bits = [head]
    if ty in ('int', 'float') and p.get('min') is not None and p.get('max') is not None: bits.append(f"{p['min']} to {p['max']}")
    if ty == 'enum' and p.get('options'): bits.append('one of ' + ', '.join(f'"{o}"' for o in p['options']))
    if ty == 'text' and p.get('multiline') and '|' not in own: bits.append('items separated by |')
    if ty == 'color': bits.append('#RRGGBB or #RRGGBBAA (alpha)')
    d = p.get('default')
    if ty == 'bool' and d is not None: bits.append(f'default "{1 if d in (True, 1, "1") else 0}" ("1" = on, "0" = off)')
    elif d not in (None, ''): bits.append(f'default "{d}"' if isinstance(d, str) else f'default {d}')
    elif d is None and ty not in ('media', 'words', 'time', 'text'): bits.append('default: chosen by the effect')
    return '; '.join(bits)


def _media(spec):
    out = []
    for p in spec['params']:
        if p.get('type') != 'media': continue
        accept = p.get('accept') or (['.cube'] if p['key'] == 'file' else ['@t', 'clip.mp4@t', 'image', 'folder'])
        if spec['name'] == 'media': accept = ['video', 'image', 'audio']
        fmt = ('one item' if spec['name'] in ('cutaway', 'media') or p['key'] in ('source', 'file') else 'items separated by |')
        out.append({'key': p['key'], 'accepts': accept, 'format': fmt,
                    'example': '/abs/path/look.cube' if p['key'] == 'file' else '/abs/path/<project>.studio/assets/face.mp4' if spec['name'] == 'media'
                    else ('@4.2' if fmt == 'one item' else '@4.2|@9.8|@15.1')})
    return out


def _position(spec, g):
    keys = [p['key'] for p in spec['params'] if p.get('role') == 'position']
    depth = g.get('depth', 'front')
    if spec['category'] == 'transition' or spec['track'] == 'transitions':
        return {'model': 'cut', 'params': [k for k in ('target', 'x', 'y') if any(p['key'] == k for p in spec['params'])],
                'how': 'sits on a cut: set at = the cut time and centre the clip on it; zooms aim with target (face / center / point + x / y)'}
    if spec['track'] == 'camera' or depth == 'camera':
        return {'model': 'camera', 'params': [k for k in ('target', 'x', 'y') if any(p['key'] == k for p in spec['params'])],
                'how': 'moves the whole frame; aim with target / x / y where present'}
    if depth == 'full-frame' and not keys:
        return {'model': 'full-frame', 'params': [], 'how': 'covers or re-lays-out the whole frame; nothing to place'}
    if 'layer_x' in keys:
        layer = ('then move the whole graphic with layer_x / layer_y (fractions of the frame, + = right / down, -1..1: layer_y -0.25 '
                 'lifts it a quarter of the frame, layer_x 0.2 moves it a fifth to the right) and resize it with layer_scale '
                 '(about the frame centre, 1 = as designed, 0.2..4); use them to keep it off the face')
        own = g.get('position')
        return {'model': 'layer', 'params': keys, 'how': (own + '; ' if own else 'laid out automatically around the tracked face; ') + layer}
    if keys:
        return {'model': 'params', 'params': keys, 'how': (g.get('position') or 'placed by its position params: ' + ', '.join(keys))
                + '; x / y are fractions of the frame (0 = left / top, 1 = right / bottom)'}
    return {'model': 'auto', 'params': [], 'how': g.get('position') or 'placed automatically from the tracked face; no position params'}


def _example(spec, g):
    d = (g.get('duration') or (None, spec['default_duration'], None))[1] or spec['default_duration']
    start = 2.0
    ex = {'fx': spec['name'], 'start': start, 'end': round(start + d, 3), 'params': {}}
    if spec['category'] == 'transition' or spec['track'] == 'transitions' or spec['name'] == 'speed-ramp':
        ex.update(start=round(4.0 - d / 2, 3), end=round(4.0 + d / 2, 3)); ex['params']['at'] = 4.0
    for p in spec['params']:
        if spec['name'] == 'media': continue
        if p.get('type') == 'media': ex['params'][p['key']] = '@3.5' if p['key'] in ('source',) or spec['name'] == 'cutaway' else '@3.5|@8.2|@12.0'
        elif p.get('role') == 'content' and p.get('type') == 'text' and p.get('default') not in (None, ''): ex['params'][p['key']] = p['default']
    if spec['name'] == 'lut': ex['params'] = {'file': '/abs/path/look.cube'}
    if spec['name'] == 'captions': ex['params'] = {}
    if spec['name'] == 'media': ex['params'] = {'src': '/abs/path/<project>.studio/assets/screen.mp4', 'layout': 'pip-br', 'radius': 0.12, 'shadow': 0.5}
    return ex


def enrich(spec):
    """Add the guidance of GUIDE / PARAMS (and inferred units, roles, help) to one EffectSpec, in place."""
    name = spec['name']
    g = EFFECTS.get(name, {})
    for p in spec['params']:
        extra = {**PARAMS.get(('*', p['key']), {}), **PARAMS.get((name, p['key']), {})}
        if extra.get('relative') and p.get('multiple'):            # relative times are not moved with the clip
            p.pop('multiple', None); p['type'] = 'text'
        own = p.get('help', '')
        for k, v in extra.items():
            if k == 'help' and own and k not in PARAMS.get((name, p['key']), {}) and p['key'] not in ('at',): continue
            p[k] = v
        if p.get('option_help') and p.get('options'): p['option_help'] = {o: h for o, h in p['option_help'].items() if o in p['options']}
        p.setdefault('role', _role(name, p, spec))
        u = _unit(name, p)
        if u: p.setdefault('unit', u)
        p['help'] = _help(name, p, p.get('help', ''))                          # label + note + range / options + default
    spec['purpose'] = g.get('purpose') or (spec.get('desc', '')[:1].upper() + spec.get('desc', '')[1:]).rstrip('.') + '.'
    spec['use_when'] = g.get('use_when', '')
    spec['avoid_when'] = g.get('avoid_when', '')
    spec['status'] = g.get('status', 'ok')
    if g.get('instead'): spec['instead'] = list(g['instead'])
    words = set(g.get('intents', [])) | {spec['category'], spec['track'], name.replace('-', ' '), spec.get('label', '').lower()}
    spec['intents'] = sorted(w for w in words if w)
    spec['depth'] = g.get('depth', 'cut' if spec['category'] == 'transition' else 'front')
    lo, mid, hi = g.get('duration') or (min(0.2, spec['default_duration']), spec['default_duration'], max(spec['default_duration'] * 3, 1.0))
    spec['duration'] = {'min': lo, 'typical': mid, 'max': hi}
    spec['position'] = _position(spec, g)
    m = _media(spec)
    if m: spec['media'] = m
    spec['example'] = _example(spec, g)
    return spec


def search_words(text):
    """Lower-case words of a request (accents folded), for matching `intents`."""
    import unicodedata
    t = unicodedata.normalize('NFKD', text.lower())
    t = ''.join(ch for ch in t if not unicodedata.combining(ch))
    return [w for w in re.split(r'[^a-z0-9]+', t) if w]
