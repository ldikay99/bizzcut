// Catalog fixture derived from the engine sources (vendor/fx.py @effect registry + studio/effects_pro.py):
// names, descriptions and the params each effect reads (e.o.get(key, default)). Used only in mock mode; the
// real catalog comes from GET /api/catalog (`python -m studio catalog --json`).
import type { Catalog, EffectSpec, ParamSpec, Template, TrackKind } from '../../api/types';

// studio/catalog_specs.py BASE_FONTS: the bundled quick picks of a `font` param (any catalogue family or project font works too)
const FONTS = ['bold', 'anton', 'serif', 'ui', 'uib', 'mont', 'montb', 'didone', 'didoneb', 'hand', 'mono'];
/** studio/catalog_specs.py FONTS: the quick picks of the text / counter effects */
const TEXT_FONTS = ['montb', 'anton', 'inter', 'archivo', 'serif', 'didone', 'hand', 'mono'];
const FONT_HELP =
  'a bundled font (the options), any family of the free catalogue ("Roboto", "Roboto:700", "Playfair Display:700i") or a font uploaded to the project ("user:<name>"); characters it lacks fall back to a font of their script';

const int = (key: string, def: number, min: number, max: number, label?: string, help?: string): ParamSpec => ({
  key, type: 'int', default: def, min, max, step: 1, label, help,
});
const float = (key: string, def: number, min: number, max: number, label?: string, help?: string, step = 0.01): ParamSpec => ({
  key, type: 'float', default: def, min, max, step, label, help,
});
const text = (key: string, def = '', label?: string, help?: string): ParamSpec => ({ key, type: 'text', default: def, label, help });
const lines = (key: string, def = '', label?: string, help = 'lines separated by |'): ParamSpec => ({
  key, type: 'text', default: def, multiline: true, label, help,
});
const color = (key: string, def: string, label?: string): ParamSpec => ({ key, type: 'color', default: def, label });
const choice = (key: string, options: string[], def: string, label?: string, help?: string): ParamSpec => ({
  key, type: 'enum', options, default: def, label, help,
});
const font = (key: string, def: string, options = FONTS, label = 'Font'): ParamSpec => ({ key, type: 'font', options, default: def, label, help: FONT_HELP });
/** a size in fractions of the frame width (the inspector shows px at 1080 wide) */
const wsize = (key: string, def: number, min: number, max: number, label: string, step = 0.005, help = 'x frame width'): ParamSpec => ({
  key, type: 'float', default: def, min, max, step, label, help, unit: 'w',
});
const FIT_HELP = 'a line wider than the frame: shrink = the whole text gets smaller until it fits; wrap = keep the size and break the line';
const fit = (): ParamSpec => ({ key: 'fit', type: 'enum', options: ['shrink', 'wrap'], default: 'shrink', label: 'Fit', help: FIT_HELP });
const bool = (key: string, def: boolean, label?: string, help?: string): ParamSpec => ({ key, type: 'bool', default: def, label, help });
const time = (key: string, label?: string, help?: string): ParamSpec => ({ key, type: 'time', default: null, label, help });
const times = (key: string, label?: string, help?: string): ParamSpec => ({
  key, type: 'time', default: null, multiple: true, label, help: help ?? 'edit-time seconds separated by |',
});
const media = (key = 'images', label = 'Images'): ParamSpec => ({
  key, type: 'media', default: '', label, help: '@t frames of this video, clip.mp4@t, or a folder',
});
const look = (options: string[]): ParamSpec => choice('look', ['', ...options], '', 'Look', 'alternate design');

function fx(
  name: string, label: string, category: string, track: TrackKind, desc: string, params: ParamSpec[], default_duration = 3,
): EffectSpec {
  return { name, label, category, track, desc, params, default_duration };
}

export const effects: EffectSpec[] = [
  // camera
  fx('lean-in', 'Lean-In', 'camera', 'camera', 'a fast punch-in on one word', [
    float('zoom', 1.45, 1, 2, 'Zoom'), float('speed', 0.18, 0.05, 10, 'Speed', 'ramp time / speed'),
  ], 1.2),
  fx('locked-on', 'Locked On', 'camera', 'camera', 'corner brackets snap onto your face and the camera follows you', [
    float('zoom', 1.35, 1, 2, 'Zoom'), text('text', 'LOCKED ON', 'Text'),
  ]),
  fx('slow-push', 'Slow Push', 'camera', 'camera', 'a slow cinematic push-in from the wide shot to your face, the room melting out of focus', [
    float('zoom', 1.6, 1, 2, 'Zoom'), float('blur', 0.006, 0, 0.03, 'Background blur', undefined, 0.001),
  ], 4),
  fx('over-the-shoulder-zoom', 'Over-the-Shoulder Zoom', 'camera', 'camera', 'the camera pushes into one top corner, a liquid glass graph pops beside your head, then the other corner with a second graph', [
    float('zoom', 2.0, 1, 2, 'Zoom'), lines('text', '', 'Graph titles'), lines('to', '', 'Values'),
  ], 5),
  fx('rabbit-hole', 'Rabbit Hole', 'motion', 'camera', 'the frame tunnels into itself, spinning', [
    float('ratio', 0.62, 0.3, 0.9, 'Ratio'), float('speed', 0.8, 0.1, 3, 'Speed'), int('spin', 10, -90, 90, 'Spin (deg)'),
  ], 2),
  // transitions
  fx('whip', 'Whip Pan', 'transition', 'transitions', 'whip-pan transition with motion blur across a cut', [
    choice('dir', ['left', 'right', 'up', 'down'], 'left', 'Direction'), float('strength', 1.0, 0.1, 2, 'Strength'),
    time('at', 'Cut at', 'the cut time in the edited video (default: middle of the clip)'),
  ], 0.22),
  fx('zoom-blur', 'Zoom Blur', 'transition', 'transitions', 'punch-in zoom with radial blur through a cut', [
    float('amount', 0.45, 0.05, 1, 'Amount'), time('at', 'Cut at'),
  ], 0.22),
  fx('flash', 'Flash', 'transition', 'transitions', 'soft white flash on a cut', [
    float('amount', 0.85, 0.05, 1, 'Amount'), time('at', 'Cut at'),
  ], 0.22),
  // captions
  fx('captions', 'Captions', 'captions', 'captions', 'short animated captions, the spoken word highlighted', [
    { key: 'words', type: 'words', default: '', label: 'Words', help: 'words_out.json (edit time)' },
    int('max', 3, 1, 8, 'Words per chunk'), wsize('size', 0.074, 0.03, 0.2, 'Size', 0.002),
    float('y', 0.76, 0.1, 0.95, 'Height'), color('accent', '#FFD60A', 'Active word'), font('font', 'uib'), fit(),
  ], 3),
  // text
  fx('text', 'Animated Text', 'text', 'text', 'animated title: pop, typewriter, word highlight, slide-up, bar reveal, bounce, glitch or fade, with optional boxes', [
    lines('text', 'Your title here', 'Text'),
    choice('anim', ['pop', 'spring', 'typewriter', 'highlight', 'slide', 'reveal', 'bounce', 'glitch', 'fade', 'none'], 'pop', 'Animation', 'none = static, no entrance'),
    font('font', 'montb', TEXT_FONTS), wsize('size', 0.095, 0.03, 0.5, 'Size', 0.005), fit(), bool('upper', false, 'Uppercase'),
    choice('align', ['center', 'left', 'right'], 'center', 'Align'), color('color', '#FFFFFF', 'Colour'), color('accent', '#FFD60A', 'Accent'),
    choice('pos', ['auto', 'above-head', 'top', 'middle', 'bottom', 'custom'], 'auto', 'Position'),
    float('x', 0.5, 0, 1, 'X (custom)', undefined, 0.01), float('y', 0.5, 0, 1, 'Y (custom)', undefined, 0.01),
  ], 3),
  fx('counter', 'Number Counter', 'data', 'text', 'a number counts up (or down) with a punch at the end: big, pill or rolling odometer digits', [
    text('from', '0', 'From'), text('to', '10K', 'To', 'e.g. 250K, $1.2M, 97%, 4.8'), choice('style', ['big', 'pill', 'roll'], 'big', 'Style'),
    font('font', 'anton', TEXT_FONTS),
    { key: 'size', type: 'float', default: null, min: 0.04, max: 0.6, step: 0.01, label: 'Size', help: 'x frame width (default 0.24 big, 0.13 pill/roll)', unit: 'w' },
    color('color', '#FFFFFF', 'Colour'), color('accent', '#FFD60A', 'Accent'),
    choice('pos', ['auto', 'above-head', 'top', 'middle', 'bottom', 'custom'], 'auto', 'Position'),
    float('x', 0.5, 0, 1, 'X (custom)', undefined, 0.01), float('y', 0.5, 0, 1, 'Y (custom)', undefined, 0.01),
  ], 3),
  fx('kinetic', 'Kinetic Text', 'text', 'text', 'big words slam in behind the person, one line per spoken beat, tucked behind the head', [
    lines('text', 'BIG|IDEA', 'Lines'), times('times', 'Line times', 'edit-time seconds each line lands (default: evenly)'),
    font('font', 'anton'), color('color', '#FFFAF0', 'Color'), color('accent', '#FFD60A', 'Last line'),
    float('overlap', 0.45, 0, 1.5, 'Tuck behind head', 'x face width'),
  ], 2.2),
  fx('backdrop-word', 'Backdrop Word', 'text', 'text', 'a giant word drops in behind you', [
    text('text', 'STUDIO', 'Word'), font('font', 'bold'), color('color', '#FFFFFF', 'Color'),
  ]),
  fx('split-headline', 'Split Headline', 'text', 'text', 'a clean headline card slides down and pushes you into the bottom of the frame', [
    lines('text', 'Studio|edits my|reels.', 'Headline'), text('hl', 'edits', 'Highlight word'), text('pill', 'in seconds', 'Pill'),
    float('height', 0.36, 0.2, 0.6, 'Card height'), float('push', 0.72, 0.3, 1, 'Push'), color('color', '#FFD60A', 'Accent'),
  ], 4),
  fx('headline-box', 'Headline Box', 'text', 'text', 'a punch-in with a clean two-line headline, the second line in a white box', [
    lines('text', 'How I edit|my reels in minutes.', 'Headline'), float('zoom', 1.2, 1, 2, 'Zoom'),
  ]),
  fx('led-sign', 'LED Sign', 'text', 'text', 'the lights drop and a glowing LED sign types itself out behind you', [
    text('text', 'STUDIO', 'Text'), color('color', '#FF3B6B', 'Color'), float('push', 1.08, 1, 1.5, 'Push-in'),
  ]),
  fx('reject-stamp', 'Reject Stamp', 'text', 'text', 'a big red stamp slams onto the screen', [
    text('text', 'REJECTED', 'Text'), color('color', '#E3242B', 'Color'), int('angle', 12, -45, 45, 'Angle'), float('y', 0.5, 0, 1, 'Vertical position'),
  ], 2),
  fx('red-collage', 'Red Collage', 'text', 'text', 'black and white you, a giant red word behind, kinetic type stacked beside you', [
    text('text', 'EDIT', 'Word'), lines('lines', 'ONE CLIP.|22 EFFECTS.|ZERO APPS.', 'Side lines'), text('tag', 'REC  ·  RED COLLAGE', 'Tag'),
    color('color', '#E3242B', 'Color'),
  ], 4),
  fx('cover-star', 'Cover Star', 'text', 'text', 'you become a magazine cover, with the title behind your head', [
    look(['editorial']), text('text', 'VIBE', 'Title'), text('issue', 'THE AI ISSUE  ·  2026', 'Issue line'),
    lines('lines', '22 effects|you can steal|no editor|needed', 'Cover lines'), color('color', '#E3242B', 'Color'),
  ], 4),
  // cards / lists
  fx('refs', 'References', 'cards', 'overlay', 'example cards pop into the empty space, or the video slides down under a panel of them', [
    media('images', 'Cards'), lines('labels', '', 'Labels'), text('title', '', 'Title'),
    choice('mode', ['auto', 'space', 'push'], 'auto', 'Mode'), choice('zone', ['auto', 'top', 'left', 'right'], 'auto', 'Zone'),
    color('accent', '#D97757', 'Accent'), float('height', 0.4, 0.2, 0.7, 'Panel height'), float('aspect', 0.62, 0.4, 1.4, 'Card aspect'),
    float('stagger', 0.16, 0, 1, 'Stagger (s)'), bool('live', false, 'Live clips', 'each card plays its clip from its @time'),
  ], 2),
  fx('todo', 'The To-Do', 'cards', 'overlay', 'a checklist card beside your head that ticks off as you talk', [
    text('title', 'TO DO', 'Title'), lines('text', 'record the clip|cut the dead air|post it', 'Items'),
    times('ticks', 'Tick times', 'edit-time seconds each item ticks'),
  ], 6),
  fx('checklist', 'Checklist', 'cards', 'overlay', 'a task list builds under your chin: each step spins, then ticks green', [
    text('title', 'Editing your clip', 'Title'), lines('text', 'Found your face::every frame|Cut you out of the room::AI mask', 'Steps', 'step::detail, separated by |'),
  ], 5),
  fx('the-bill', 'The Bill', 'cards', 'overlay', 'prints every instruction like a ticket, into the wall above your head', [
    lines('text', 'ORDER #1021|1x orbit|1x spotlight|TOTAL: 1 prompt', 'Ticket lines'),
  ], 4),
  fx('tier-list', 'Tier List', 'cards', 'overlay', 'a tier list drops in front of you and your pick flies into S tier', [
    text('title', 'best way to edit a reel?', 'Title'), lines('others', 'templates|timelines|apps|doing it by hand', 'Other items'), text('item', 'Studio', 'Your pick'),
  ], 4),
  fx('broll-split', 'B-roll Split', 'cards', 'overlay', 'split screen: b-roll on top with a price-tag sticker, you on the bottom', [
    int('pick', 0, 0, 20, 'Card index'), text('text', '4 hrs  →  4 min', 'Sticker'),
  ], 3),
  fx('phone-fan', 'Phone Fan', 'cards', 'overlay', 'your reels fan out like a hand of phones in front of you, under a two-line headline', [
    lines('text', '22 effects.|zero editing apps.', 'Headline'), media(),
  ]),
  fx('carousel-spin', 'Carousel Spin', 'cards', 'overlay', 'your reels spin around you in a 3D carousel, then slow to a stop', [
    int('count', 8, 6, 12, 'Cards'), float('size', 0.3, 0.1, 0.5, 'Card size'), float('turns', 1.1, 0.2, 4, 'Turns'), media(),
  ], 4),
  fx('match-cut', 'Match Cut', 'cards', 'overlay', 'news pages cut on one word, locked in place behind your head', [], 3),
  fx('check-pills', 'Check Pills', 'cards', 'overlay', 'grid-paper room, your reels pinned behind you and blue pills that get clicked', [
    text('handle', '@yourhandle', 'Handle'), text('board', 'Reels  ·  22 effects', 'Board title'), lines('text', 'Hook|Captions|Cuts|B-roll', 'Pills'),
  ], 4),
  // motion
  fx('orbit', 'Orbit', 'motion', 'overlay', 'your reels circle your head: in front at the bottom, behind you at the top', [
    int('count', 6, 1, 12, 'Cards'), float('size', 0.2, 0.05, 0.5, 'Card size'), float('speed', 1.9, 0.2, 5, 'Speed'), media(),
  ]),
  fx('noise', 'The Noise', 'motion', 'overlay', 'reels pile up behind your head, one every quarter second', [
    wsize('size', 0.34, 0.15, 0.6, 'Card size', 0.01, 'fraction of the frame width'), media(),
  ]),
  fx('lineup', 'The Lineup', 'motion', 'overlay', 'numbered tiles fan out in an arc above your head', [lines('text', '', 'Tiles')]),
  fx('spotlight', 'Spotlight', 'motion', 'overlay', 'kill the lights, keep you lit', [
    look(['sparkle']), text('text', '', 'Text'), font('font', 'serif'), color('color', '#FFFFFF', 'Text color'),
    float('push', 1.1, 1, 1.5, 'Push-in'),
  ], 1.5),
  fx('pause-point', 'Pause & Point', 'motion', 'overlay', 'freeze the frame and point at something with a hand-drawn arrow', [
    text('text', 'look here', 'Label'), float('label_x', 0.72, 0, 1, 'Label x'), color('color', '#FFD60A', 'Color'),
  ], 2),
  fx('uninstall', 'Uninstall', 'motion', 'overlay', 'a glitchy uninstall bar that breaks the frame apart', [text('text', 'Uninstalling...', 'Text')], 2.5),
  fx('shortcut-rain', 'Shortcut Rain', 'motion', 'overlay', 'keyboard keys rain down behind you', [
    lines('text', 'cmd|/|C|V|Z|esc|tab|shift|enter|opt', 'Keys'), int('count', 26, 4, 80, 'Keys'),
  ]),
  fx('countdown-flip', 'Countdown Flip', 'motion', 'overlay', 'a 3, 2, 1 flip clock above your head', [int('from', 3, 1, 10, 'From')], 3),
  fx('scribble', 'Scribble', 'motion', 'overlay', 'marker doodles draw themselves around you', [text('text', 'me!', 'Note'), color('color', '#FFD60A', 'Marker')]),
  fx('dot-reveal', 'Dot Reveal', 'background', 'overlay', 'your shot builds itself out of glowing dots, then snaps into the full picture', [
    float('cell', 0.017, 0.005, 0.05, 'Dot size', undefined, 0.001), color('color', '#FFD60A', 'Dots'), color('bg', '#101014', 'Background'),
  ], 2.5),
  fx('timeline', 'Edit Timeline', 'background', 'overlay', 'a dark red cinematic grade with an editing timeline, a REC timecode and a glowing playhead', [look(['red'])], 4),
  // social
  fx('messages', 'Messages', 'social', 'overlay', 'iMessage notifications pop in one after another, creamy glass with a soft glow, stacking up above the bottom of the frame', [
    text('title', 'Messages', 'App title'), lines('text', '', 'Messages'), float('y', 0.61, 0, 1, 'Stack bottom'),
  ]),
  fx('tap', 'The Tap', 'social', 'overlay', 'a Follow button pops up and flips to Following', [
    time('at', 'Tap at', 'edit time of the tap'), float('x', 0.5, 0, 1, 'x'), float('y', 0.62, 0, 1, 'y'), color('color', '#0095F6', 'Button'),
  ], 1),
  fx('comment-box', 'Comment Box', 'social', 'overlay', 'an Instagram comments sheet above your head types your word, posts it, gets a heart and your reply', [look(['bar'])], 4),
  fx('reel-frame', 'Reel Frame', 'social', 'overlay', 'your video shrinks into an Instagram reel card', [text('text', '@your.handle', 'Handle')]),
  fx('pastel-word', 'Pastel Word', 'social', 'overlay', 'a soft lavender backdrop, a giant word behind you and a profile card that gets followed', [
    text('text', 'REELS', 'Word'), text('name', 'Your Name', 'Name'), text('handle', '@yourhandle', 'Handle'), text('role', 'creator', 'Role'),
  ], 4),
  fx('apple-toggles', 'iPhone Toggles', 'social', 'overlay', 'an iPhone settings card under your chin flips its switches on, one line at a time', [
    lines('text', 'One clip|Type /effects|Zero editing apps', 'Toggles'), choice('pos', ['above', 'below'], 'above', 'Position'),
    float('zoom', 1.12, 1, 2, 'Zoom'), times('ticks', 'Flip times'), color('color', '#34C759', 'Switch'), float('overlap', 0.08, 0, 0.5, 'Overlap'),
  ], 4),
  fx('glass-widgets', 'Glass Widgets', 'social', 'overlay', 'frosted glass phone widgets and mini artifacts float around your head, with an Edited-by pill', [look(['simple'])], 4),
  fx('place-in-grid', 'Place in Grid', 'social', 'overlay', 'you shrink into the centre tile of your 3x3 profile grid on frosted glass, then 8 of your reels pop in around you', [
    lines('views', '', 'View counts'), media(),
  ], 4),
  // data
  fx('liquid-glass-graph', 'Liquid Glass Graph', 'data', 'overlay', 'a liquid glass card floats under your chin while a graph climbs and the number counts up', [
    look(['bento']), text('text', 'RETENTION', 'Title'), text('from', '0', 'From'), text('to', '59%', 'To'), color('color', '#34C759', 'Graph'),
  ], 4),
  fx('profile-wall', 'Profile Wall', 'data', 'overlay', 'your profile grid fills the wall behind you while a counter ticks up', [
    int('count', 197000, 0, 100000000, 'Counter'), text('label', 'views', 'Label'), text('name', 'yourhandle', 'Name'), text('sub', 'top reel', 'Sub'),
  ], 4),
  fx('headline-wall', 'Headline Wall', 'data', 'overlay', 'a wall of your own reel headlines piles up behind your head, then your total views pop in front', [
    lines('text', 'Protect your personal data in 5 minutes::197K views|Same prompt, two results::61K views', 'Headlines', 'headline::views, separated by |'),
    int('count', 13, 1, 40, 'Count'), float('gap', 0.09, 0.02, 0.5, 'Gap (s)'), text('total', '672K', 'Total'), text('label', 'views from 7 reels', 'Label'),
  ], 4),
  // grade
  fx('moody', 'Moody', 'grade', 'grade', 'a moody colour grade: darker, softer, teal shadows', [
    choice('grade', ['moody', 'bw', 'warm', 'cool', 'pop'], 'moody', 'Look'),
  ], 4),
  fx('swipe', 'Before / After Swipe', 'grade', 'grade', 'a before and after slider that sweeps across you', [
    choice('grade', ['moody', 'bw', 'warm', 'cool', 'pop'], 'moody', 'After look'),
  ], 3),
];

export const templates: Template[] = [
  {
    name: 'hook-orbit', label: 'Hook: orbit + captions', desc: 'reels circle your head under the first line, whip into the next shot',
    clips: [
      { fx: 'orbit', start: 0, end: 3, params: { count: 6, size: 0.17 } },
      { fx: 'captions', start: 0, end: 3 },
      { fx: 'whip', start: 2.89, end: 3.11, params: { at: 3, dir: 'left', strength: 0.7 } },
    ],
  },
  {
    name: 'tip-list', label: 'Tip with checklist', desc: 'spotlight on "my tip", a to-do that ticks off, then a follow tap',
    clips: [
      { fx: 'spotlight', start: 0, end: 1, params: { text: 'MY TIP' } },
      { fx: 'todo', start: 1.05, end: 8.5, params: { title: 'My tip', text: 'Step one|Step two|Step three', ticks: '2|4.5|7' } },
      { fx: 'tap', start: 8, end: 9, params: { at: 8.4 } },
    ],
  },
  {
    name: 'punch-caption', label: 'Punch-in + caption', desc: 'fast lean-in on the key word with captions over it',
    clips: [
      { fx: 'lean-in', start: 0, end: 0.9, params: { zoom: 1.3 } },
      { fx: 'captions', start: 0, end: 2 },
    ],
  },
  {
    name: 'refs-push', label: 'Reference panel', desc: 'the video slides down under a panel of live example clips',
    clips: [{ fx: 'refs', start: 0, end: 2, params: { mode: 'push', live: '1', title: 'Examples', images: '@1|@2|@3' } }],
  },
  {
    name: 'kinetic-beat', label: 'Kinetic beat + flash', desc: 'two big lines land on the beat, flash into the next shot',
    clips: [
      { fx: 'kinetic', start: 0, end: 2.2, params: { text: 'EVERY DAY|COSTS MONEY', times: '0.1|1.3' } },
      { fx: 'flash', start: 2.1, end: 2.31, params: { at: 2.2, amount: 0.7 } },
    ],
  },
  {
    name: 'chat-cta', label: 'Chat + follow', desc: 'message pop-ups then the follow button',
    clips: [
      { fx: 'messages', start: 0, end: 3, params: { title: 'Messages', text: 'Did you see this?|Send me the link|Following!' } },
      { fx: 'tap', start: 3, end: 4, params: { at: 3.4 } },
    ],
  },
];

export const catalog: Catalog = { effects, templates };
