# Contributing

Seismic is built with Seismic. Its project over this repository holds the plans and tasks; agents
do most of the work on their cards, and every change comes back as a demo before it lands. The
same steps work for you, with or without Seismic running.

## Design doc first

[`docs/design.md`](docs/design.md) says why Seismic is the way it is: its goal, the principles
behind its flows, its concepts, the decisions that still hold and the constraints a change would
otherwise walk into. Read it, and the chapters it lists under [`docs/design/`](docs/design/) that
your change touches ([`ui-system.md`](docs/design/ui-system.md) for anything in the UI).

The design docs hold principles, decisions (chosen, why, rejected, date) and non-obvious
constraints (platform quirks, formats to stay compatible with, safety rules), not a description
of every behaviour and not history. When your change settles one of those, write it into
`design.md` or a chapter in the same change; a chapter is started when an area gathers enough of
them.

## Plan docs

Work larger than one change is planned in a plan doc under [`docs/plan/`](docs/plan/): the goal,
where things stand, the design, and the workstreams as a checklist (`- [ ] **W1:** …`). Seismic
shows each plan doc as a plan with a card per workstream; the change that finishes a workstream
ticks it off in the doc, and once all are ticked the plan goes into the archive. When the
plan is done, its lasting decisions and constraints move into the design doc and the plan doc goes.

## Cards

A checkout that runs the shared checks needs [Bun](https://bun.sh) and a Rust toolchain
([rustup](https://rustup.rs) installs Cargo). Run `bun install` for JavaScript dependencies.
On Debian or Ubuntu Linux, install the desktop app's native dependencies too, as in
[`build.yml`](.github/workflows/build.yml):

```sh
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
  gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav
```

A task is a card. Its agent works in its own clone or worktree on a branch of its own, asks on the
card when a decision is not its to make, runs `bun test --parallel`, `bun run typecheck`, and
`bun scripts/check-desktop-rust.ts`, and hands over
with a demo and a short summary. Approval lands the branch on `main`; feedback sends the card back
to its agent. Something it notices beyond its task becomes a proposed card, not a wider change.

## Demos

Every change comes with a demo: a narrated video of the change in the running app, 30–60 s for a
small one, 1½–3 min for a larger one; something to look at rather than watch (layout drafts,
variants side by side) as an HTML page. The demo skill in [`plugin/`](plugin/) records them on a
scratch Seismic that `bun scripts/scratch-seismic.ts <stage.json>` stages with its cards in about a
second. Demo videos and voice recordings never go into git.

## The code

- Bun and TypeScript throughout. `src/core/` is shared by server and UI, `src/server/` is the Bun
  server with SQLite, `src/ui/` the React canvas, `src/adapters/` the repository adapters.
- Code that drives agents is tested against the fake runtime in `src/server/testing.ts` and real
  git repositories in a temp directory.
- Long-lived subprocesses in tests must exit when their test runner dies, even on `SIGKILL`.
  Generate Bun helper code with `testProcessCode` in `src/test-process.ts` in the test runner,
  including code embedded for grandchildren. It watches the runner rather than the immediate
  parent, so tests can still exercise orphan recovery. Spawn asynchronously so the helper can
  connect to the runner's lifetime pipe. Keep normal cleanup between tests too.
- UI strings live in `src/ui/strings.ts`.
- Nothing specific to one repository goes into the core: it belongs in that repository's adapter
  (`.obeya/adapter/` in the repository).
- [`CLAUDE.md`](CLAUDE.md) holds the conventions for coding agents; they hold for people too.

## The Mac app beside `bun start`

On a Mac, the desktop app does not show a Seismic server it did not start (one from `bun start`,
say): it shows **Seismic is already running** instead, since macOS would give that server and its
agents the terminal's permissions rather than the app's. To use the app on your own dev server:

1. Open the app and choose **Continue (kill server)** if that screen shows, so the app runs
   its own server.
2. Turn on **Configuration → Advanced → Enable developer mode**, then **Configuration → Developer →
   Attach to running servers**. Both are only in the Mac app, on this computer's Seismic.
3. Quit the app, start your server with `bun start`, and open the app again: it shows that server.

Turning either off takes effect at once: the app leaves your server and shows the screen again.

## From outside

Issues and pull requests against `main` are welcome. A pull request that changes behaviour
records in the design doc what decision or constraint it settles, and shows the change: a demo
video linked from the pull request, or screenshots.

With Seismic, set up a personal demo site once (Configuration → Demos → “Personal demo site”:
GitHub Pages from a public repository with any GitHub account, from a private one with GitHub
Pro, or Cloudflare Pages with a free account; a few minutes). Your Seismic cannot deploy to the
project's own demo site, so "Share" puts your demo there instead, and Seismic writes the link into
your pull request's description by itself.
