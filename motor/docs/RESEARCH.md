# Reel Studio - Market research (Phase 11)

Date: 2026-10-29. Scope: what creators and teams use right now to make professional video with AI, and what an
AI-drivable platform needs to compete. Method: web search and page fetches. Many sources are vendor blogs and
third-party roundups, so numbers (stars, prices) are approximate and must be re-checked on the primary page before
any decision. Licences marked "verify" were not confirmed on a primary page in this pass.

Rules applied: we take ideas, patterns and features only. We never copy code, assets or texts from third parties;
anything we reuse as a dependency must have a compatible licence and goes in THIRD_PARTY_NOTICES.md.

What we already have (from VISION, PHASES, COVERAGE, AI): 92 MCP tools covering the editor (parameter by parameter,
keyframes, uploads, export presets), HTML + GSAP scenes with server-side templates (`build_scene`, `scene_brief`),
55 recipes and 703 ideas (`list_recipes`, `list_ideas`), `cut_silences` / `cut_phrase`, voice processing,
reframing, a sound engine in progress (Phase 8), every Google font plus private fonts and multi-script text
(Phase 9), own emoji/sticker library planned (Phase 10), skills `reel-edit`, `scene-design`, `support-takes`,
`class-video` and agents `scene-animator`, `visual-reviewer`.

## 1. Summary

1. The centre of gravity in 2026 is "video as code for agents". HeyGen's HyperFrames (HTML + GSAP, Apache-2.0,
   roughly 75k stars reported) is the same bet as our scene format, and it ships a registry of about 450 reusable
   blocks plus agent skills. Remotion remains the best known, but its licence (paid above 3 people) pushes teams
   toward HTML-based alternatives. We are on the right architecture; the gap is breadth of ready blocks and the
   open ecosystem around it.
2. Agent "skill packs" for motion graphics are a crowded GitHub category (hundreds of repos in curated lists). The
   winning pattern is not API knowledge but design judgement: a brand file read first, banned defaults, motion
   rules, a shared beat timeline, and a render-then-look-at-a-contact-sheet review loop. We already have the review
   loop; we lack a brand intake step and a published beat timeline shared by scenes, sound and review.
3. Commercial short-form tools win on a small set of features: word-level animated captions with style presets,
   auto B-roll from the transcript, long-to-short clip finding, filler/silence removal, one-click voice cleanup,
   translation/dubbing, avatars, and generated B-roll. We have captions, silences, voice cleanup. We do not have
   B-roll sourcing (stock or generated), TTS, clip finding, dubbing, or avatars.
4. Conversational editors that connect to Claude Code or Codex (ChatCut, OpenChatCut, Takes, Narrative) launched
   and ranked on Product Hunt in 2026. Their reviewers complain about weak subjective style, generic stock B-roll
   and too little keyframe control over motion graphics. Those are exactly our strengths (parameter-level control,
   recipes, scenes), so the pitch "any AI, full control, no lock-in" is credible.
5. Business model signal: seat-priced tools at $12-35/month dominate; AI features are moving to metered credit
   pools. Because we bring no AI of our own, our price floor is low and our cost is render and storage, which
   fits both $20 and $100+ plan users.
6. Licensing traps: Remotion (company licence), Pexels (no ML use, no bulk copying), Pixabay (no redistribution as
   a library), several open video models (revenue thresholds or use restrictions). Plan around them early.

## 2. Open-source projects and frameworks

| Name | Link | What it does | Licence | Why it matters | Do we have it | Integration idea |
|---|---|---|---|---|---|---|
| HyperFrames (HeyGen) | https://github.com/heygen-com/hyperframes | HTML compositions with data attributes for timing and tracks, GSAP / CSS / Lottie / Three.js / WAAPI adapters, headless Chrome + FFmpeg, CLI (init, preview, render, add, catalog, lint, inspect), shader transitions package, registry of about 450 installable blocks, skills for Claude Code, Codex, Cursor, Gemini CLI | Apache-2.0 | Closest analogue to our scene format; proves the market and the agent loop (plan, write, lint, preview, render). Its block registry is the thing we lack in breadth | Partly: own HTML+GSAP contract, templates, scene tools; no public registry, no lint/inspect tool, no shader transitions, no Lottie / Three.js adapters | (a) Add a `lint_scene` MCP tool (contract checks, overflow, safe zones, caption clash) that returns fixes; (b) widen our template catalogue by category the way their registry is organised (transitions, overlays, captions, charts, maps); (c) optional import path from HyperFrames-style HTML, which is Apache-2.0 so patterns and even small snippets are allowed with notice, but keep our own contract |
| Remotion | https://www.remotion.dev (skills: `npx skills add remotion-dev/skills`) | React-based programmatic video; official agent skills; Lambda rendering | Source-available company licence: free for individuals and companies up to 3 people; "Creators" $25 per seat per month (includes agent-assisted local work); "Automators" $0.01 per render, $100/month minimum (verify on the pricing page) | Best-known reference and the largest base of agent tutorials and prompts. Not a dependency we can adopt for a multi-user server without a paid licence | We do not depend on it; scenes are our own | Do not embed. Learn patterns from its public docs (sequence/series, spring presets, data-driven props). Consider a docs note on "if you already use Remotion, here is how to express it as a scene" |
| Motion Canvas | https://motioncanvas.io | TypeScript generator-based animations on canvas, live editor for audio sync | MIT (verify) | Good model for a "timeline of named beats" and imperative flows; browser-only render | Not needed; our GSAP timelines cover it | Borrow the idea of named cue points that scenes, sound and review all read from (see Gaps) |
| Revideo | https://github.com/redotvideo/revideo | Fork of Motion Canvas for headless rendering and audio, built for pipelines | MIT (verify); one source says it folded into a hosted editor | Shows demand for headless, server-side, API-rendered scenes with variables | We plan server-side rendering (Phase 6) | Study its "render with variables" API shape for our `build_scene` parameters and batch renders |
| OpenCut | https://github.com/OpenCut-app/OpenCut | Open-source browser CapCut alternative; reported rewrite with plugin-first core, planned MCP and headless APIs | MIT (reported) | Very high star count (tens of thousands reported) shows demand for an open editor; its planned MCP overlaps with our product | We are a full editor with MCP already | Watch for its plugin API; consider an export/import bridge (timeline JSON or XML) so users can move drafts |
| OpenChatCut and similar | listed in https://github.com/zhuyansen/awesome-claude-video-skills | Conversational editor with timeline, agent skills and MCP | not verified | Direct competitors in the "AI edits through chat on a real timeline" space | Yes, and with deeper parameter control | Benchmark their tool lists against our COVERAGE matrix once per quarter |
| Manim Community | https://www.manim.community | Python math/explainer animation | MIT (verify) | Used for explainers and class videos; agents write Manim well | No | Low priority: offer a scene template category for equations and graphs written in our own format instead |
| Theatre.js | https://www.theatrejs.com | Animation toolkit with a visual timeline editor | Core Apache-2.0, studio AGPL (verify) | Keyframe-style editing UI for motion | Our keyframes are in the editor and MCP | None needed; avoid the AGPL studio |
| Lottie / dotLottie | https://lottiefiles.com/dotlottie | JSON vector animation format and runtimes | dotLottie MIT, individual animations carry their own licences | Huge supply of animated stickers and icons; HyperFrames supports it as an adapter | Not supported in scenes | Add a Lottie adapter to the scene runtime (render with the open player) and an importer for user-owned Lottie files; for our own stickers (Phase 10) author in SVG + GSAP and optionally export dotLottie. Check each file's licence; never bundle third-party sets |
| Rive | https://rive.app | Interactive vector animation, runtime open source, editor proprietary | runtime MIT (verify), file format controlled by vendor | Competes with Lottie for animated UI | No | Low priority; do not depend on it |
| editly | https://github.com/mifi/editly | Declarative JSON video editing on ffmpeg | MIT (verify) | Shows the "JSON in, MP4 out" pattern many agents use for quick assembly | Our plan/EDL covers this with more control | None; confirm our REST accepts a compact declarative plan for one-shot builds (see Gaps) |
| Open video models: Wan 2.2, LTX, HunyuanVideo, CogVideoX | e.g. https://github.com/Wan-Video/Wan2.2 | Local text/image-to-video for B-roll; LTX has native audio | Wan 2.2 Apache-2.0 (reported); LTX has a revenue threshold; Hunyuan has a community licence with limits; check each | Generated B-roll is the most requested "magic" feature; self-hosting avoids per-second API cost but needs GPU | No | Phase 6 workers could host an optional generator; default to user-supplied API keys (below) and treat open weights as P3 |
| Kokoro TTS, Whisper / WhisperX | https://github.com/hexgrad/kokoro | Local TTS and word-timed transcription used in many agent skills | Kokoro Apache-2.0 (reported); Whisper MIT; verify WhisperX | Voiceover and word timing are the backbone of caption, B-roll and dubbing pipelines | Transcription: yes (multilingual). TTS: no | Add `synthesize_speech` backed by a local model with the output as a normal asset with word timings |

## 3. MCP servers and agent tooling

| Name | Link | What it does | Licence | Why it matters | Do we have it | Integration idea |
|---|---|---|---|---|---|---|
| HeyGen remote MCP | https://developers.heygen.com/mcp/overview | Hosted MCP at mcp.heygen.com for avatar videos, voices, Video Agent; OAuth, uses plan credits | service, not code | Shows users want one chat to produce avatar and talking videos; works with Claude, ChatGPT, Codex | No avatars | Make Reel Studio the editor that finishes assets other MCPs produce: accept avatar/generated clips by URL (`import_asset` exists) and document a cross-MCP recipe |
| mcp-video (kyanitelabs) | https://mcpservers.org/en/servers/kyanitelabs/mcp-video | MCP server + Python lib + CLI: trim, merge, transcribe to SRT, burn captions via FFmpeg | Apache-2.0 | A free baseline competitor for simple edits | Yes, with far more coverage | Position our docs as the "professional" tier above these; no code needed |
| video-editor-mcp (dr-ashraf-s-MCP-LABS) | https://github.com/dr-ashraf-s-MCP-LABS/video-editor-mcp | Trim, crop, colour grade, captions, beat-sync, stabilise via ffmpeg, faster-whisper, yt-dlp | MIT | Lists beat-sync and stabilise as selling points | Grade and captions: yes. Beat sync and stabilise: not confirmed | Add `detect_beats` (see Gaps) |
| Adobe Premiere Pro MCP projects | listed in the awesome list | Drive Premiere from an agent | various | Pros want agents inside their existing NLE | Not our market | Offer FCPXML / EDL export of a project (timeline interchange) so pros can finish elsewhere |
| JSON2Video MCP and Shotstack MCP | https://json2video.com , https://shotstack.io | JSON templates with merge fields, TTS, async renders, template CRUD | commercial | Template + variables + batch render is the standard business use (personalised ads, listings) | Scenes have parameters; no batch/merge endpoint | Add `render_batch` over a template and a table of rows (see Gaps) |
| Remotion skills | https://www.remotion.dev/docs/ai/skills | Official skill that teaches an agent the Remotion API | verify the skill repo licence | Establishes the "install a skill, then prompt" workflow every user now expects | Yes, our skills ship in `.claude/skills/` and via MCP guides | Publish a one-command install for our skills and an `AGENTS.md` variant so Codex, Gemini CLI and Cursor users get the same flow |
| charlie947/motion-graphics-skills | https://github.com/charlie947/motion-graphics-skills | About 15 skills by stage (brand intake, brief, launch video, chart, 3D title, reel export); writes a brand file first; bans cliches (typewriter text, glow, purple-blue gradients); frame-level checks for cut-off text; 24 fps "on twos" feel | MIT | Best example of encoding taste as rules; a brand-intake-first step is cheap and effective | Partial: `scene-design` skill and checklist exist; no brand intake step | Add a `get_brand_kit` / `set_brand_kit` pair (palette, fonts, logo, tone, banned defaults) that every scene tool reads. Write our own banned-defaults list from our own review results |
| claude-motion (whaleyxbt) | https://github.com/whaleyxbt/claude-motion | Motion rules (easings, springs, stagger, type scale), contact-sheet self-review with one frame per beat, pure-code sound engine, shared `timeline.json` of named beats, -14 LUFS master | MIT (Remotion dependency has its own licence) | Overlaps our Phase 8 and our review loop; confirms the beat-timeline idea | Review with stills: yes. Sound engine: in progress. Shared beat timeline: no | Make `scene_brief` emit a beat list and let scenes, sfx and the reviewer reference beats by name |
| Curated lists (awesome-claude-video-skills, remotion-prompts) | https://github.com/zhuyansen/awesome-claude-video-skills , https://github.com/manalkaff/remotion-prompts | Catalogues of 180-370 repos; categories: editing, captions, B-roll, TTS, motion graphics, avatars, music video | varies | Shows demand clusters: silence/filler cutting, long-to-short, SRT-driven B-roll, local TTS narration, caption animation | Silence/filler cut: yes. Others: no | Use the categories as a checklist when growing `list_recipes` |
| ChatCut, Takes, Narrative, Jupitrr Levio, Bansi | https://www.producthunt.com/products/chatcut-ai-video-editor | Agent-driven editors launched 2026; ChatCut connects to Claude Code or Codex and keeps every change on an editable timeline | commercial | Reviewer complaints (generic stock B-roll, weak style, no keyframe control of motion graphics) are our openings | We have parameter-level control and recipes | Marketing and docs: show recipes that deliver specific styles, with keyframes exposed |

## 4. Commercial editors and SaaS

Prices are from third-party roundups and vary by source and region; confirm on vendor pages.

| Product | Strength creators value | Indicative pricing | What an AI-drivable platform needs to match |
|---|---|---|---|
| CapCut | Free editor, templates, auto-captions, huge trend template library; no AI clip detection | free; Pro roughly $10-20 per month (sources conflict) | Trend-aware templates and effects that are easy to recreate; we need the recipe catalogue to be browseable by trend |
| Opus Clip | Finds the best clips in long videos, virality score, auto-reframe, captions; API only on the business plan | from about $15 per month | A clip-finder: segment long footage by topic and hook strength, return candidates with timecodes; our AI can do the judging if we give it a transcript with scores and a one-call "make a short from range" tool |
| Submagic | Caption styling presets, auto B-roll from transcript keywords, silence and filler removal, "magic clips" as an add-on | about $19 monthly, about $12 annual | Caption style gallery (we have style presets), keyword emphasis, auto B-roll from stock or generated sources |
| Captions / Mirage | Mobile-first, AI edit from a described style, stylised effects, generated B-roll, 100 languages, avatars | subscription, credits | Translate-and-redub with lip-sync is the premium feature; needs TTS and optionally a lip-sync provider |
| VEED | All-in-one browser editor plus long-to-short, subtitles, dubbing, avatars | from about $12-24 per month | One place for edit + stock + voice; our MCP can orchestrate external providers |
| Descript | Edit video by editing text; Underlord agent for filler removal, failed takes, B-roll suggestions, social clips; usage moving to AI credit pools | Creator about $24-35 per month (sources conflict) | Text-based editing is mostly covered by our transcript tools; add retake detection and "suggest B-roll" |
| HeyGen | Avatars, translation, voices; open-sourced HyperFrames; hosted MCP | credit plans | Accept avatar output as an input asset; do not build avatars ourselves |
| Runway, Kling, Veo | Generated clips for B-roll and effects. Reported API cost per second: Runway Gen-4.5 about $0.12-0.25, Kling about $0.08-0.17, Veo 3.1 from about $0.05-0.08 (Lite) to $0.40-0.60 (standard); Veo reported to offer native 9:16 and audio | per second | A `generate_clip` tool that calls a provider with the USER's key (BYO key), stores the result as a private asset, and records cost estimates before the call |
| Shotstack, Creatomate, JSON2Video | Template + variables + API for batch and personalised video | usage based | Batch render from one template over many rows, webhooks, signed download links (we have download links) |

Pricing implication: we bring no AI, so our value metric is renders, storage and scene builds. A free or low tier
that lets a $20-plan user do a full reel through their own AI, plus higher render quotas for $100+ users and teams,
fits the market bands above.

## 5. Formats and trends

Evidence is mixed: several trend claims come from vendor blogs, and no source in this pass confirmed 2.5D emoji
or UI-mockup trends directly. Treat those as hypotheses to test with our own usage data (idea vault, Phase 5).

- Word-by-word kinetic captions are the default. 2026 commentary points to slower pacing than the early frantic
  style, keyword colour pops, heavy sans-serif hook text, marker annotations, and a drift from constant all-caps to
  mixed case or lowercase with more personality. A claim that animated captions raise retention by a fixed
  percentage came from an unverified source; do not repeat it.
- Sound-off viewing is large (estimates of 70-85 percent on TikTok and Reels), so captions and on-screen text carry
  the story, while a sound layer (our Phase 8) lifts the sound-on experience.
- Hooks: the first second or two decides; common frames are contrast (before and after), mistake and fix, myth
  and truth, a bold claim, a question. Our recipes should name these as hook types and test them in the first 3 s.
- Safe zones: TikTok and Reels UI covers parts of the 9:16 frame; any text or mockup must stay inside it. We
  already compute a caption band; extend it to a platform safe-zone overlay in `check_edit`.
- Emoji-led and sticker-led formats are active on Instagram: emoji combinations as mood or "era" captions, math-meme
  style layouts, cutout stickers, tappable stickers in Instagram's own Edits app (announced 2026). This supports
  Phase 10 and suggests a "cutout sticker" (person or object segmentation) effect.
- Motion-graphic B-roll replacing weak inserts: UI mockups, stat reveals, chart animations, product launch films,
  loop covers. The most-used agent skills (above) are exactly these categories.
- Before and after / contrast: split or wipe reveals with labels; we have push/split framing and the ideas list.
- Long to short: creators want one input to produce several shorts with captions and a hook, and reuse the same
  content as carousels or newsletters (promo and loop-cover skills exist for this).
- Platform export presets, loudness targets (about -14 LUFS is common in agent toolkits) and cover/thumbnail frames
  are checked by many tools.

## 6. Gaps for Reel Studio

Effort: S = days, M = 1-3 weeks, L = a month or more. "Phase" refers to docs/PHASES.md; "new" means a phase or step
to add.

### P1 (build next)

| # | Item | Why | Effort | Where it fits |
|---|---|---|---|---|
| 1 | Brand kit tool pair (`set_brand_kit`, `get_brand_kit`): palette, fonts, logo, tone, banned defaults, read by `scene_brief`, `build_scene` and recipes | Top skill packs run brand intake first; it makes every output consistent across any AI | S | Phase 1 and Phase 3 |
| 2 | `lint_scene` / `inspect_scene` tool: contract validation, text overflow, safe zones, caption clash, contrast, with fix hints | HyperFrames has lint/inspect; shortens the AI loop and removes review rounds | M | Phase 1 |
| 3 | Beat timeline shared by scene, sound and review (named beats and cue points from `scene_brief`) | Used by claude-motion; ties Phase 8 sound events to scene moments and to reviewer stills | M | Phase 1 and Phase 8 |
| 4 | Stock B-roll search and import with licence capture (Pexels, Pixabay, Coverr-type sources through the USER's key, never bulk) plus SRT/transcript-driven suggestions | Auto B-roll is a headline feature of Submagic, Descript, CapCut; Pexels forbids ML mining and bulk copy, Pixabay forbids library redistribution, so go per request with user key and store source and licence per asset | M | new Phase 12 (media sourcing) |
| 5 | Text-to-speech tool (local Kokoro-class model, plus BYO key for ElevenLabs-class) producing an asset with word timings | Voiceover is the base for explainers, classes and dubbing; none of our tools make audio from text | M | new Phase 12; ties to Phase 9 languages |
| 6 | One-call "make a short" tools: `find_highlights` (scored candidate ranges from transcript) and `make_short {range}` (cut, reframe, captions, hook) | Opus Clip's core value; AI judgment is ours, scoring inputs are server-side | M | Phase 2 and Phase 3 (recipe) |
| 7 | Skills and rules distribution: one-command install for Claude Code, plus `AGENTS.md` and MCP prompts for Codex, Gemini CLI, Cursor, local models | Install-a-skill is now the norm; the vision says any AI | S | Phase 3 |

### P2 (next quarter)

| # | Item | Why | Effort | Where it fits |
|---|---|---|---|---|
| 8 | Batch render from a template and a table of rows (merge fields, async queue, webhook, signed links) | Shotstack, Creatomate, JSON2Video sell this; also fits agencies and support takes | M | Phase 6 |
| 9 | Generated B-roll tool `generate_clip` with BYO provider key (Veo, Kling, Runway class), cost estimate before call, private asset result | Most requested "magic"; no model hosting needed; keeps our no-built-in-AI rule | M | new Phase 12 |
| 10 | Lottie adapter in the scene runtime and private Lottie import; dotLottie export of our stickers | Large supply of animated stickers; HyperFrames supports it; fits Phase 10 and Phase 4 | M | Phase 10 and Phase 4 |
| 11 | Translate and redub: translated captions (exists in the vision), then TTS in the target language with timing fit, optional external lip-sync | Captions/Mirage, VEED, HeyGen premium feature | L | Phase 9 plus Phase 12 |
| 12 | `detect_beats` (music tempo and hits) and beat-synced cut/transition recipes | Beat sync appears in agent toolkits and music reels | S | Phase 8 |
| 13 | Platform safe-zone overlays and checks for TikTok, Reels, Shorts in `check_edit` and `scene_brief` | Standard guidance; cheap; prevents covered text | S | Phase 2 |
| 14 | Cutout stickers (person or object segmentation to a sticker with outline) | Instagram Edits and creator trend | M | Phase 10 |
| 15 | Trend-tagged recipes: tag each of the 55 recipes and 703 ideas by format (hook type, caption style, B-roll style) and a "what is working" refresh job from the idea vault | Makes the catalogue browsable the way creators think | M | Phase 5 and Phase 11 |
| 16 | Interchange export (FCPXML / EDL / timeline JSON) | Pros finish in Premiere, Resolve; ChatCut reviewers value XML export | M | Phase 2 |

### P3 (watch or later)

| # | Item | Why | Effort | Where it fits |
|---|---|---|---|---|
| 17 | Shader transitions and Three.js scenes in the runtime (3D titles, 2.5D parallax) | HyperFrames and 3D-title skills show appetite; we need a render-safety review first | L | Phase 1 and Phase 6 |
| 18 | Self-hosted open video model workers (Wan class) | Removes per-second cost; needs GPU and licence checks | L | Phase 6 |
| 19 | Retake and failed-take detection | Descript Underlord feature; extends `cut_phrase` | M | Phase 2 |
| 20 | Import bridge from Remotion or HyperFrames compositions (rewrite into our contract) | Lowers switching cost; only with permissive licences | L | Phase 1 |
| 21 | Equation / chart explainer templates (Manim-like) | Class videos | M | Phase 1 |
| 22 | Avatar integration by reference only (accept HeyGen or similar clips; document recipe) | Do not build avatars; stay the finishing editor | S | Phase 3 |

## 7. Licence and policy notes

- Remotion: do not embed in a multi-user server without a paid licence. Our scenes remain our own format.
- Pexels: terms restrict automated extraction, ML use and building a competing library; Pixabay: free use but no
  redistribution as a library. Store per-asset source and licence, fetch per request, never mirror.
- Open video models: licences vary (Apache-2.0, revenue thresholds, community licences); check each before hosting.
- Apache-2.0 and MIT code (HyperFrames, motion skill packs) may be studied and, with notices in
  THIRD_PARTY_NOTICES.md, reused; we choose to write our own versions and learn the patterns only.
- Lottie files, stickers and fonts from marketplaces carry per-file licences; user uploads are private and the
  user's responsibility, as with private fonts (Phase 9).
- Star counts and prices above are reported by secondary sources dated Aug-Oct 2026 and may be off; re-verify
  before quoting externally.

## 8. Next research pass (suggested)

Verify licences marked "verify"; check X, Instagram and Reddit directly for format trends (this pass relied on
web roundups and could not confirm 2.5D emoji, UI mockup or before/after trends); price the Veo / Kling / Runway
APIs from vendor pages; evaluate OpenChatCut and OpenCut plugin APIs once stable.

## 9. Second pass (2026-10-31): eyes for the AI, keying, segmentation, sound, editing strategy

Scope: what is still missing so any connected AI can see where the person is and edit around them, plus keying,
object segmentation, depth, sound sources and editing strategies. Same rules as above: ideas and patterns only; a
dependency or model enters only if the licence of the code AND the weights allows commercial use inside our
product. "verify" = not confirmed on the primary page in this pass. Three other integrations run in parallel on
their own branches (sound listening tools and the bank, frame-exact SFX placement and After Effects export, style
from references and full MCP coverage); they are not repeated here.

What we have today: face boxes (YuNet) and person mattes (RVM internal-only GPL, ormbg Apache-2.0, MODNet
Apache-2.0, BiRefNet-lite MIT, MediaPipe selfie segmenter) with temporal stabilisation, edge refinement and
foreground decontamination (`studio/matting.py`, `studio/track.py`); `analyze_video` gives shots, framing and face
position with free space around the head. We have no body keypoints, no hands, no chroma keyer, no object
segmentation and no depth.

### 9.1 Eyes: body, hands and free space (highest value)

| Name | Link | What it gives | Licence | Verdict |
|---|---|---|---|---|
| MediaPipe Pose Landmarker (lite / full / heavy) | https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker | 33 body landmarks (2D + 3D world), optional pose mask; 256 px landmark model | Model card "BlazePose GHUM 3D" lists Apache-2.0 (seen on a mirror of the card PDF; verify on the Google-hosted PDF). `mediapipe` is already in `requirements.txt` | Use first: no new dependency, CPU friendly |
| MediaPipe Hand Landmarker | same site | 21 landmarks per hand, handedness; gestures via the gesture recognizer | Hand tracking model card lists Apache-2.0 (mirror; verify) | Use with pose: pointing, open palm, holding an object |
| RTMPose / RTMO / RTMW via rtmlib | https://github.com/Tau-J/rtmlib | 17 / 26 body keypoints, 133 whole-body (face, hands, feet); RTMPose-t 3.2 ms, -s 4.5 ms per crop on an i7 CPU (ONNX Runtime) | Code Apache-2.0; checkpoints have no stated licence and the Body8 sets include AI Challenger and others whose terms may be research-only (verify) | Hold until the weight licence is cleared; best option for crowds and fingers |
| YOLO pose | - | Fast multi-person pose | AGPL-3.0 or paid | Do not use |
| Sapiens | - | High-quality pose / depth / normals | CC BY-NC | Do not use |

Proposal ("eyes", one server-side layer, computed on demand per shot and cached like the face track):
1. Per frame (sampled, smoothed, reset at cuts): body landmarks, hands, the person matte we already have, and from
   them a layout map at 1080 width: head, face, chest, hands, the silhouette, and the largest free rectangles that
   do not touch head, face, chest or hands (the owner's rule: no text on the face or chest).
2. `analyze_video` grows per shot: body box, shoulder line, hand positions and gestures (pointing and its direction,
   open palm, raised hand, holding something), free zones with their sizes, and how much the person moves.
3. New MCP tools: `find_space {t | range, w, h}` returns where a graphic of that size fits for the whole range and
   the best anchor (above the head, beside the shoulder, the empty side); `body_at {t}` returns the landmarks;
   `see_frame {t, overlay: skeleton|zones}` returns a still with the skeleton and free zones drawn so a model
   literally sees them.
4. Uses: graphics placed in free space automatically; stickers and labels anchored to a hand or to where the person
   points; gesture-synced hits (a clap, a point, a raised hand); reframing that keeps hands in frame; camera moves
   aimed at landmarks; the chat's review step and `check_edit` flag graphics that cover face, chest or hands.
5. Editor: a player toggle that shows the skeleton and free zones (the same data the AI sees).
Effort M. Measure: ms per frame on CPU at 540 px, cache size per minute, share of graphics that land in free space
before and after on the Dayan and laura_02 projects.

### 9.2 Chroma key (green / blue screen)

- No open keyer is both top quality and commercial-friendly. CorridorKey (neural keyer, best edges) uses a
  CC BY-NC-SA-like licence that forbids paid inference services: do not use. Shader keyers for OBS and game engines
  show the standard techniques but carry their own licences; we write our own.
- Our own keyer from the textbook pieces: automatic screen colour pick; colour-difference key (screen channel minus
  the max of the other two); a clean-plate reference (a frame of the empty screen, picked automatically or by the
  user) for uneven light; despill (average or limit, with a balance); edge refinement with our existing
  guided-filter refinement; our person matte as garbage matte and hole filler (green shirts, reflections); light
  wrap from the existing composite. Live in the editor as a WebGL shader with the same maths as the engine so live
  = export. Every parameter reachable by MCP like any effect. Effort M.

### 9.3 Objects and depth

| Name | Link | Use | Licence | Verdict |
|---|---|---|---|---|
| SAM 2.1 | https://github.com/facebookresearch/sam2 | Click or box to segment any object and track it through the video: product cutouts, text behind an object, blur or hide an object, cutout stickers (P2 #14) | Code and weights Apache-2.0 (third-party summary; verify on the repo) | Use; GPU recommended, on demand only |
| Video Depth Anything Small | https://github.com/DepthAnything/Video-Depth-Anything | Temporally stable depth: depth-sorted text and graphics, focus pulls, parallax on photos | Small Apache-2.0; Base / Large CC BY-NC-4.0 | Use Small only |
| Depth Anything V2 Small | https://huggingface.co/onnx-community/depth-anything-v2-small | Depth of a single image (photos, references) | Small Apache-2.0 (Base / Large non-commercial) | Use Small only; ONNX available |
| MatAnyone 2, VideoMaMa, SAM2Matting | - | Video matting | Non-commercial | Do not use |
| ViTMatte | - | Trimap matting refinement | Code MIT; weights trained on matting sets with restrictive terms (verify) | Hold |

### 9.4 Editing strategy and audio tools

| Name | Link | Idea for us | Licence | Verdict |
|---|---|---|---|---|
| auto-editor | https://github.com/WyattBlue/auto-editor | Cut by audio level or by lack of motion, speed up instead of cutting, export the cut to Premiere / Resolve / Final Cut / Kdenlive / Shotcut | Unlicense (public domain) | Take motion-based dead-time detection (as suggestions) and the interchange export (P2 #16) |
| OpenCut (desktop toolkit) | https://github.com/SysAdminDoc/OpenCut | Large checklist: repeated takes by transcript similarity, filler words, VAD silences, diarization, stem separation, beat markers, interpolation, object removal, multicam switching | MIT (its model dependencies vary) | Use as a checklist; individual pieces below |
| Silero VAD | https://github.com/snakers4/silero-vad | Speech boundaries more exact than loudness: tighter silence cuts, no clipped word starts | MIT (verify) | Use in `cut_silences` |
| TransNetV2 | https://github.com/soCzech/TransNetV2 | Shot boundaries including dissolves and fades: better reference analysis | MIT (reported by forks; verify upstream) | Use in `analyze_reference` |
| PySceneDetect | https://github.com/Breakthrough/PySceneDetect | Fast content / threshold shot detection | BSD-3 (verify) | Optional fallback |
| Demucs | https://github.com/facebookresearch/demucs | Separate voice from music in imported clips and references (beat and voice analysis on clean stems; remove other music under the user's voice) | MIT | Use on demand |
| pyannote speaker diarization | https://github.com/pyannote/pyannote-audio | Who speaks when: podcasts, interviews, automatic multicam switching | Code MIT; models gated with their own terms (verify) | Evaluate |
| RIFE | https://github.com/hzwer/ECCV2022-RIFE | Frame interpolation for smooth slow motion and speed ramps (ours is slow and choppy) | MIT | Use |
| Real-ESRGAN | https://github.com/xinntao/Real-ESRGAN | Upscale low-resolution inserts, logos and photos | BSD-3 | Use on user assets |
| LaMa | https://github.com/advimman/lama | Remove an object from the user's own footage (with SAM 2.1 masks) | Apache-2.0 | Use; never offered as watermark removal |
| Kokoro | https://github.com/hexgrad/kokoro | Local TTS with timings (P1 #5) | Apache-2.0 (reported) | Use |
| FFmpeg agent MCP servers | e.g. https://github.com/kajisho5/ffmpeg-skill | Idea: list only a core set of tools by default, keep the rest callable by name and described on demand, so small or cheap models are not flooded; a machine-readable contract of every tool | not verified | Take the idea for our MCP and the chat (90+ tools) |

### 9.5 Sound sources and fonts

- Kenney audio packs (UI Audio about 50 sounds, Interface Sounds, Impact Sounds, Digital Audio, Sci-fi Sounds):
  https://kenney.nl/assets/category:Audio - CC0 per Kenney's support page (verify per pack). Candidates for the CC0
  set next to our synthesized bank, after the quality checks.
- sfxr-style parameter synthesis (ports such as rsfxr Apache-2.0, blip MIT): simple public algorithm, useful for
  retro / game UI sounds from a seed. Write our own.
- Sonniss GDC bundles: royalty-free for productions, but the terms forbid AI / ML use and they are not meant to be
  embedded in software used by others: never in the product (a user may upload them as a private pack).
- Freesound: licences per file (CC0, CC BY, NC mixed); only per-file CC0 through the user's own API key, stored
  with its source.
- Fonts: the whole Google Fonts catalogue is already selectable (Phase 9); no new source needed. Gaps: font pairing
  presets per style (serif + sans for "premium and clean"), animating variable-font axes (weight, width) in captions
  and titles, colour emoji.

### 9.6 Order proposed

1. Eyes (9.1): MediaPipe pose + hands, free-space map, `find_space`, `see_frame` overlay, the chat review check.
2. Own chroma keyer (9.2).
3. SAM 2.1 objects and Video Depth Anything Small (9.3).
4. Silero VAD, TransNetV2, Demucs, RIFE (9.4).
5. Kenney CC0 sounds (9.5).
6. Core-tools-first MCP listing (9.4, last row).
