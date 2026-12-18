# Learn the user's taste

Every correction the user makes is a rule for the next video: "captions too small", "fewer zooms", "never cover my face",
"no music on tutorials". Rules live in the user's style and come back every time that style is read or applied.

## Intent
- "remember this", "always do it like this", "captions too small", "too many zooms", "learn from my edit", "teach my style",
  "don't do that again"

## Use when / avoid
- Use whenever the user corrects a result in a way that is about taste, not about this one video.
- Ask once when it is unclear: this video only, or every video in this style?
- Avoid turning a one-off content fix ("the date is wrong") into a rule.

## Beats (workflow)
1. Fix the current video first.
2. One short line per rule, written so it can be followed without the conversation: what, where, how much ("Captions at
   size 0.07 or smaller", "At most one camera move per 10 s", "No zoom in the first 3 s").
3. `update_style {style, add_rules: [...]}` on the style in use (`list_styles`); no style yet: `style_from_project {id, name}`
   on the edit the user approved, then add the rules to it.
4. When the user changes their mind, `remove_rules` by index (get_style lists them).
5. Before every edit in that style: read `rules` from `apply_style` or `get_style` and follow them; a rule wins over the
   measured numbers.

## Common mistakes
- Rules that need context ("like before"), or two rules that contradict each other.
- Storing personal data in a rule: rules are about editing, never names, numbers or contacts.
