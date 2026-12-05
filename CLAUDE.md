# CLAUDE.md

Seismic: a spatial canvas for directing AI coding agents. Its goal, principles, concepts, decisions
and non-obvious constraints are in `docs/design.md`; read it before a change, and the chapters it
lists under `docs/design/` that the change touches (UI work: `docs/design/ui-system.md`).

- The design docs hold principles, decisions (chosen, why, rejected, date) and non-obvious constraints
  (platform quirks, formats to stay compatible with, safety rules): not a description of every
  behaviour, and not history.
- A worker who settles one of those writes it into `docs/design.md` or a chapter in the same change;
  a chapter is started when an area gathers enough of them.
- Work in progress is planned in plan docs under `docs/plan/` (Seismic shows them as plans); when one
  is done, its lasting decisions and constraints move into the design doc and the plan doc goes.

The user docs at seismic.im/docs are in `docs/site/`, Starlight markdown that `seismic-site` pulls
from the `docs-vlatest` tag (`docs/release.md`, Publishing the docs). They describe what users see,
not how it is built; a change users notice updates them in the same change.

- Bun + TypeScript throughout; tests with `bun test --parallel` (a file per process, from Bun 1.4 on;
  older Bun ignores the flag and runs them one after the other). `bun run validate` runs Knip,
  TypeScript, and repo-wide Oxlint. During development, `bun run lint` checks changed files and
  `bun run lint --all` checks the whole repo.
- The shared desktop check, `bun scripts/check-desktop-rust.ts`, also needs Cargo and, on Linux,
  the native packages in `CONTRIBUTING.md` (Cards). `bun install` does not install either.
- `bun install` sets up the Lefthook Git pre-commit hook. It lints staged JavaScript and TypeScript
  paths and runs Knip and TypeScript across the project. Keep the checks passing throughout
  development. A failing required check blocks committing and any claim that the work is complete:
  fix failures at the source and rerun the checks. Do not bypass hooks, suppress diagnostics, or
  weaken checks to get a commit through. If a check is blocked by the environment, report the
  blocker and the check that remains unverified.
- Never wait with `sleep` or polling chains in the foreground (`sleep 25; …`, `until curl …; sleep 3`):
  a hook blocks them. Run long commands (`bun test --parallel`, `bun run typecheck`, a scratch Seismic
  start) with run_in_background or Monitor and wait for the notification; for a short wait on a port
  use one bounded `timeout 30 bash -c 'until curl -sf http://127.0.0.1:<port>/ >/dev/null; do sleep 2; done'`.
- Make file edits through file-edit tools, not shell commands or scripts. This is especially
  important for complex content, quotes or special characters, which otherwise cause shell escaping
  failures.
- `src/core/` is shared by server and UI (types, plan-doc parser, layout); `src/server/` is the
  Bun server with SQLite; `src/ui/` the React canvas, with `src/ui/components/` for UI pieces shared across views (starting with toasts: one store, one component, every toast goes through it); `src/adapters/` what Seismic knows of a repository (its defaults, its settings).
- Server code gets its collaborators from `singleton` (`src/server/lib/singleton.ts`), as default
  constructor parameters (`constructor(private readonly cardService = singleton(CardService))`): a
  route names only the services it uses, `v1Routes()` takes none, and services take their own
  dependencies the same way. What cannot be built without arguments is `provide`d once in `serve`.
  Resolve in the constructor, never in a method (`docs/design/code-organization.md`).
- The server's tests live in `src/server/test/`, mirroring the paths of the code they test
  (`src/server/llms/harnesses/agy.ts` → `src/server/test/llms/harnesses/agy.test.ts`); what they share
  is in `test/helpers/`, their data in `test/fixtures/`.
- Code that drives agents is tested against the fake runtime in `src/server/test/helpers/testing.ts` and real
  git repositories in a temp directory (`gitRepo` there; git calls are what makes tests slow).
  Live runs go against a scratch git repository with a plan doc and a scratch `SEISMIC_HOME` (never
  `~/.seismic` of a running Seismic): `bun scripts/scratch-seismic.ts <stage.json>` stages one with its
  cards in about a second (its header describes the stage file; `--stop <port>` ends it). Its
  workers are idle; with `--real-workers` they are real agents on the machine's Claude login.
- Exercise every UI change and UI code review in a headless browser through the `browser` skill of
  Seismic's plugin
  (`seismic:browser`; a session without the plugin reads `plugin/skills/browser/SKILL.md`): `input`
  for trusted clicks, drags, keys held for push-to-talk; `start --fake-mic <wav>` for voice. Invoke
  it as `bun plugin/skills/browser/lib/browser.ts <command> <port>`, never with `node`, and call
  `start` first in the session: `nav`, `eval` and the other commands need the browser it starts. A
  claude-in-chrome tab is often hidden, which freezes `requestAnimationFrame`: camera flights and
  the unfold never finish there. For what headless Chromium can't reproduce (on-screen keyboard,
  fullscreen, rotation), use `bun scripts/android-phone.ts`: Chrome in the Android emulator, with
  real taps (its header describes the commands).
- Before recording any code review (security, code quality and the like), invoke and consider a
  separate `codex exec` review, even when the primary reviewer is Codex.
- Voice on this machine: Parakeet through uv, the default, needs nothing set. For Whisper instead:
  `SEISMIC_WHISPER_BACKEND=mlx` with `SEISMIC_WHISPER_PYTHON` naming a Python that has `mlx_whisper`
  (the model is cached). That Python alone, without the backend, fails: it has no `onnx_asr` for Parakeet.
- The Seismic that plans this repo is the stable clone's, on port 4417 with `~/.seismic`; `bun start`
  in a `-dev` checkout runs its code on `~/.seismic-dev` and port 4418, beside it. An Seismic restarts
  itself once `main` moves to commits that change code, a commit of yours included (workers resume, the page
  reloads); docs-only commits leave it running. Keep tests off it.
- UI work follows `docs/design/ui-system.md`: shadcn/ui parts and proven libraries first, React
  components, frost's own CSS only where its look needs it, and the rules every screen follows
  (keyboard paths, toggles, no accent bars, links, undo, discoverability, the phone view, polish).
- No project-specific logic in the core: what a project needs goes into its settings
  (`.seismic/settings.json` in that repository), not into this repo. Those settings stay few and
  generic: each describes something that holds for any kind of app, not one kind of web stack, and
  no two cover the same need; where two overlap, merge them.
- The extension design (`docs/plan/extensions.md`) is best effort: not every feature fits it
  cleanly, and the core may be extended where needed. A worker promoting a feature into an
  extension should expect other features to have seeped into the code it moves, and edits those
  itself.
- The owner works in Seismic at the level of requirements, feature and bug descriptions and specs,
  and checks results in demos and result artifacts. Source code and diffs stay in the background:
  on a card with a demo or artifact, its changed files are optional and stay in their own Diff tab,
  never shown up front.
- UI strings live in one place, `src/ui/strings.ts`, in English (German support was removed on
  2026-11-07 until language support returns; the table per language keeps its shape).
  Docs, comments and prompts are in English and quote the English labels.
- Prompts and skills for agents: fix unwanted behaviour by removing the instruction that causes
  it, not by adding a prohibition. Forbid nothing an agent would not do without being told to.
- Only macOS 15 and later is supported; code and code reviews do not care about older macOS
  (`docs/design.md`, Platform quirks).
- The colleagues use Windows or Linux: features must work there; macOS-only tools (e.g. `say`)
  only as an additional option.
- Demo videos and voice recordings never go into git.
- For a macOS demo of the desktop app itself, run `bun scripts/desktop-demo.ts` and record its
  window. The script builds and stages the compiled server and resources, gives this checkout a
  per-take app identity, and starts it with a scratch `SEISMIC_HOME`. Each build and running bundle are private, and
  the launcher disables release updates. Stop the script after recording: it asks the scratch
  server to finish its workers before the app exits. A direct `tauri build` with
  `externalBin: null` makes a shell without a server; opening it outside the build terminal loses
  `SEISMIC_CHECKOUT` (and any optional `SEISMIC_BUN` override) and fails at startup.
- A demo video shows the entire feature from start to finish, not only what changed since the last demo.
- Before a demo video goes to the owner, watch it for faults of the demo itself and fix them first:
  every dictated text it shows is transcribed completely and correctly (no missing words or
  numbers, no misrecognitions), and what the agents in it say points out no fault (a comment cut
  off, input missing).
- A recurring step that needs a longer CLI call (an upload, say) goes into a script in the repo,
  not into the docs as a command to copy.
- Commit directly to `main`; this repo uses no feature branches or pull requests. An Seismic worker
  is the exception: it commits on its card's branch, and Seismic lands that branch on `main`.
- When a task handles a GitHub issue, its worker closes the issue once the work has landed, with a
  comment linking the demo video and the commit on `main`.
- Once the owner approves the demo of an external contributor's pull request: comment on the PR
  with the demo link, squash-merge it, then `git pull` on `main` so the local checkout is current.
- Pull requests Seismic opens in other people's repositories carry no Seismic attribution: no
  `Co-authored-by` Seismic, no mention of Seismic in the PR text. They may link the demo page, and the
  page itself may say "created with Seismic" at the bottom.
