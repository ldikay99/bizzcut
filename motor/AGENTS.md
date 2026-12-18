# Reel Studio - instructions for AI agents working on this repository

Read before changing anything (in this order):
1. `docs/VISION.md` - what the product is and the decisions that rule every design (Spanish).
2. `docs/HANDOFF.md` - the owner's rules, this machine, the team VPS, how to deploy (Spanish).
3. `docs/PHASES.md` - the build plan and what "done" means for each phase (English).
4. `docs/ROADMAP.md` - status with measured numbers (Spanish); `docs/AI.md` - the MCP / REST / CLI surface (English).

## Hard rules
- No credits of any kind (AI, authors, vendors) in code, docs, UI or commits. Licence notices required by law stay in
  `THIRD_PARTY_NOTICES.md`. No emojis in our code, UI, docs or commits.
- Knowledge for AIs (skills, recipes, ideas, guides, tool descriptions) is in English; the videos come out in the user's
  language. The owner reads Spanish: ROADMAP, HANDOFF, VISION and chat answers in Spanish.
- Minimum disclosure: tools return results and task-scoped guidance, never our templates, runtime, full skills or the
  whole catalogue. Strict tenant isolation: a client only reaches its own projects.
- Nothing third-party enters the product unless its licence allows it (no commercial sound libraries, no copied texts).
- The original video is never modified; plans are edited only through the server API while it runs.
- Measure before claiming; write the numbers in `docs/ROADMAP.md`. Keep tests green.
- One branch per feature; `git fetch` before starting; never `git add -A` at the root (another session may be working
  here); clean up worktrees, temp files, test servers and headless Chrome when done.

## Layout and commands
- `studio/` Python engine (`python -m studio ...`), `server/` Node/TS API + MCP + CLI, `web/` React editor,
  `scenes/` scene kit and server-side templates, `knowledge/` ideas and recipes, `tools/scene-render/` local renderer.
- Setup: `python setup_env.py` (on this Linux PC prefix pip with `PIP_USER=0 PIP_CONFIG_FILE=/dev/null`).
- Tests: engine `.venv/bin/python -m pytest -q tests`; server `cd server && pnpm test && pnpm typecheck`;
  web `cd web && pnpm test && pnpm build`.
- Deploy to the team VPS: `scripts/deploy-vps.sh` (committed HEAD only).

## Skills
Workflow skills live in `.claude/skills/` (support-takes, scene-design, reel-edit, class-video) and agent definitions
in `.claude/agents/` (scene-animator, visual-reviewer). Any agent may read them; they are plain Markdown.
