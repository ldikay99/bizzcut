---
name: class-video
description: Plan and produce a narrated class or tutorial video in Reel Studio - the narration script (blocks, hook, analogy, steps, wow moment, challenge), one support screen per block, and the final edit. Use when the user asks for a class, a lesson, a course episode, a tutorial or "the script and the support videos" for a talking video.
---

# Class video

Two deliverables, never mixed:
1. **The narration script** - what the presenter says to camera. A living document they may adjust while recording.
2. **Support screens** - visual help shown while they talk (full screen or split): screens, steps, keywords. They never
   carry the narration's sentences.

## Script
- **Voice:** one presenter, to camera; clear, direct, short sentences that can be said in one breath; the audience's
  language variant; technical terms that people say in English stay in English (prompt, API, deploy...).
- **Explain just enough:** commands and URLs go in the video description, not read aloud.
- **Length grows with the topic:** 6-8 minutes for simple topics, 10-14 for complex ones, never filler. About 140 spoken
  words per minute.
- **Each class builds one real, useful project** on screen, different from previous classes.
- **6-10 blocks with time ranges:**
  1. **Hook** (0:00-0:45): a painful question or scene and a contrast. The most important block.
  2. **Welcome and promise:** what the viewer will take away.
  3. **Concept in one minute:** one simple analogy.
  4. **Steps or demo:** what happens on screen, in few sentences.
  5. **Wow moment:** the real result, live.
  6. **Challenge and close:** a task for the viewer, what comes next, a brand line.
- **Format:**
  - `## N · Block (mm:ss - mm:ss)`;
  - `[CAMERA]` for to-camera lines in quotes;
  - `[SCREEN] what is shown`;
  - `> prompt typed on screen`;
  - `(Note: ...)` for the editor;
  - **bold** only for emphasis;
  - a final "Video description" section with a one-line summary, the steps, commands and the challenge.
- **Draft as text first.** Files only after the user approves.

## Support screens
- One scene per block (the hook is always its own scene); exact length of the block's narration.
- Real screens before invented ones: real captures of the apps involved, full screen, with cursor, clicks and zooms.
- Graphic scenes for concepts: clean background, few elements, keywords only.
- Build and review with the skill `scene-design`; place them with `place_media` over the narration where they belong.

## Final checks
- [ ] Every block can be read aloud without stumbling; the hook works on its own.
- [ ] Length fits the topic (word count / 140).
- [ ] A real project is built on screen; commands and URLs only in the description.
- [ ] No support screen repeats the narration; every screen matches its block.
