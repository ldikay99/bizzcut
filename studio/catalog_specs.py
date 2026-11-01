"""Curated catalog metadata (docs/CONTRACT.md EffectSpec) for every registered effect.

SPECS[name] = {name, label, category, track, desc, default_duration, params:[{key, type, default, min, max, step,
options, label, help, multiline}]}. Ranges and enums are hand-set from how each effect reads its params; `default`
is what the effect uses when the key is missing, so a clip with no params renders exactly the defaults listed here.
param types: int | float | text | color | enum | bool | time | media | words | comments.
`media` params may also carry `slots` (how many pictures the effect shows: a number, or the key of its count param)
and `slot_labels` (the key of a "|" lines param whose line i captions picture i), so editors can fill and label them.
Every `color` param also carries `alpha: True`: it accepts alpha (#RRGGBBAA, #RGBA, rgba(), ...) and the engine draws it
semi-transparent (formats in docs/CONTRACT.md, parser: vendor/fx.py parse_colour).
"""
import re

from .common import fx
from .media_clip import LAYOUTS as MEDIA_LAYOUTS, MEDIA_EXT

F = fx()
FONTS = ['montb', 'anton', 'inter', 'archivo', 'serif', 'didone', 'hand', 'mono']
BASE_FONTS = ['bold', 'anton', 'serif', 'ui', 'uib', 'mont', 'montb', 'didone', 'didoneb', 'hand', 'mono']
GRADES = ['moody', 'bw', 'warm', 'cool', 'pop']
DIRS = ['left', 'right', 'up', 'down']
EMOJI_ANIMS = ('pop', 'bounce', 'wiggle', 'float', 'spin-in', 'burst', 'none')


def p(key, type, default=None, label=None, help=None, **kw):
    d = {'key': key, 'type': type, 'default': default, 'label': label or key.replace('_', ' ').capitalize()}
    if help: d['help'] = help
    if type == 'text' and isinstance(default, str) and '|' in default: d.setdefault('multiline', True)
    if type == 'color': d['alpha'] = True                            # every colour may be semi-transparent
    # sizes and positions in fractions of the frame width: editors show them as pixels at 1080 wide (0.095 = 103 px)
    if help and ('x frame width' in help or 'fraction of the frame width' in help): d['unit'] = 'w'
    d.update(kw); return d


def f(key, default, lo, hi, label=None, help=None, step=None):
    return p(key, 'float', default, label, help, min=lo, max=hi, **({'step': step} if step else {}))


def i(key, default, lo, hi, label=None, help=None):
    return p(key, 'int', default, label, help, min=lo, max=hi)


def e(key, default, options, label=None, help=None):
    return p(key, 'enum', default, label, help, options=options)


FONT_HELP = ('a bundled font (the options), any family of the free catalogue ("Roboto", "Roboto:700", "Playfair Display:700i"; '
             'search_fonts) or a font uploaded to the project ("user:<name>"); characters it lacks fall back to a font of their script')


FIT_HELP = ('a line wider than the frame: shrink = the whole text gets smaller until it fits; wrap = keep the size and break '
            'into more lines between words (between characters for scripts written without spaces), shrinking only when '
            'one word alone does not fit. New clips use wrap')


def fnt(key, default, options, label='Font', help=FONT_HELP):
    """A font: one of the bundled options, a catalogue family or a user font (vendor/textlayout.py)."""
    return p(key, 'font', default, label, help, options=options)


def t(key, default='', label=None, help=None, multiline=None):
    d = p(key, 'text', default, label, help)
    if multiline is not None: d['multiline'] = multiline
    return d


def col(key, default, label=None, help=None): return p(key, 'color', default, label, help)
def b(key, default, label=None, help=None): return p(key, 'bool', default, label, help)
MEDIA_HELP = ('pictures, in order, separated by |: "@12.5" = the frame of this video at edit time 12.5 s, "clip.mp4@3" = the '
              'frame of another clip at 3 s, an image file (photo / screenshot, absolute path, e.g. an uploaded project asset), '
              'a video file (its frame at 1 s), or a folder (every image in it). Empty = frames picked from this video')


def media(key='images', help=MEDIA_HELP, slots=None, slot_labels=None):
    d = p(key, 'media', '', 'Images', help)
    if slots is not None: d['slots'] = slots
    if slot_labels: d['slot_labels'] = slot_labels
    return d


COMMENTS_HELP = ("people's comments / messages exactly as they were written, shown in order. A JSON list of objects "
                 '{"name", "handle", "avatar", "text", "image"} (all optional; avatar = photo of the person: an image file or "@t" '
                 'frame, else their initials; image = a screenshot of the real comment, shown as the card instead of drawn text), '
                 'or simply lines separated by | : "text" or "Name::text" or "Name::text::avatar". Set = replaces the default animation')


def comments(): return p('comments', 'comments', '', "People's comments", COMMENTS_HELP)
def at(): return p('at', 'time', None, 'Cut at', 'edit time of the cut (default: the middle of the clip)')
def lines(key='text', default='', label='Text', help='lines separated by |'): return p(key, 'text', default, label, help, multiline=True)
def times(key, help): return p(key, 'text', '', key.capitalize(), help + ' (edit-time seconds separated by |)')


MIX = [f('mix', 1.0, 0, 1, 'Strength', 'like the opacity of an adjustment layer', 0.05),
       p('mix_end', 'float', None, 'Strength at end', 'optional: ramps from Strength at the start to this at the end', min=0, max=1, step=0.05),
       f('fade_in', 0.0, 0, 5, 'Fade in (s)', step=0.05), f('fade_out', 0.0, 0, 5, 'Fade out (s)', step=0.05)]
SKIN = f('protect_skin', 0.0, 0, 1, 'Protect skin', 'keep skin tones close to the original', 0.05)


def S(name, label, category, track, desc, dur, params):
    return {'name': name, 'label': label, 'category': category, 'track': track, 'desc': desc, 'default_duration': dur, 'params': params}


def grade_spec(name, label, desc, params, dur=5.0):
    return S(name, label, 'grade', 'grade', desc, dur, params + MIX)


def aim(default='face'):
    return [e('target', default, ['face', 'center', 'point'], 'Aim at', 'face (centre when no face is tracked), centre, or the X/Y point'),
            f('x', 0.5, 0, 1, 'X (point)', step=0.01), f('y', 0.5, 0, 1, 'Y (point)', step=0.01)]


AIM = aim()


def framing(where='the space the layout leaves you'):
    """the footage inside a push / split layout (studio.pushframe): 0 / 0 / 1 = the automatic framing on the person"""
    return [f('frame_x', 0.0, -0.5, 0.5, 'Footage X', f'moves the video sideways inside {where} (fraction of the frame width; 0 = face centred)', 0.005),
            f('frame_y', 0.0, -0.5, 0.5, 'Footage Y', f'moves the video up (-) or down (+) inside {where} (fraction of the frame height; '
              '0 = automatic: eyes on the upper third, head and chin inside)', 0.005),
            f('frame_zoom', 1.0, 0.5, 2.5, 'Footage zoom', 'scales the video inside it (1 = automatic: fills it; below 1 a blurred fill shows around it)', 0.01)]


def popout(where='the panel'):
    """pop-out (studio.pushframe): the top of the head over the panel edge, cut out by the person matte"""
    return [b('pop_out', False, 'Head over the panel', f'the top of your head rises over the edge of {where}, cut out of the room '
              '(the framing lifts you so it does; the rest of the panel stays)'),
            f('pop_height', 0.07, 0.02, 0.2, 'Head rise', 'with pop_out: how far the top of the head rises over the edge '
              '(fraction of the frame height)', 0.005)]


SLOW = e('ease', 'smooth', ['smooth', 'linear', 'inout'], 'Easing', 'smooth = steady with soft ends')


SPECS = {s['name']: s for s in [
    # ---------- base: cards & motion ----------
    S('noise', 'The Noise', 'cards', 'overlay', 'reels pile up behind your head, one every quarter second', 3.0, [media(slots=10), f('size', 0.34, 0.15, 0.6, 'Card size', 'fraction of the frame width')]),
    S('lineup', 'The Lineup', 'cards', 'overlay', 'numbered tiles fan out in an arc above your head', 3.0, [lines('text', '|'.join(F.NAMES), 'Tiles')]),
    S('orbit', 'Orbit', 'cards', 'overlay', 'your reels circle your head: in front at the bottom, behind you at the top', 3.0,
      [media(slots='count'), i('count', 6, 1, 12, 'Cards'), f('size', 0.2, 0.1, 0.35, 'Card size'), f('speed', 1.9, 0, 5, 'Speed', 'radians per second')]),
    S('carousel-spin', 'Carousel Spin', 'cards', 'overlay', 'your reels spin around you in a 3D carousel, then slow to a stop', 3.0,
      [media(slots='count'), i('count', 8, 3, 12, 'Cards'), f('size', 0.3, 0.15, 0.45, 'Card size'), f('turns', 1.1, 0.2, 4, 'Turns')]),
    S('phone-fan', 'Phone Fan', 'cards', 'overlay', 'your reels fan out like a hand of phones in front of you, under a two-line headline', 3.0,
      [media(slots=4), lines('text', '22 effects.|zero editing apps.', 'Headline')]),
    S('profile-wall', 'Profile Wall', 'cards', 'overlay', 'your profile grid fills the wall behind you while a counter ticks up', 3.0,
      [media(slots=8), i('count', 197000, 0, 100000000, 'Count'), t('label', 'views', 'Swaps to'), t('name', 'yourhandle', 'Name'), t('sub', 'top reel', 'Subtitle')]),
    S('place-in-grid', 'Place in Grid', 'cards', 'overlay', 'you shrink into the centre tile of your 3x3 profile grid while 8 reels pop in around you', 2.5,
      [media(slots=8, slot_labels='views'), lines('views', '2.4M|847K|1.2M|312K|3.4M|596K|268K|1.8M|3.1M', 'View counts', 'one per tile (picture i), the 9th is yours')]),
    S('broll-split', 'B-roll Split', 'cards', 'overlay', 'split screen: b-roll on top with a price-tag sticker, you on the bottom', 3.0,
      [media(slots=1), t('text', '4 hrs  →  4 min', 'Sticker'), i('pick', 0, 0, 20, 'Image #', 'which picture of the list is shown (0 = first)'),
       f('height', 0.5, 0.2, 0.8, 'B-roll height', 'fraction of the frame the b-roll takes at the top', 0.01), *framing('the bottom part')]),
    S('check-pills', 'Check Pills', 'social', 'overlay', 'grid-paper room, your reels pinned behind you and blue pills that get clicked', 3.0,
      [media(slots=9), lines('text', 'Hook|Captions|Cuts|B-roll', 'Pills'), t('handle', '@yourhandle', 'Board 1'), t('board', 'Reels  ·  22 effects', 'Board 2')]),
    S('refs', 'References', 'cards', 'overlay', 'example cards pop into the empty space, or the video slides down under a panel of them', 2.5,
      [media(slots=3, slot_labels='labels'), lines('labels', '', 'Labels', 'caption pill under each card: line i = picture i'), t('title', '', 'Title'), e('mode', 'auto', ['auto', 'space', 'push'], 'Mode'), e('zone', 'auto', ['auto', 'top', 'left', 'right'], 'Zone'),
       col('accent', '#D97757', 'Accent'), f('stagger', 0.16, 0, 0.6, 'Stagger (s)'), b('live', False, 'Play clips', 'each card plays its clip from its @time'),
       f('aspect', 0.62, 0.4, 1.5, 'Card aspect'), f('height', 0.4, 0.2, 0.6, 'Panel height'),
       e('panel', 'blur', ['blur', 'solid'], 'Panel background', 'push mode: blurred shot, or a solid brand panel'), *framing('the space under the panel (push mode)'),
       *popout('the panel of cards (push mode)')]),
    S('zoom-in', 'Zoom In', 'transition', 'transitions', 'the shot rushes in, the next one lands from close up', 0.4, [at(), f('amount', 0.7, 0.2, 1.5, 'Zoom'), f('blur', 1.0, 0, 2, 'Motion blur'), *AIM]),
    S('zoom-out', 'Zoom Out', 'transition', 'transitions', 'the shot pulls away into the frame, the next one grows back', 0.4, [at(), f('amount', 0.45, 0.1, 1, 'Zoom'), f('blur', 1.0, 0, 2, 'Motion blur'), *AIM]),
    S('zoom-through', 'Zoom In / Out', 'transition', 'transitions', 'punches into the shot, the next one arrives pulling back out', 0.45, [at(), f('amount', 0.8, 0.2, 1.5, 'Zoom'), *AIM]),
    S('crash-zoom', 'Crash Zoom', 'transition', 'transitions', 'a violent punch into the face before the cut, the next shot snaps in', 0.3, [at(), f('amount', 1.0, 0.3, 1.6, 'Zoom'), *AIM]),
    S('spin-zoom', 'Spin Zoom', 'transition', 'transitions', 'rotates and zooms through the cut with motion blur', 0.45, [at(), f('amount', 0.6, 0.2, 1.2, 'Zoom'), f('angle', 35, 5, 90, 'Rotation'), *AIM]),
    S('cutaway', 'B-roll Cutaway', 'cards', 'overlay', 'full-frame B-roll: a clip or image covers the shot while the voice keeps going', 2.0,
      [media(slots=1), f('speed', 1.0, 0.25, 4, 'Clip speed'), f('zoom', 1.06, 1, 1.4, 'Slow push'), f('fade', 0.15, 0, 1, 'Fade (s)'),
       e('fit', 'cover', ['cover', 'contain'], 'Fit'),
       e('move', 'push', ['push', 'pull', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'none'], 'Move', 'cover only: pans travel across the spare room of the zoom')]),
    # ---------- media clips (studio/media_clip.py): files of the project on a Video row ----------
    S('media', 'Media clip', 'media', 'video', 'another video, photo or sound of the project on a Video row: picture in picture, split, side by side or full frame', 5.0,
      [p('src', 'media', '', 'File', 'the video, photo or sound shown: a file of the project (an uploaded asset path)', slots=1, inside='project',
         accept=list(MEDIA_EXT)),
       f('in', 0.0, 0, 86400, 'Start in the file (s)', 'file time at the clip start', 0.01), f('speed', 1.0, 0.25, 4, 'Speed', step=0.05),
       e('layout', 'custom', list(MEDIA_LAYOUTS), 'Layout', 'custom = the box below; the others compute it from the picture'),
       f('x', 0.5, -1, 2, 'Centre x', 'fraction of the frame width', 0.001), f('y', 0.5, -1, 2, 'Centre y', 'fraction of the frame height', 0.001),
       f('w', 1.0, 0.02, 4, 'Width', 'fraction of the frame width', 0.001), f('h', 1.0, 0.02, 4, 'Height', 'fraction of the frame height', 0.001),
       e('fit', 'cover', ['cover', 'contain'], 'Fit', 'cover fills the box (cropping), contain shows the whole picture'),
       f('crop_l', 0.0, 0, 0.95, 'Crop left', step=0.005), f('crop_t', 0.0, 0, 0.95, 'Crop top', step=0.005),
       f('crop_r', 0.0, 0, 0.95, 'Crop right', step=0.005), f('crop_b', 0.0, 0, 0.95, 'Crop bottom', step=0.005),
       f('radius', 0.0, 0, 0.5, 'Corner radius', 'fraction of the short side', 0.005), f('border', 0.0, 0, 80, 'Border', 'px at 1080 wide', 0.5),
       col('border_color', '#FFFFFF', 'Border colour'), f('shadow', 0.0, 0, 1, 'Shadow', step=0.05), col('bg', '#00000000', 'Background', 'fills the box behind a contained picture'),
       f('angle', 0.0, -180, 180, 'Angle', 'turns the clip, degrees counter-clockwise (like stickers)', 0.5),
       b('push', True, 'Make room', 'split layouts: the main video moves into the other half, framed on the person'), *framing('the other half (split layouts with Make room)'),
       *popout('the clip (layout top with Make room)'),
       f('volume', 0.0, -40, 12, 'Volume (dB)', '0 = as loud as the voice (with Match)', 0.5), b('mute', False, 'Mute'),
       b('match', True, 'Match the voice', 'level the clip sound to the voice before the volume'),
       b('sync', False, 'Follow the edit', 'file time = source time of the edit + offset (a second camera of the same moment)'),
       f('offset', 0.0, -86400, 86400, 'Sync offset (s)', 'file time minus source time', 0.001)]),
    # ---------- base: camera ----------
    S('lean-in', 'Lean In', 'camera', 'camera', 'a fast punch-in on one word', 1.0, [f('zoom', 1.45, 1, 2, 'Zoom'), f('speed', 0.18, 0.05, 3, 'Ease time (s)')]),
    S('locked-on', 'Locked On', 'camera', 'camera', 'corner brackets snap onto your face and the camera follows you', 2.0, [t('text', 'LOCKED ON', 'Tag'), f('zoom', 1.35, 1, 2, 'Zoom')]),
    S('slow-push', 'Slow Push', 'camera', 'camera', 'a slow cinematic push-in to your face, the room melting out of focus', 4.0, [f('zoom', 1.6, 1, 2, 'Zoom'), f('blur', 0.006, 0, 0.02, 'Background blur', step=0.001)]),
    S('rabbit-hole', 'Rabbit Hole', 'camera', 'camera', 'the frame tunnels into itself, spinning', 2.5, [f('ratio', 0.62, 0.4, 0.85, 'Ratio'), f('speed', 0.8, 0, 3, 'Speed'), f('spin', 10, -45, 45, 'Spin (deg)')]),
    S('over-the-shoulder-zoom', 'Over the Shoulder Zoom', 'camera', 'camera', 'the camera pushes into one corner, a glass graph pops beside your head, then the other corner with a second graph', 5.0,
      [f('zoom', 2.0, 1.2, 2.5, 'Zoom'), lines('text', 'Views · this reel|Top reels · total', 'Graph labels'), t('to', '197K|672K', 'Graph values', 'two values separated by |')]),
    # ---------- base: text ----------
    S('backdrop-word', 'Backdrop Word', 'text', 'text', 'a giant word drops in behind you', 2.5, [t('text', 'STUDIO', 'Word'), fnt('font', 'bold', BASE_FONTS), col('color', '#F4E9D8', 'Colour')]),
    S('spotlight', 'Spotlight', 'text', 'text', 'kill the lights, keep you lit (look=sparkle: golden rays and a gold word)', 3.0,
      [t('text', '', 'Word'), e('look', '', ['', 'sparkle'], 'Look'), col('color', '#FFB7A5', 'Colour'), f('push', 1.1, 1, 1.5, 'Push-in'), fnt('font', 'serif', BASE_FONTS)]),
    S('kinetic', 'Kinetic Text', 'text', 'text', 'big words slam in behind the person, one line per spoken beat, tucked behind the head', 2.5,
      [lines('text', 'BIG|IDEA'), times('times', 'when each line lands'), fnt('font', 'anton', BASE_FONTS), col('color', '#FFFAF0', 'Colour'), col('accent', '#FFD60A', 'Last line'),
       f('overlap', 0.45, 0, 1.5, 'Tuck behind head', 'x face width')]),
    S('headline-box', 'Headline Box', 'text', 'text', 'a punch-in with a clean two-line headline, the second line in a white box', 3.0, [lines('text', 'How I edit|my reels in minutes.'), f('zoom', 1.2, 1, 1.6, 'Zoom')]),
    S('split-headline', 'Split Headline', 'text', 'text', 'a headline card slides down and pushes you into the bottom of the frame', 3.0,
      [lines('text', 'Studio|edits my|reels.'), t('hl', 'edits', 'Highlighted word'), col('color', '#22C55E', 'Accent'), t('pill', 'in seconds →', 'Pill'),
       f('height', 0.36, 0.2, 0.5, 'Card height', 'fraction of the frame the headline card takes at the top', 0.01), *framing('the space under the card'),
       *popout('the headline card')]),
    S('led-sign', 'LED Sign', 'text', 'text', 'the lights drop and a glowing LED sign types itself out behind you', 3.0, [lines('text', 'STUDIO'), col('color', '#FF9230', 'Colour'), f('push', 1.08, 1, 1.4, 'Push-in')]),
    S('red-collage', 'Red Collage', 'text', 'text', 'black and white you, a giant red word behind, kinetic type stacked beside you', 3.0,
      [t('text', 'EDIT', 'Word'), lines('lines', 'ONE CLIP.|22 EFFECTS.|ZERO APPS.', 'Lines'), t('tag', 'REC  ·  RED COLLAGE', 'Tag'), col('color', '#EE2222', 'Colour')]),
    S('pastel-word', 'Pastel Word', 'text', 'text', 'a soft lavender backdrop, a giant word behind you and a profile card that gets followed', 3.0,
      [t('text', 'REELS', 'Word'), t('name', 'Your Name', 'Name'), t('handle', '@yourhandle  ·  ', 'Handle'), t('role', 'creator', 'Role')]),
    S('cover-star', 'Cover Star', 'text', 'text', 'you become a magazine cover, the title behind your head (look=editorial: a fashion cover)', 3.0,
      [t('text', 'VIBE', 'Title'), e('look', '', ['', 'editorial'], 'Look'), col('color', '#E82434', 'Colour'), col('accent', '#A8465E', 'Accent (editorial)'),
       t('issue', 'THE CREATOR ISSUE  ·  2026', 'Issue line'), lines('lines', '22 effects|you can steal|no editor|needed', 'Cover lines'),
       f('lines_y', 0.575, 0.3, 0.9, 'Lines height (editorial)'), lines('right', 'the art of the|effortless edit', 'Right lines (editorial)'), f('right_y', 0.715, 0.3, 0.95, 'Right height (editorial)')]),
    S('reject-stamp', 'Reject Stamp', 'text', 'text', 'a big red stamp slams onto the screen', 1.5,
      [t('text', 'REJECTED', 'Word'), col('color', '#D62828', 'Colour'), p('y', 'float', None, 'Height', 'fraction of the frame height (default under your chin)', min=0, max=1), f('angle', 12, -45, 45, 'Angle')]),
    S('match-cut', 'Match Cut', 'text', 'text', 'news pages cut on one word, locked in place behind your head', 2.0, [t('text', 'Studio', 'Word'), col('color', '#D62828', 'Box colour')]),
    S('headline-wall', 'Headline Wall', 'text', 'text', 'a wall of your reel headlines piles up behind your head, then your total views pop in front', 3.0,
      [lines('text', 'Protect your personal data in 5 minutes::197K views|Easiest no-code scroll animation websites::124K views|How to make your resume stand out::83K views|'
             'Same shot, two edits::61K views|The tool that halved my editing time::40K views|Automate your inbox in 10 minutes::38K views|'
             'Protect your personal data on the internet::140K views', 'Headlines', 'title::views, separated by |'),
       i('count', 13, 1, 30, 'Cards'), f('gap', 0.09, 0.02, 0.4, 'Gap (s)'), t('total', '672K', 'Total'), t('label', 'views from 7 reels', 'Total label')]),
    S('comment-box', 'Comment Box', 'social', 'overlay', 'a comments sheet above your head types your word, posts it, gets a heart and your reply; '
      "with `comments` it shows people's real comments instead (avatar, name, text, or screenshots), popping in one after another and scrolling", 3.5,
      [comments(), t('text', 'EFFECTS', 'Comment'), e('look', '', ['', 'bar'], 'Look'), t('handle', 'yourhandle', 'Handle', 'your account (reply author; "Add a comment for ..." in the comments list)'), t('reply', 'Sent you the pack', 'Reply'), t('chip', '22 effects', 'Chip')]),
    # ---------- base: social / data ----------
    S('the-bill', 'The Bill', 'social', 'overlay', 'prints every instruction like a ticket, into the wall above your head', 3.0,
      [lines('text', 'ORDER #0042|1x orbit|1x spotlight|1x lean-in|cut the dead air|TOTAL: 1 take', 'Lines')]),
    S('todo', 'To-Do', 'social', 'overlay', 'a checklist card beside your head that ticks off as you talk', 3.5,
      [lines('text', 'record the clip|cut the dead air|post it', 'Items'), t('title', 'TO DO', 'Title'), times('ticks', 'when each item gets ticked')]),
    S('checklist', 'Checklist', 'social', 'overlay', 'a task list builds under your chin: each step spins, then ticks green', 4.0,
      [lines('text', 'Found your face::every frame|Cut you out of the room::matte|Put the text behind you::depth|Graded the colour::warm|Rendered in 4K::2160p', 'Rows', 'text::meta, separated by |'),
       t('title', 'Editing your clip', 'Title')]),
    S('tap', 'Follow Tap', 'social', 'overlay', 'a Follow button pops up and flips to Following', 2.0,
      [p('at', 'time', None, 'Tap at', 'edit time of the tap (default 45% in)'), p('x', 'float', None, 'X', 'fraction of width', min=0, max=1), p('y', 'float', None, 'Y', 'fraction of height', min=0, max=1), col('color', '#7C5CFF', 'Following colour')]),
    S('pause-point', 'Pause & Point', 'social', 'overlay', 'freeze the frame and point at something with a hand-drawn arrow', 2.0, [t('text', 'look here', 'Label'), col('color', '#FFD60A', 'Colour'), f('label_x', 0.72, 0.1, 0.9, 'Label X')]),
    S('uninstall', 'Uninstall', 'social', 'overlay', 'a glitchy uninstall bar that breaks the frame apart', 2.0, [t('text', 'Uninstalling...', 'Label')]),
    S('reel-frame', 'Reel Frame', 'social', 'overlay', 'your video shrinks into a reel card with like/comment/share icons', 2.5, [t('text', '@your.handle', 'Handle')]),
    S('shortcut-rain', 'Shortcut Rain', 'motion', 'overlay', 'keyboard keys rain down behind you', 3.0, [lines('text', 'cmd|/|C|V|Z|esc|tab|shift|enter|opt', 'Keys'), i('count', 26, 4, 80, 'Keys falling')]),
    S('countdown-flip', 'Countdown Flip', 'motion', 'overlay', 'a 3, 2, 1 flip clock above your head', 3.0, [i('from', 3, 1, 9, 'Count from')]),
    S('scribble', 'Scribble', 'motion', 'overlay', 'marker doodles draw themselves around you', 2.5, [t('text', 'me!', 'Label'), col('color', '#FFD60A', 'Colour')]),
    S('glass-widgets', 'Glass Widgets', 'social', 'overlay', 'frosted glass phone widgets and mini dashboards float around your head, with an Edited-by pill', 4.0,
      [e('look', '', ['', 'simple'], 'Look'), e('grade', 'warm', GRADES + ['none'], 'Grade'), f('dark', 0.22, 0, 1, 'Glass darkness'), t('title', 'Studio', 'Tile title'), t('text', '38', 'Big number'),
       lines('sub', 'effects|one clip', 'Tile lines'), t('name', 'Your Name', 'Name'), t('handle', '@yourhandle', 'Handle'), t('pill', 'Edited with |Studio', 'Pill (simple)', 'plain|bold parts'),
       t('label', 'glass UI', 'Render label (simple)'), t('song', 'soft UI pops', 'Now playing'), t('day', 'WED', 'Day'), t('date', '21', 'Date'), t('event', 'Post 2 reels · tonight', 'Event')]),
    S('apple-toggles', 'Settings Toggles', 'social', 'overlay', 'a phone settings card flips its switches on, one line at a time', 3.0,
      [lines('text', 'One clip|Pick the effects|Zero editing apps', 'Rows'), e('pos', 'above', ['above', 'below'], 'Position'), times('ticks', 'when each switch flips (seconds into the clip)'),
       col('color', '#34C759', 'On colour'), f('overlap', 0.08, -0.5, 1, 'Tuck behind head'), f('zoom', 1.12, 1, 1.5, 'Push-in')]),
    S('tier-list', 'Tier List', 'social', 'overlay', 'a tier list drops in front of you and your pick flies into S tier', 3.0,
      [t('title', 'best way to edit a reel?', 'Question'), t('item', 'Studio', 'Your pick'), lines('others', 'templates|timelines|apps|doing it by hand', 'Other tiers (B, C, D, F)')]),
    S('messages', 'Messages', 'social', 'overlay', 'message notifications pop in one after another, creamy glass with a soft glow, stacking up; '
      "with `comments` each notification is a real person's message (their avatar, name and words, or a screenshot of it)", 3.0,
      [comments(), lines('text', 'how did you edit this??|wait, which app is this|send me the effects pls|EFFECTS', 'Messages', 'one notification per line (used when `comments` is empty)'), t('title', 'Messages', 'App name'), f('y', 0.61, 0.2, 0.98, 'Bottom of stack')]),
    S('liquid-glass-graph', 'Glass Graph', 'data', 'overlay', 'a liquid glass card floats under your chin while a graph climbs and the number counts up (look=bento: a dashboard)', 3.0,
      [e('look', '', ['', 'bento'], 'Look'), t('text', 'RETENTION', 'Label'), t('from', '0', 'From'), t('to', '59%', 'To'), col('color', '#34D36E', 'Colour'),
       t('donut', '29%::hook rate', 'Donut (bento)', 'value::label'), t('kpi', '672K::views · top 7 reels', 'KPI (bento)', 'value::label'), t('bars', '197|140|124|83|50::top reels · K views', 'Bars (bento)', 'values|...::label')]),
    S('timeline', 'Timeline', 'data', 'overlay', 'a dark red cinematic grade with an editing timeline, a REC timecode and a glowing playhead', 3.0,
      [e('look', '', ['', 'red'], 'Look'), col('color', '#FF342C', 'Colour'), t('tc', 'REC', 'Timecode label'), t('text', 'AUTO-EDIT', 'Title'), t('sub', 'timeline by Studio', 'Subtitle')]),
    # ---------- base: grade-ish looks ----------
    S('moody', 'Moody', 'grade', 'grade', 'a moody colour grade: darker, softer, teal shadows', 3.0, [e('grade', 'moody', GRADES, 'Grade')]),
    S('swipe', 'Before / After Swipe', 'grade', 'overlay', 'a before and after slider that sweeps across you', 3.0, [e('grade', 'moody', GRADES, 'After grade')]),
    S('dot-reveal', 'Dot Reveal', 'motion', 'overlay', 'your shot builds itself out of glowing dots, then snaps into the full picture', 2.0,
      [col('color', '#FF8050', 'Dot colour'), col('bg', '#141416', 'Background'), f('cell', 0.017, 0.008, 0.05, 'Dot size', step=0.001)]),
    # ---------- base transitions ----------
    S('whip', 'Whip Pan', 'transition', 'transitions', 'whip-pan transition with motion blur across a cut', 0.3, [at(), e('dir', 'left', DIRS, 'Direction'), f('strength', 1.0, 0.2, 2, 'Strength')]),
    S('zoom-blur', 'Zoom Blur', 'transition', 'transitions', 'punch-in zoom with radial blur through a cut', 0.3, [at(), f('amount', 0.45, 0.1, 1.2, 'Amount')]),
    S('flash', 'Flash', 'transition', 'transitions', 'soft white flash on a cut', 0.25, [at(), f('amount', 0.85, 0.1, 1, 'Amount'), f('glow', 0.6, 0, 1.5, 'Bloom', 'the highlights glow out before the frame whitens (0 = flat flash)', 0.05)]),
    S('captions', 'Captions', 'captions', 'captions', 'short animated captions, the spoken word highlighted', 3.0,
      [p('words', 'words', '', 'Words', 'JSON file of words in edit time [{w,s,e}] (words_out.json)'), i('max', 3, 1, 8, 'Words per chunk'), f('size', 0.074, 0.03, 0.2, 'Size', 'x frame width', 0.002),
       f('y', 0.76, 0.1, 0.95, 'Height'), col('accent', '#FFD60A', 'Highlight'), fnt('font', 'uib', BASE_FONTS), e('fit', 'shrink', ['shrink', 'wrap'], 'Fit', FIT_HELP)]),

    # ---------- filters (grade lane) ----------
    grade_spec('adjust', 'Adjust', 'basic colour correction in one pass: exposure, contrast, highlights, shadows, whites, blacks, temperature, tint, saturation, vibrance',
               [f('exposure', 0.0, -3, 3, 'Exposure (stops)', step=0.05), f('contrast', 0.0, -1, 1, 'Contrast', step=0.05), f('highlights', 0.0, -1, 1, 'Highlights', step=0.05),
                f('shadows', 0.0, -1, 1, 'Shadows', step=0.05), f('whites', 0.0, -1, 1, 'Whites', step=0.05), f('blacks', 0.0, -1, 1, 'Blacks', step=0.05),
                f('temperature', 0.0, -100, 100, 'Temperature', step=1), f('tint', 0.0, -100, 100, 'Tint', step=1), f('saturation', 1.0, 0, 2, 'Saturation', step=0.05),
                f('vibrance', 0.0, -1, 1, 'Vibrance', step=0.05), SKIN]),
    grade_spec('exposure', 'Exposure', 'brighten or darken in stops, with a soft highlight roll-off',
               [f('stops', 0.5, -3, 3, 'Stops', step=0.05), b('soft_clip', True, 'Soft highlights', 'roll highlights off instead of clipping')]),
    grade_spec('contrast', 'Contrast', 'an S-curve around a pivot: more punch (or flatter, negative)',
               [f('amount', 0.25, -1, 1, 'Amount', step=0.05), f('pivot', 0.5, 0.1, 0.9, 'Pivot', 'the tone that stays put', 0.01)]),
    grade_spec('saturation', 'Saturation / Vibrance', 'saturation and vibrance (vibrance lifts muted colours and spares skin)',
               [f('saturation', 1.2, 0, 2, 'Saturation', step=0.05), f('vibrance', 0.0, -1, 1, 'Vibrance', step=0.05), SKIN]),
    grade_spec('white-balance', 'Temperature / Tint', 'temperature (cool / warm) and tint (green / magenta)',
               [f('temperature', 20, -100, 100, 'Temperature', step=1), f('tint', 0, -100, 100, 'Tint', step=1), SKIN]),
    grade_spec('curves', 'Curves', 'tone curves: master and per-channel points, smooth monotone interpolation',
               [t('master', '0,0 0.25,0.21 0.75,0.8 1,1', 'Master', 'points x,y (0-1 or 0-255) separated by spaces'), t('red', '', 'Red'), t('green', '', 'Green'), t('blue', '', 'Blue')]),
    grade_spec('lut', 'LUT', 'apply a .cube colour LUT (3-D trilinear or 1-D)',
               [p('file', 'media', '', 'LUT file', '.cube file (3-D or 1-D)', accept=['.cube']), f('intensity', 1.0, 0, 1, 'Intensity', step=0.05)]),
    grade_spec('black-white', 'Black & White', 'black and white with a channel mixer, contrast and optional toning (sepia, selenium...)',
               [f('red', 0.30, -1, 2, 'Red', step=0.01), f('green', 0.59, -1, 2, 'Green', step=0.01), f('blue', 0.11, -1, 2, 'Blue', step=0.01), f('contrast', 0.15, -1, 1, 'Contrast', step=0.05),
                col('tone', '', 'Toning colour', 'empty = neutral; e.g. #C08850 sepia'), f('tone_amount', 0.35, 0, 1, 'Toning', step=0.05)]),
    grade_spec('split-tone', 'Split Toning', 'tint the shadows and the highlights with two colours (teal / orange by default)',
               [col('shadows', '#1F6F78', 'Shadows'), col('highlights', '#F0A35E', 'Highlights'), f('balance', 0.0, -1, 1, 'Balance', step=0.05), f('amount', 0.4, 0, 1, 'Amount', step=0.05),
                f('protect_skin', 0.4, 0, 1, 'Protect skin', step=0.05)]),
    grade_spec('film-look', 'Film Look', 'a finished film look in one clip: colour, grain and vignette (teal-orange, warm-film, faded, cool-chrome, noir)',
               [e('look', 'teal-orange', ['teal-orange', 'warm-film', 'faded', 'cool-chrome', 'noir'], 'Look'),
                p('grain', 'float', None, 'Grain', 'default: the look\'s own amount', min=0, max=1, step=0.05), p('vignette', 'float', None, 'Vignette', 'default: the look\'s own amount', min=0, max=1, step=0.05),
                p('protect_skin', 'float', None, 'Protect skin', 'default 0.5 (0 for noir)', min=0, max=1, step=0.05)]),
    grade_spec('vignette', 'Vignette', 'darken (or lighten) the edges of the frame; can follow the face',
               [f('amount', 0.35, -1, 1, 'Amount', 'negative = lighten', 0.05), f('size', 0.75, 0.2, 1.5, 'Size', step=0.05), f('roundness', 0.0, 0, 1, 'Roundness', '0 = frame shape, 1 = circle', 0.05),
                f('feather', 0.5, 0.05, 1, 'Feather', step=0.05), col('color', '#000000', 'Colour'), e('center', 'frame', ['frame', 'face'], 'Centre')]),
    grade_spec('sharpen', 'Sharpen', 'unsharp mask on the brightness only (no colour fringes)',
               [f('amount', 0.6, 0, 3, 'Amount', step=0.05), f('radius', 1.2, 0.4, 6, 'Radius (px at 1080)', step=0.1), f('threshold', 0.0, 0, 0.1, 'Threshold', 'leave flat areas alone', 0.005)]),
    grade_spec('grain', 'Film Grain', 'film grain: mono or colour, sized and seeded, stronger in the mid-tones',
               [f('amount', 0.35, 0, 1, 'Amount', step=0.05), f('size', 1.2, 0.5, 4, 'Size', step=0.1), f('chroma', 0.0, 0, 1, 'Colour grain', step=0.05), i('seed', 0, 0, 9999, 'Seed'),
                b('animated', True, 'Animated', 'new grain every frame (off = static)')]),
    grade_spec('blur', 'Blur', 'blur the frame: gaussian, tilt-shift (a sharp band), or background (portrait mode, you stay sharp)',
               [e('mode', 'gaussian', ['gaussian', 'tilt', 'background'], 'Mode'), f('radius', 12, 0.5, 80, 'Radius (px at 1080)', step=0.5), f('focus', 0.45, 0, 1, 'Focus height (tilt)', step=0.01),
                f('band', 0.22, 0.02, 0.8, 'Sharp band (tilt)', step=0.01), f('feather', 0.18, 0.02, 0.5, 'Feather (tilt)', step=0.01), f('angle', 0, -45, 45, 'Angle (tilt)', step=1)]),

    # ---------- motion graphics ----------
    S('text', 'Animated Text', 'text', 'text', 'animated title: pop, typewriter, word highlight, slide-up, bar reveal, bounce, glitch or fade, with optional boxes', 3.0,
      [lines('text', 'Your title here'), e('anim', 'pop', ['pop', 'spring', 'typewriter', 'highlight', 'slide', 'reveal', 'bounce', 'glitch', 'fade', 'none'], 'Animation', 'none = static, no entrance'),
       e('out', 'fade', ['fade', 'slide', 'pop', 'glitch', 'none'], 'Exit'), f('out_time', 0.24, 0.05, 1, 'Exit time (s)'),
       fnt('font', 'montb', FONTS), f('size', 0.095, 0.03, 0.5, 'Size', 'x frame width', 0.005),
       e('fit', 'shrink', ['shrink', 'wrap'], 'Fit', FIT_HELP), b('upper', False, 'Uppercase'), e('align', 'center', ['center', 'left', 'right'], 'Align'),
       col('color', '#FFFFFF', 'Colour'), col('accent', '#FFD60A', 'Accent', 'highlight box / caret / reveal bar'), col('hl_text', '#121214', 'Highlighted word colour'), f('stroke', 0.0, 0, 0.12, 'Outline', 'x size', 0.01),
       f('glow', 0.0, 0, 1, 'Glow', 'soft light around the letters: subtitles and small labels, not every title', 0.05), col('glow_color', '#FFD60A', 'Glow colour'),
       e('bg', 'none', ['none', 'box', 'pill'], 'Line boxes'), col('bg_color', '#101012', 'Box colour'), f('bg_opacity', 0.92, 0, 1, 'Box opacity', step=0.05),
       e('pos', 'auto', ['auto', 'above-head', 'top', 'middle', 'bottom', 'custom'], 'Position'), f('x', 0.5, 0, 1, 'X (custom)', step=0.01), f('y', 0.5, 0, 1, 'Y (custom)', step=0.01),
       b('behind', False, 'Behind me', 'tuck the text behind the person'), times('times', 'when each word lands / is highlighted'), f('speed', 0, 0, 10, 'Word span (s)', '0 = auto'),
       f('cps', 0, 0, 60, 'Typing speed (chars/s)', '0 = auto')]),
    S('lower-third', 'Lower Third', 'text', 'text', 'name and role title slides in at the bottom: clean, bar, glass or bold style', 4.0,
      [t('name', 'Your Name', 'Name'), t('title', 'Creator · Studio', 'Role'), e('style', 'clean', ['clean', 'bar', 'glass', 'bold'], 'Style'), col('accent', '#FFD60A', 'Accent'),
       e('side', 'left', ['left', 'right'], 'Side'), f('y', 0.80, 0.5, 0.95, 'Height', step=0.01)]),
    S('counter', 'Number Counter', 'data', 'text', 'a number counts up (or down) with a punch at the end: big, pill or rolling odometer digits', 3.0,
      [t('from', '0', 'From'), t('to', '10K', 'To', 'e.g. 250K, $1.2M, 97%, 4.8'), t('prefix', '', 'Prefix', 'e.g. $ (taken from "To" when written there)'), t('caption', '', 'Caption'),
       e('style', 'big', ['big', 'pill', 'roll'], 'Style'), fnt('font', 'anton', FONTS), p('size', 'float', None, 'Size', 'x frame width (default 0.24 big, 0.13 pill/roll)', min=0.04, max=0.6, step=0.01),
       col('color', '#FFFFFF', 'Colour'), col('accent', '#FFD60A', 'Accent'), f('count_for', 0, 0, 10, 'Count time (s)', '0 = auto'), f('delay', 0.15, 0, 3, 'Delay (s)'),
       e('ease', 'out', ['out', 'inout', 'linear'], 'Easing'), b('separator', True, 'Thousands separator'), b('panel', True, 'Dark panel (roll)'),
       p('behind', 'bool', None, 'Behind me', 'default: on for big, off otherwise'),
       e('pos', 'auto', ['auto', 'above-head', 'top', 'middle', 'bottom', 'custom'], 'Position'), f('x', 0.5, 0, 1, 'X (custom)', step=0.01), f('y', 0.5, 0, 1, 'Y (custom)', step=0.01)]),
    S('progress-bar', 'Progress Bar', 'motion', 'overlay', 'a thin progress bar (or chapter segments) fills along the top or bottom of the frame', 10.0,
      [e('pos', 'bottom', ['bottom', 'top'], 'Position'), e('style', 'bar', ['bar', 'segments'], 'Style'), i('segments', 4, 1, 12, 'Segments'), f('height', 10, 2, 40, 'Height (px at 1080)', step=1),
       f('margin', 0, 0, 80, 'Margin (px at 1080)', step=1), col('color', '#FFD60A', 'Fill'), col('track_color', '#FFFFFF', 'Track'), f('track_opacity', 0.28, 0, 1, 'Track opacity', step=0.05),
       b('rounded', True, 'Rounded'), b('knob', False, 'Knob'), p('from', 'time', None, 'Starts at', 'progress 0 at this edit time (default: clip start)'), p('to', 'time', None, 'Ends at', 'progress 100% at this edit time (default: clip end)')]),
    S('sticker', 'Hand-drawn Sticker', 'social', 'overlay', 'a hand-drawn doodle or illustration (check, arrow, star, hard hat, calendar, warning...) draws itself on next to you', 2.0,
      [e('icon', 'star', ['check', 'cross', 'arrow', 'circle', 'underline', 'scribble', 'pow', 'star', 'sparkle', 'heart', 'bubble', 'hardhat', 'calendar', 'clock', 'coin',
                          'cash', 'warning', 'tools', 'bulb', 'question'], 'Drawing'),
       e('anim', 'draw', ['draw', 'pop', 'bounce', 'float', 'wiggle', 'burst'], 'Animation', 'draw = the lines draw themselves on, then the colour fills in'),
       f('draw_time', 0.55, 0.1, 3, 'Draw time (s)'), p('color', 'color', None, 'Colour', 'line doodles: the marker colour; illustrations: the main fill'),
       t('text', '', 'Text', 'words in the speech bubble / day on the calendar'),
       f('size', 0.2, 0.05, 0.6, 'Size', 'x frame width', 0.01), f('angle', -6, -45, 45, 'Angle'),
       e('anchor', 'face-right', ['face-right', 'face-left', 'above-head', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'custom'], 'Position'),
       f('x', 0.5, 0, 1, 'X (custom)', step=0.01), f('y', 0.5, 0, 1, 'Y (custom)', step=0.01),
       p('outline', 'bool', None, 'White rim', 'default: on for illustrations, off for line doodles'), b('behind', False, 'Behind me'),
       b('boil', False, 'Boil', 'the line redraws itself a few times a second, like hand-drawn animation'),
       i('count', 9, 1, 40, 'Count (burst)'), i('seed', 3, 0, 9999, 'Seed (burst)')]),
    S('emoji', 'Emoji', 'social', 'overlay', 'an emoji or sticker from our own library (faces, hands, hearts, symbols, money, time, business, clinic, food...) pops in, flat or 3D-style', 2.0,
      [p('name', 'emoji', 'smile', 'Emoji', 'an item of the emoji library by name (list_emojis / search_emojis), e.g. heart, thumbs-up, rocket, tooth, calendar-check'),
       e('style', 'volume', ['volume', 'flat'], 'Style', 'volume = soft 3D (gradients, light and shadow); flat = solid 2D colours'),
       e('anim', 'pop', list(EMOJI_ANIMS), 'Animation', 'how it comes in: pop, bounce (drops in), wiggle, float (rises softly), spin-in, burst (a stream floats up), none'),
       f('size', 0.18, 0.04, 0.8, 'Size', 'x frame width', 0.01), f('angle', 0, -45, 45, 'Angle'),
       e('anchor', 'face-right', ['face-right', 'face-left', 'above-head', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'center', 'custom'], 'Position'),
       f('x', 0.5, 0, 1, 'X (custom)', step=0.01), f('y', 0.5, 0, 1, 'Y (custom)', step=0.01),
       p('color', 'color', None, 'Main colour', "recolours the item's main colour (a brand colour; a hand's skin tone); default: the item's own"),
       p('color2', 'color', None, 'Second colour', "recolours the item's second colour; default: the item's own"),
       p('color3', 'color', None, 'Accent colour', "recolours the item's accent colour; default: the item's own"),
       b('outline', False, 'White rim', 'a white die-cut sticker rim around it'), b('shadow', True, 'Shadow', 'a soft drop shadow under it'),
       b('behind', False, 'Behind me'), i('count', 9, 1, 40, 'Count (burst)'), i('seed', 3, 0, 9999, 'Seed (burst)')]),
    S('callout', 'Callout', 'motion', 'overlay', 'a circle, arrow, box or corner brackets draw themselves around your face (or a point), with a label', 2.5,
      [e('shape', 'circle', ['circle', 'arrow', 'underline', 'box', 'brackets'], 'Shape'), e('style', 'clean', ['clean', 'marker'], 'Style', 'marker = hand-drawn, variable-width line'), t('text', 'this', 'Label'),
       e('target', 'face', ['face', 'point'], 'Target'), f('x', 0.5, 0, 1, 'X (point)', step=0.01), f('y', 0.5, 0, 1, 'Y (point)', step=0.01), f('size', 1.0, 0.4, 6, 'Size', 'around the face: x the face; on a point: x 9 % of the frame width', 0.05),
       col('color', '#FFD60A', 'Colour'), f('width', 9, 2, 30, 'Line width (px at 1080)', step=1), e('label_side', 'auto', ['auto', 'left', 'right', 'top'], 'Label side'),
       p('arrow', 'bool', None, 'Arrow to label', 'default: on for circle')]),
    S('highlight-box', 'Highlight Box', 'motion', 'overlay', 'for screen recordings: dim everything except a box, or outline / highlighter-mark it, with an optional zoom', 3.0,
      [e('style', 'spotlight', ['spotlight', 'outline', 'marker'], 'Style'), f('x', 0.08, 0, 1, 'Left', step=0.005), f('y', 0.38, 0, 1, 'Top', step=0.005), f('w', 0.84, 0.02, 1, 'Width', step=0.005),
       f('h', 0.14, 0.01, 1, 'Height', step=0.005), col('color', '#FFD60A', 'Colour'), f('dim', 0.62, 0, 1, 'Dim outside', step=0.05), f('zoom', 1.0, 1, 3, 'Zoom in', step=0.05),
       f('pad', 12, 0, 80, 'Padding (px at 1080)'), f('radius', 22, 0, 120, 'Corner radius (px at 1080)'), f('width', 6, 2, 24, 'Line width (px at 1080)'), t('text', '', 'Label')]),
    S('split-screen', 'Split Screen', 'cards', 'overlay', 'split screen: a reference (photo, frame or live clip) and you, top/bottom or side by side', 3.0,
      [media(slots=1), e('layout', 'top-bottom', ['top-bottom', 'left-right'], 'Layout'), e('me', 'second', ['first', 'second'], 'Me in', 'first = top/left pane'),
       f('ratio', 0.5, 0.2, 0.8, 'Reference size', step=0.01), b('live', False, 'Play clip', 'the reference plays from its @time'), i('pick', 0, 0, 20, 'Image #', 'which picture of the list is shown (0 = first)'),
       *framing('your pane'), lines('labels', '', 'Labels', 'reference|me'), f('speed', 1.0, 0.25, 4, 'Clip speed'), f('divider', 6, 0, 30, 'Divider (px at 1080)'), col('divider_color', '#FFFFFF', 'Divider colour'),
       col('bg', '#0C0C0E', 'Background', 'behind the panes while they slide in, and around a reference zoomed out below its pane'),
       f('ref_x', 0.0, -0.5, 0.5, 'Reference X', 'moves the reference sideways inside its pane (fraction of the frame width; 0 = centred)', 0.005),
       f('ref_y', 0.0, -0.5, 0.5, 'Reference Y', 'moves the reference up (-) or down (+) inside its pane (fraction of the frame height; 0 = automatic)', 0.005),
       f('ref_zoom', 1.0, 0.3, 3.0, 'Reference zoom', 'scales the reference inside its pane (1 = fills it; below 1 the whole picture shows on the background colour)', 0.01),
       *popout('the reference (top-bottom with you second)')]),
    S('zoom-point', 'Zoom to Point', 'camera', 'camera', 'push in on a point (or your face), hold, and ease back out', 2.0,
      [f('zoom', 1.6, 1, 4, 'Zoom', step=0.05), e('target', 'point', ['point', 'face'], 'Target'), f('x', 0.5, 0, 1, 'X', step=0.01), f('y', 0.5, 0, 1, 'Y', step=0.01),
       f('in', 0.45, 0, 3, 'Ease in (s)'), f('out', 0.45, 0, 3, 'Ease out (s)', '0 = stay zoomed'), e('ease', 'smooth', ['smooth', 'snap', 'linear'], 'Easing')]),
    S('shake', 'Camera Shake', 'camera', 'camera', 'camera shake: handheld wobble or an impact jolt that decays', 0.8,
      [f('amount', 18, 0, 80, 'Amount (px at 1080)'), f('freq', 9.0, 1, 30, 'Frequency (Hz)'), f('rotation', 1.2, 0, 8, 'Rotation (deg)'), e('decay', 'out', ['out', 'none'], 'Decay'),
       f('decay_rate', 3.0, 0.5, 12, 'Decay speed'), i('seed', 1, 0, 9999, 'Seed')]),
    S('glitch', 'Glitch', 'motion', 'camera', 'digital glitch: RGB split, displaced slices and scanlines (with `at`, it spikes on a cut)', 0.6,
      [f('amount', 0.7, 0, 1, 'Amount', step=0.05), f('rgb', 14, 0, 60, 'RGB split (px at 1080)'), i('blocks', 6, 0, 30, 'Slices'), f('rate', 3.0, 0.2, 30, 'Bursts per second'),
       b('scanlines', True, 'Scanlines'), p('at', 'time', None, 'Spike at', 'optional: peak at this edit time (use across a cut)'), i('seed', 0, 0, 9999, 'Seed')]),
    S('push-transition', 'Push', 'transition', 'transitions', 'push: the next shot pushes the current one out of frame, with motion blur', 0.5,
      [at(), e('dir', 'left', DIRS, 'Direction'), f('blur', 1.0, 0, 2, 'Motion blur', step=0.05)]),
    S('slide', 'Slide', 'transition', 'transitions', 'slide: the next shot slides in over the current one, with a soft edge shadow', 0.5,
      [at(), e('dir', 'left', DIRS, 'Direction'), f('blur', 1.0, 0, 2, 'Motion blur', step=0.05)]),
    S('spin', 'Spin', 'transition', 'transitions', 'spin: the shot whirls into the next one through the cut, with rotational blur', 0.6,
      [at(), f('angle', 180, 30, 720, 'Rotation (deg)', step=5), e('dir', 'cw', ['cw', 'ccw'], 'Direction'), f('blur', 1.0, 0, 2, 'Motion blur', step=0.05)]),
    S('dissolve', 'Dissolve', 'transition', 'transitions', 'cross-dissolve between the two shots of a cut', 0.5, [at()]),
    S('light-leak', 'Light Leak', 'transition', 'transitions', 'a film light leak washes over the cut (warm, golden, pink, cool or rainbow)', 0.8,
      [at(), e('style', 'warm', ['warm', 'golden', 'pink', 'cool', 'rainbow'], 'Style'), f('amount', 0.75, 0, 1, 'Amount', step=0.05), i('seed', 4, 0, 9999, 'Seed')]),
    S('flare', 'Lens Flare', 'transition', 'transitions', 'an anamorphic lens flare streaks across the frame on the cut', 0.7,
      [at(), col('color', '#78BEFF', 'Streak colour'), f('amount', 1.0, 0, 1.5, 'Amount', step=0.05), f('y', 0.38, 0, 1, 'Height', step=0.01)]),
    # ---------- cinematic transitions (studio/effects_cine.py) ----------
    S('blur-dissolve', 'Blur Dissolve', 'transition', 'transitions', 'defocus dissolve: the shot melts out of focus into the next one, which pulls back into focus', 0.6,
      [at(), f('amount', 1.0, 0.2, 2, 'Defocus', step=0.05)]),
    S('dip', 'Dip to Colour', 'transition', 'transitions', 'dip to black, white or a colour: the darks (or the highlights) go first, like closing the exposure', 0.6,
      [at(), col('color', '#000000', 'Colour', 'black = fade out/in, white = over-exposed flash'), f('hold', 0.0, 0, 2, 'Hold (s)', 'solid colour held on the cut', 0.05)]),
    S('luma-fade', 'Luma Fade', 'transition', 'transitions', 'luma fade: the next shot appears through the brightest parts of the frame first (or the darkest)', 0.8,
      [at(), f('soft', 0.35, 0.05, 0.7, 'Softness', step=0.01), b('invert', False, 'Darks first')]),
    S('rgb-split', 'RGB Split', 'transition', 'transitions', 'chromatic split: the colour channels tear apart and smear through the cut (use sparingly)', 0.35,
      [at(), f('amount', 1.0, 0.2, 2, 'Amount', step=0.05), b('jitter', True, 'Jitter'), *aim('center')]),
    S('film-burn', 'Film Burn', 'transition', 'transitions', 'film burn: a white-hot burn blooms from the edge of the frame over the cut and burns away', 0.9,
      [at(), e('style', 'warm', ['warm', 'red', 'gold', 'cool', 'magenta'], 'Style'),
       e('origin', 'auto', ['auto', 'left', 'right', 'top', 'bottom', 'center', 'top-left', 'top-right', 'bottom-left', 'bottom-right'], 'From'),
       f('amount', 1.0, 0.2, 1, 'Amount', step=0.05), i('seed', 7, 0, 9999, 'Seed')]),
    S('warp-zoom', 'Warp Zoom', 'transition', 'transitions', 'lens-warp zoom: the centre bulges like a fisheye as the shot zooms through the cut', 0.45,
      [at(), f('amount', 0.5, 0.1, 1.2, 'Zoom', step=0.05), f('warp', 0.45, 0, 0.8, 'Bulge', step=0.05), *aim('center')]),
    S('shake-cut', 'Impact Shake', 'transition', 'transitions', 'impact cut: a small push before the cut, then the next shot lands with a decaying camera jolt', 0.6,
      [at(), f('amount', 1.0, 0.2, 2, 'Amount', step=0.05), f('rotation', 1.6, 0, 5, 'Rotation (deg)', step=0.1), f('decay', 9.0, 3, 20, 'Settle speed', step=0.5),
       f('blur', 1.0, 0, 2, 'Motion blur', step=0.05), i('seed', 3, 0, 9999, 'Seed'), *AIM]),
    S('speed-ramp', 'Speed Ramp', 'transition', 'camera', 'speed ramp: the footage slows, then rushes into the cut with motion blur and eases out after it', 1.0,
      [at(), f('amount', 0.8, 0.1, 1, 'Ramp', 'how hard it slows down and rushes', 0.05), f('zoom', 0.06, 0, 0.25, 'Push', step=0.01)]),
    # ---------- camera moves (studio/effects_cine.py) ----------
    S('punch-in', 'Punch In', 'camera', 'camera', 'punch-in: a fast zoom on the face or a point that overshoots and settles, with motion blur', 1.5,
      [f('zoom', 1.3, 1.05, 2.5, 'Zoom', step=0.05), f('in', 0.22, 0.05, 1.5, 'Punch time (s)', step=0.01), f('overshoot', 0.18, 0, 0.5, 'Overshoot', step=0.01),
       f('out', 0.0, 0, 2, 'Ease out (s)', '0 = stay zoomed until the clip ends', 0.05), f('blur', 1.0, 0, 2, 'Motion blur', step=0.05), *AIM]),
    S('handheld', 'Handheld', 'camera', 'camera', 'subtle handheld drift: the frame floats slowly like a camera held by hand', 4.0,
      [f('amount', 12, 0, 40, 'Drift (px at 1080)'), f('speed', 0.35, 0.05, 2, 'Speed', step=0.05), f('rotation', 0.5, 0, 3, 'Rotation (deg)', step=0.05), i('seed', 2, 0, 9999, 'Seed')]),
    S('pan', 'Pan / Tilt', 'camera', 'camera', 'slow pan or tilt across the shot: the camera drifts sideways (or up / down) over the clip', 4.0,
      [e('dir', 'left', DIRS, 'Direction'), f('zoom', 1.15, 1.02, 2, 'Zoom (room to pan)', step=0.01), f('amount', 1.0, 0.1, 1, 'Travel', step=0.05), SLOW]),
    S('ken-burns', 'Ken Burns', 'camera', 'camera', 'Ken Burns: a slow push (or pull) with a gentle drift toward the face or a point, for stills and B-roll', 5.0,
      [e('dir', 'in', ['in', 'out'], 'Direction'), f('from', 1.0, 1, 2, 'Zoom from', step=0.01), f('zoom', 1.2, 1, 2.5, 'Zoom to', step=0.01), *AIM,
       i('seed', 5, 0, 9999, 'Seed'), SLOW]),
]}


# the layer transform of effects without their own position (vendor/fx.py LAYER_FX): set by dragging on the stage
LAYER = [f('layer_x', 0.0, -1, 1, 'Move X', 'moves the whole graphic sideways after its automatic layout, in frame widths (+ = right; -0.2 = a fifth of the frame to the left); drag it on the player', 0.005),
         f('layer_y', 0.0, -1, 1, 'Move Y', 'moves the whole graphic up / down after its automatic layout, in frame heights (+ = down; -0.25 = a quarter of the frame up)', 0.005),
         f('layer_scale', 1.0, 0.2, 4, 'Scale', 'scales the whole graphic about the frame centre (1 = as designed); corner handles on the player', 0.01)]
for _n in F.LAYER_FX: SPECS[_n]['params'] = SPECS[_n]['params'] + [dict(q) for q in LAYER]


def missing():
    """Registered effects without a curated spec (should be empty; the test checks it)."""
    from . import effects_pro  # noqa: F401  (registers everything)
    return sorted(set(F.EFFECTS) - set(SPECS))


# ---------------------------------------------------------------------------------------------------------------
# Style presets: named param sets per effect, shown as live thumbnails in the editor's Styles panel and usable by any
# editing client ("apply preset X" = set its params on the clip, keep the clip's timing, text and id).
#   SPECS[name]['presets'] = [{id, label, group, params}]
# `group` is the section (Looks, Animations, Styles, Colours, Fonts, ...). A preset only sets the keys it lists
# (a value of None removes the key, i.e. back to the effect's default), so presets from different groups combine:
# pick an animation, then a palette. Looks set everything at once ("Pop / Sunset").
# Colours are brand-safe palettes; the test checks the contrast of text on boxes and of text on the accent.
# ---------------------------------------------------------------------------------------------------------------
GROUPS = ['Looks', 'Animations', 'Styles', 'Colours', 'Fonts', 'Drawings', 'Shapes', 'Layout', 'Sizes', 'Labels', 'Directions']

# name, text colour, accent, text on the accent, box colour (Paper and Ink are dark text on a light box; colours may
# carry alpha as #RRGGBBAA)
PALETTES = [
    ('Classic', '#FFFFFF', '#FFD60A', '#121214', '#101012'),
    ('Sunset', '#FFFFFF', '#FF7A3D', '#1A0D05', '#2B1408'),
    ('Ocean', '#FFFFFF', '#38BDF8', '#04121C', '#0A2235'),
    ('Mint', '#FFFFFF', '#34D399', '#04140D', '#0D2A1F'),
    ('Rose', '#FFFFFF', '#FB7185', '#22070D', '#2A0E15'),
    ('Violet', '#FFFFFF', '#A78BFA', '#140A2A', '#1C1235'),
    ('Lime', '#FFFFFF', '#A3E635', '#0F1A04', '#141F0A'),
    ('Gold', '#FFF4D6', '#F5B301', '#1A1300', '#17130A'),
    ('Cobalt', '#FFFFFF', '#2563EB', '#FFFFFF', '#0B1530'),
    ('Crimson', '#FFFFFF', '#E11D48', '#FFFFFF', '#1F0710'),
    ('Paper', '#16161A', '#D62839', '#FFFFFF', '#F6F1E7'),
    ('Ink', '#121214', '#FFD60A', '#121214', '#FFFFFF'),
    ('Smoke', '#FFFFFF', '#FFD60A', '#121214', '#101012B3'),
]
LIGHT_BOX = {'Paper', 'Ink'}
BOXED = LIGHT_BOX | {'Smoke'}                                   # palettes that switch the line boxes on (Smoke: 70 % box)
# single accent colours (highlights, markers, strokes)
ACCENTS = [('Yellow', '#FFD60A'), ('Orange', '#FF7A3D'), ('Sky', '#38BDF8'), ('Mint', '#34D399'), ('Rose', '#FB7185'),
           ('Violet', '#A78BFA'), ('Lime', '#A3E635'), ('Gold', '#F5B301'), ('Red', '#FF4D4D'), ('White', '#FFFFFF')]
HIGHLIGHTER = [('Soft yellow', '#FFD60A80'), ('Soft mint', '#34D39980'), ('Soft rose', '#FB718580')]      # translucent markers
FONT_LABELS = {'montb': 'Geometric', 'anton': 'Condensed', 'inter': 'UI Sans', 'archivo': 'Grotesque', 'serif': 'Serif',
               'didone': 'Fashion', 'hand': 'Handwritten', 'mono': 'Mono', 'bold': 'Grotesque', 'ui': 'UI Light', 'uib': 'UI Sans',
               'mont': 'Geometric Light', 'didoneb': 'Fashion Bold'}


def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def P(group, label, params, pid=None):
    return {'id': pid or f'{slug(group)}-{slug(label)}', 'label': label, 'group': group, 'params': params}


def _palette(pal):
    return dict(zip(('color', 'accent', 'hl_text', 'bg_color'), pal[1:]))


# text: animation, label, exit; the style and font its looks use
TEXT_ANIMS = [('pop', 'Pop', 'pop'), ('spring', 'Spring', 'fade'), ('typewriter', 'Typewriter', 'fade'), ('highlight', 'Highlight', 'fade'),
              ('slide', 'Slide up', 'slide'), ('reveal', 'Reveal', 'fade'), ('bounce', 'Bounce', 'fade'), ('glitch', 'Glitch', 'glitch'),
              ('fade', 'Fade', 'fade'), ('none', 'Static', 'none')]
# label, line boxes, outline, uppercase, box opacity
TEXT_STYLES = [('Shadow', 'none', 0.0, '0', 0.92), ('Outline', 'none', 0.08, '0', 0.92), ('Bold outline', 'none', 0.12, '1', 0.92),
               ('Caps', 'none', 0.0, '1', 0.92), ('Box', 'box', 0.0, '0', 0.92), ('Soft box', 'box', 0.0, '0', 0.6),
               ('Caps box', 'box', 0.0, '1', 0.92), ('Pill', 'pill', 0.0, '0', 0.92), ('Caps pill', 'pill', 0.0, '1', 0.92)]
TEXT_LOOK = {'pop': ('Box', 'montb'), 'spring': ('Pill', 'archivo'), 'typewriter': ('Box', 'mono'), 'highlight': ('Shadow', 'inter'),
             'slide': ('Caps box', 'anton'), 'reveal': ('Shadow', 'didone'), 'bounce': ('Pill', 'montb'), 'glitch': ('Caps', 'archivo'),
             'fade': ('Shadow', 'serif')}


def _text_style(st):
    return dict(zip(('bg', 'stroke', 'upper', 'bg_opacity'), st[1:]))


def text_presets():
    out = []
    styles = {s[0]: s for s in TEXT_STYLES}
    for k, (anim, label, exit_) in enumerate(TEXT_ANIMS[:-1]):                      # looks: each animation in 3 palettes
        style, font = TEXT_LOOK[anim]
        for j in (0, 4, 8):
            pal = PALETTES[(k + j) % len(PALETTES)]
            st = styles['Box' if pal[0] in BOXED and styles[style][1] == 'none' else style]   # dark text needs its box
            out.append(P('Looks', f'{label} / {pal[0]}', {'anim': anim, 'out': exit_, **_text_style(st), 'font': font, **_palette(pal)}))
    out += [P('Animations', label, {'anim': anim, 'out': exit_}) for anim, label, exit_ in TEXT_ANIMS]
    out += [P('Styles', st[0], _text_style(st)) for st in TEXT_STYLES]
    for pal in PALETTES:
        out.append(P('Colours', pal[0], {**_palette(pal), **({'bg': 'box'} if pal[0] in BOXED else {})}))
    out += [P('Fonts', FONT_LABELS[f], {'font': f}) for f in FONTS]
    return out


def captions_presets():
    return ([P('Styles', 'Punchy', {'max': 1, 'size': 0.1}), P('Styles', 'Duo', {'max': 2, 'size': 0.085}),
             P('Styles', 'Classic', {'max': 3, 'size': 0.074}), P('Styles', 'Subtitle', {'max': 6, 'size': 0.056})]
            + [P('Colours', n, {'accent': c}) for n, c in ACCENTS]
            + [P('Layout', n, {'y': y}) for n, y in (('High', 0.32), ('Middle', 0.55), ('Low', 0.76), ('Bottom', 0.86))]
            + [P('Sizes', n, {'size': s}) for n, s in (('Small', 0.058), ('Medium', 0.074), ('Large', 0.092), ('Extra large', 0.11))])


KINETIC_FONTS = ['anton', 'bold', 'montb', 'mont', 'uib', 'ui', 'serif', 'didone', 'didoneb', 'hand', 'mono']


def kinetic_presets():
    out = []
    for k, f in enumerate(['anton', 'montb', 'didoneb', 'bold', 'serif', 'hand']):
        for j in (0, 6):
            pal = PALETTES[(k + j) % 10]
            out.append(P('Looks', f'{FONT_LABELS[f]} / {pal[0]}', {'font': f, 'color': pal[1], 'accent': pal[2]}))
    out += [P('Styles', n, {'overlap': v}) for n, v in (('Above head', 0.0), ('Tucked', 0.45), ('Deep tuck', 0.9), ('Low tuck', 1.3))]
    out += [P('Colours', pal[0], {'color': pal[1], 'accent': pal[2]}) for pal in PALETTES[:10]]
    out += [P('Fonts', FONT_LABELS[f], {'font': f}) for f in KINETIC_FONTS]
    return out


LT_STYLES = [('clean', 'Clean'), ('bar', 'Bar'), ('glass', 'Glass'), ('bold', 'Bold')]


def lower_third_presets():
    out = []
    for k, (st, label) in enumerate(LT_STYLES):
        for j in (0, 3, 6):
            n, c = ACCENTS[(k + j) % 9]
            out.append(P('Looks', f'{label} / {n}', {'style': st, 'accent': c}))
    out += [P('Styles', f'{label} {side}', {'style': st, 'side': side}) for st, label in LT_STYLES for side in ('left', 'right')]
    out += [P('Colours', n, {'accent': c}) for n, c in ACCENTS]
    return out


STICKER_ICONS = [('check', 'Check'), ('cross', 'Cross'), ('arrow', 'Arrow'), ('circle', 'Circle'), ('underline', 'Underline'), ('scribble', 'Scribble'),
                 ('pow', 'Pow'), ('star', 'Star'), ('sparkle', 'Sparkle'), ('heart', 'Heart'), ('bubble', 'Speech bubble'), ('hardhat', 'Hard hat'),
                 ('calendar', 'Calendar'), ('clock', 'Clock'), ('coin', 'Coin'), ('cash', 'Cash'), ('warning', 'Warning'), ('tools', 'Tools'),
                 ('bulb', 'Idea bulb'), ('question', 'Question')]
STICKER_ANIMS = [('draw', 'Draw on', '0'), ('pop', 'Pop', '0'), ('bounce', 'Bounce', '0'), ('float', 'Float', '0'), ('wiggle', 'Wiggle', '0'),
                 ('burst', 'Burst', '0'), ('draw', 'Hand-drawn boil', '1')]


EMOJI_LOOKS = [('heart', 'Heart'), ('thumbs-up', 'Thumbs up'), ('fire', 'Fire'), ('star', 'Star'), ('sparkles', 'Sparkles'), ('check-circle', 'Check'),
               ('cross-circle', 'Cross'), ('laugh', 'Laughing'), ('heart-eyes', 'Heart eyes'), ('mind-blown', 'Mind blown'), ('rocket', 'Rocket'),
               ('money-bag', 'Money bag'), ('light-bulb', 'Idea'), ('calendar-check', 'Booked'), ('tooth-sparkle', 'Clean tooth'), ('trophy', 'Trophy')]


def emoji_presets():
    out = [P('Looks', label, {'name': n, 'anim': EMOJI_ANIMS[k % 5]}) for k, (n, label) in enumerate(EMOJI_LOOKS)]
    out += [P('Styles', 'Soft 3D', {'style': 'volume'}), P('Styles', 'Flat', {'style': 'flat'}), P('Styles', 'Sticker rim', {'outline': '1'}),
            P('Styles', 'No shadow', {'shadow': '0'})]
    out += [P('Animations', a.capitalize().replace('-', ' '), {'anim': a}) for a in EMOJI_ANIMS]
    out += [P('Sizes', n, {'size': v}) for n, v in (('Small', 0.12), ('Medium', 0.18), ('Large', 0.3), ('Huge', 0.5))]
    out += [P('Colours', 'Original', {'color': None})] + [P('Colours', n, {'color': c}) for n, c in ACCENTS]
    return out


def sticker_presets():
    out = []
    for k, (icon, label) in enumerate(STICKER_ICONS):                               # looks: every drawing, animations and colours cycled
        anim, alabel, boil = STICKER_ANIMS[k % 6]
        out.append(P('Looks', f'{label} / {alabel}', {'icon': icon, 'anim': anim, 'boil': boil, 'color': ACCENTS[k % 9][1]}))
    out += [P('Drawings', label, {'icon': icon}) for icon, label in STICKER_ICONS]
    out += [P('Animations', label, {'anim': anim, 'boil': boil}) for anim, label, boil in STICKER_ANIMS]
    out += [P('Colours', 'Original', {'color': None})] + [P('Colours', n, {'color': c}) for n, c in ACCENTS]
    return out


def callout_presets():
    shapes = [('circle', 'Circle'), ('arrow', 'Arrow'), ('underline', 'Underline'), ('box', 'Box'), ('brackets', 'Brackets')]
    return ([P('Shapes', f'{label} {sl}', {'shape': sh, 'style': st}) for sh, label in shapes for st, sl in (('clean', 'clean'), ('marker', 'marker'))]
            + [P('Colours', n, {'color': c}) for n, c in ACCENTS]
            + [P('Styles', n, {'width': w}) for n, w in (('Thin line', 5), ('Regular line', 9), ('Heavy line', 16))])


def highlight_box_presets():
    return ([P('Styles', 'Spotlight', {'style': 'spotlight', 'dim': 0.62, 'zoom': 1.0}), P('Styles', 'Soft spotlight', {'style': 'spotlight', 'dim': 0.4, 'zoom': 1.0}),
             P('Styles', 'Spotlight zoom', {'style': 'spotlight', 'dim': 0.62, 'zoom': 1.25}), P('Styles', 'Outline', {'style': 'outline', 'radius': 22}),
             P('Styles', 'Square outline', {'style': 'outline', 'radius': 0}), P('Styles', 'Round outline', {'style': 'outline', 'radius': 60}),
             P('Styles', 'Marker', {'style': 'marker'})]
            + [P('Colours', n, {'color': c}) for n, c in ACCENTS + HIGHLIGHTER])


def messages_presets():
    return ([P('Layout', n, {'y': y}) for n, y in (('High stack', 0.42), ('Middle stack', 0.61), ('Low stack', 0.8))]
            + [P('Labels', n, {'title': n}) for n in ('Messages', 'Inbox', 'DMs', 'Replies', 'Chat')])


def comment_box_presets():
    return [P('Styles', 'Comments sheet', {'look': ''}), P('Styles', 'Comment bar', {'look': 'bar'})]


def transition_presets():
    def d4():
        return [P('Directions', d.capitalize(), {'dir': d}) for d in DIRS]
    return {
        'whip': d4() + [P('Styles', n, {'strength': v}) for n, v in (('Soft', 0.6), ('Normal', 1.0), ('Hard', 1.6))],
        'push-transition': d4(), 'slide': d4(),
        'spin': [P('Directions', 'Clockwise', {'dir': 'cw'}), P('Directions', 'Counter-clockwise', {'dir': 'ccw'})]
                + [P('Styles', n, {'angle': a}) for n, a in (('Quarter turn', 90), ('Half turn', 180), ('Full turn', 360))],
        'light-leak': [P('Styles', s.capitalize(), {'style': s}) for s in ['warm', 'golden', 'pink', 'cool', 'rainbow']],
        'film-burn': [P('Styles', s.capitalize(), {'style': s}) for s in ['warm', 'red', 'gold', 'cool', 'magenta']],
        'dip': [P('Colours', n, {'color': c}) for n, c in (('Black', '#000000'), ('White', '#FFFFFF'), ('Yellow', '#FFD60A'), ('Midnight', '#0B1530'))],
        'flash': [P('Styles', 'Bloom', {'amount': 0.85, 'glow': 0.6}), P('Styles', 'Flat', {'amount': 0.85, 'glow': 0.0}), P('Styles', 'Soft', {'amount': 0.5, 'glow': 0.4})],
        'flare': [P('Colours', n, {'color': c}) for n, c in (('Blue', '#78BEFF'), ('Warm', '#FFB46B'), ('Violet', '#B38CFF'), ('White', '#F2F4FF'))],
        'luma-fade': [P('Styles', 'Lights first', {'invert': '0'}), P('Styles', 'Darks first', {'invert': '1'})],
    }


PRESETS = {'text': text_presets(), 'captions': captions_presets(), 'kinetic': kinetic_presets(), 'lower-third': lower_third_presets(),
           'sticker': sticker_presets(), 'emoji': emoji_presets(), 'callout': callout_presets(), 'highlight-box': highlight_box_presets(),
           'messages': messages_presets(), 'comment-box': comment_box_presets(), **transition_presets()}
for _name, _ps in PRESETS.items():
    SPECS[_name]['presets'] = _ps
