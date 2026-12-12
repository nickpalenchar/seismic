# Seismic — design

Why Seismic is the way it is: its goal, the principles behind its flows, its core concepts, the
decisions that still hold and the constraints a change would otherwise walk into. What it does in
detail is left to the code, its tests and the demos; this document does not describe every
behaviour.

What belongs here:

- **principles**: what every flow follows, so a new one fits the rest;
- **decisions**: what was chosen, why, the alternative rejected, and the date, so nobody takes a
  path already ruled out;
- **non-obvious constraints**: platform quirks, formats to stay compatible with, safety rules,
  each one line, what the code alone does not explain.

Not here: a description of behaviour the code shows, names of functions and files, pixel values,
and history. A change that overturns a decision rewrites its line; git keeps the old one.

How it grows: a worker who settles a principle, a decision or a constraint writes it here, or into
a chapter, in the same change. A chapter under `docs/design/` is started when an area gathers
enough of them, and listed under Chapters below. Work in progress is planned in plan docs under
`docs/plan/`, which Seismic shows as plans; when one is done, its lasting decisions and constraints
move here and the plan doc goes.

## Goal

A spatial workspace for directing AI coding agents the way an engineering director directs a team:
every task and every plan is a card on one canvas; agents do the work in the background; the human
keeps every essential decision, made by voice or from a narrated demo, without reading code or
cycling through terminals.

## Principles

- **One surface.** Everything starts on the canvas. Detail unfolds in place, animated, and folds
  back; nothing opens a new window, and the view never jumps.
- **Space is memory.** A card keeps the place its owner gave it and a fixed, readable size. A screen
  too small for everything shows a section of the canvas, never shrunken cards.
- **Decisions, not supervision.** The owner is pulled in only for a decision: a demo to approve, a
  question only they can answer, a proposal. Everything else runs.
- **Every change gets a demo.** No handover without one. Its length follows the size of the change
  (30–60 s small, 1½–3 min larger, never padded); what is to be looked at rather than watched is an
  HTML artifact instead of a video. "Covered by tests" is no reason to leave it out.
- **Voice first, mouse welcome.** Push-to-talk in Seismic's window, buttons for the obvious actions.
  Words to an open card go to its agent; a command to Seismic gets a short written confirmation with
  undo. Seismic does not speak.
- **Repo-agnostic core.** What a project needs lives in its repository's settings
  (`.obeya/settings.json`) or in this machine's configuration, never in Seismic's code.
- **No coloured accent bars.** Nothing is marked by a coloured vertical bar down its edge; emphasis
  comes from a tint, a full outline or ring, or bolder text. A grey rule beside a quotation stays.

## Concepts

- **Project**: the named whole over one or more repositories; one Seismic serves several. A project
  holds one or more canvases of cards.
- **Card**: everything on a canvas is a card: a task, an idea, a prototype, a Question card (a
  thread of looked-up answers) or a plan. A task has no further kind: a bug fix and a feature are
  worked the same way.
- **Plan and workstream**: a plan is the card backed by a plan doc under `docs/plan/`; each item of
  the doc's workstream checklist is a child card of it.
- **Group**: a name and a colour that a card belongs to, or not; a plan belongs as a whole. Cards
  made from a card (a proposal, a follow-up, a prototype) join its group. Creating a card by
  double-clicking or double-tapping the canvas joins the group whose painted territory contains
  that point. Moving a card never changes its group. A group ends with its last card.
- **States**: `idea` → `planned` → `working` → `waiting` (a demo ready, or a question) → `approved`
  → `in PR` → `live`, or `done` when the work changed nothing; an agent's `proposal` starts once
  accepted. An idea is `open`, `parked` or `dropped`.
- **Agents**, each through an official harness on the owner's own login:
  - the *worker*, one per card while it is worked on: implementation, checks, demo;
  - the *plan agent*, one per plan, long-lived, knows the plan doc and every workstream's history;
  - the *exploration agent*, one per idea, long-lived: discusses it with the owner, keeps its brief;
  - the *Koordinator*, one per project, which the UI calls **Seismic**: takes the owner's commands,
    creates and schedules cards (queueing those likely to conflict on merge), runs the workstation
    pool and keeps the preference memory.
- **Workstation**: where an agent works: a card's own clone from a pool, or a git worktree,
  on this machine or another one reached over SSH.
- **Preference memory**: rules about how agents work with the owner, learned from their answers or
  said outright, shared by every agent. A learned rule is a proposal until the owner accepts it.
  Rules about a repository, its taste in code included, go into that repository's CLAUDE.md.

## Decisions

- **Seismic is a permanent fork of Obeya** (2026-11-13): nothing pulls from upstream and nothing points
  to it. Wishes and bug reports become issues on nickpalenchar/seismic. LICENSE keeps Daniel
  Sadilek's copyright line (MIT requires it); the README credits him in one line.
- **Seismic ships its own desktop app from GitHub Releases** (2026-11-17), from v0.1.0 on, with
  Seismic's own updater key and app identifier: the build workflow drafts a release for every tag
  `v<version>`, the owner publishes it, and the live seismic.im (built from the separate
  `seismic-site` repository) links its version-less downloads. macOS signed and notarised; Windows
  and Linux unsigned, with `SHA256SUMS`. The upstream's machinery came back as it was (switched off
  on 2026-11-13) without its hero video, site screenshots and Pages site; the old site's
  `site/` went on 2026-11-25 (the README's images are in `.github/readme/`, the wordmark's font
  in `src/ui/logo/`); the scripts that made its media (`scripts/hero-video/`, `site-shots.ts`,
  `social-preview.ts`) stay behind `SITE` in `scripts/distribution.ts`. Release notes are a
  curated `CHANGELOG.md` section per version, each entry linking its demo, with the commits folded under it; rejected:
  commit subjects as notes (hundreds of lines per release, unreadable for users). Kill switches:
  `DISTRIBUTION` in `scripts/distribution.ts`, `CHECK_RELEASES` in `desktop/src/update.rs`,
  `UPDATES_ENABLED` in `src/server/appUpdate.ts`. `docs/release.md` has the process.
- **The Koordinator is called Seismic in the UI** (2026-10-09): the owner has one counterpart, not a
  product plus a component in it.
- **Opening the chat panel writes nothing** (2026-11-25): within 15 minutes of closing it, the panel
  resumes the chat it showed: the latest one of the project's snapshot, or (before the snapshot has any)
  `GET /api/v1/chats/recent?project=` (the server keeps the answer for an hour, until the board changes); after longer, or when nothing was said in the chat for that long on a
  first open, it shows a new window with no call. A new chat's row is made when its first words are sent.
  Rejected: `POST /chat/enter`, which wrote a row and the open time on every open and so rebuilt and pushed
  the whole snapshot before the panel showed anything.
- **A persistent local store** (SQLite in Seismic's home), not an ephemeral one.
- **A write's answer goes out before the snapshot is built** (2026-11-21): the board's listeners
  hear of a change on `setImmediate` (`Board.tell`), after the request that made it has its
  response written, not in a microtask, which held the response until the whole snapshot was built
  and sent (about 1 ms ahead of the push on a 600-card project). The v1 routes answer with what they
  changed, which the page shows at once. Tests wait for the listeners with `heard()`
  (`src/server/test/helpers/testing.ts`), not a bare `Bun.sleep(0)`.
- **The page keeps what a snapshot did not change as the objects it holds** (2026-11-21): the
  whole project still comes with each change, but `withUnchanged` (`src/ui/api.ts`) gives each card
  and part that is the same as before its previous object, so memoized components (`CardView`,
  `AgentEntry`, `CardHandles`) are not drawn again; on 600 cards that drew some 35,000 components
  per change. This holds only while the snapshot carries nothing that changes on its own (a "now"
  or a counter on each card), and while what the canvas and the docked sheets pass a card is the
  same values and functions from render to render (`useCallback` over a ref, as `openCard`).
  Rejected for now: sending only the changed cards, which would change the server's push.
- **Docs, comments, prompts and the UI are in English** (2026-11-05, 2026-11-07): agents drifted into
  German after reading German UI labels; language support may return later.
- **Agents run through official harnesses on their own logins** (2026-10-30), Claude Code by
  default, Codex as a preview; rejected: subscription tokens reused against a model API. Roles and
  harnesses are separate.
- **The installed app runs the machine's Claude Code** (2026-10-07); rejected: bundling the SDK's
  binary (224 MB, proprietary, pins its version).
- **Claude login runs as a one-purpose interactive process in Seismic** (2026-12-05): setup and reauthentication show its sign-in URL and accept a pasted response on any signed-in device. The browser can send one response to Claude Code, never a shell command or an arbitrary executable; the process expires after ten minutes. The in-app flow suppresses Claude's automatic browser launch on the host. Windows uses its host terminal because Bun's PTY is POSIX-only.
  The server gives the transcript and controls only to the authenticated caller that started the session, since the output can contain a reusable token. Start returns the reserved session before checking the Claude executable, so the owner can cancel during startup. A panel discovers a session of its own mode when opened and binds subsequent reads and actions to that session. Claude's exit and PTY EOF are both required before offering the generated token for direct save; the PTY's close status is not, since Linux reports the close after the child exits as a read error (EIO) where macOS reports EOF, and the token parser needs Claude's closing line anyway. A finished panel stops polling and clears its display on the server-provided lifetime, even offline. Another renewal Start on the same device recovers the original session, including output in a format that needs manual paste. A renewal holds its session against ordinary sign-in and starts from other devices until it expires or the originating device clears it.
  Renewal and token save require local access or HTTPS through a loopback reverse proxy. Finished renewal panels use a server-sent end signal scoped to the caller and session, so saving or discarding also clears panels in separate browsers without polling or sending credentials in the signal.
- **Open source under MIT, no business or cloud service for now** (2026-10-06); hosted agents ruled
  out.
- **Agents may propose cards**; the owner decides on them.
- **A worker's question goes straight to the owner, with its own pick** (2026-10-07); rejected: a
  plan agent or the Koordinator answering for the owner.
- **Waits of hours or days are a snooze Seismic holds** (2026-10-17), on a time or another card's
  state; rejected: chained background sleeps in the agent.
- **A parked card holds nothing back while parked** (2026-11-15): it is neither in progress, a
  pending workstream nor a possible duplicate, arrows from it hold nothing, and no chain of waits
  runs through it. A queued card keeps its wait on it, so the wait holds again once it is unparked
  (unless that card has come to wait for the queued one meanwhile); one waiting only on parked
  cards starts.
- **Approval covers the PR, its monitoring and the merge** (2026-10-05): the owner approves the
  demo, not the code; rejected: leaving the merge to the owner (PRs sat for days).
- **The worker tends its PR the repository's way** (2026-10-01); rejected: Seismic scripting rebase
  and force-push, which clashed with repositories that merge `main` in.
- **Work that changed nothing ends `done`, read from the workstation** (2026-10-02), not from the
  worker's word.
- **A worktree given back clean is removed, its branch kept** (2026-11-17): a card's worktree is
  cheap to make again (`git worktree add` from the branch), while a folder left behind costs hundreds
  of megabytes of dependencies and nothing ever came back for it. Files git ignores do not make it
  dirty (they are what a new worktree installs again); uncommitted changes do, and that worktree
  stays as it is. A card that stops *with* commits on its branch still keeps its worktree: the diff
  and changed-files views read from it. Rejected: keeping every worktree until the card lands, which
  left a folder per stopped card.
- **An idea's agent works in the repository's checkout, holding no workstation and no slot**
  (2026-11-18): it reads and discusses, so a clone or worktree of its own would be cost without
  use. The Workstations pill still shows it while it works on a reply, as a dot after the cards'
  in the idea's colour when there is room, counted at work and outside the worker scheduling cap.
  Where the repository has no workstation on this machine (clones on other machines alone, a
  folder without git) the pool gains
  an entry for this machine's checkout (`PoolHost.checkout`) that holds only those ideas. Rejected:
  leaving working ideas off the pill, which hid agents at work from its count.
- **A capped worktree display gives each visible worktree one position** (2026-11-18), including
  those waiting on the owner. Visible busy worktrees have priority if the display fills. Hidden
  workers and queued or snoozed cards retaining a worktree reserve space left after visible workers.
  Working ideas can use the remaining positions.
- **What Seismic suggests by itself is switched per project** (2026-11-14): new cards from the work
  retrospective, merges from the duplicate check at a card's start, and labels. Off takes the tool
  and its instructions out of the agent's session rather than telling it to refrain.
- **Code reviews are a project setting, by a separate agent, never blocking approval** (2026-11-05);
  rejected: the worker reviewing its own diff. Once a review has run on a card, it and its one list
  of items stay for the card's whole life (2026-11-17): a handover the project would not review (its
  setting off, a review the owner started by hand, no change left on the branch) and turning the
  setting off keep them, in manual mode. Rejected: dropping them, which started every later review
  from an empty list. Verifying resubmitted fixes is part of the review: in manual mode too, the
  handover that resubmits them starts the review by itself (2026-11-18); only a review of new work
  waits for "Start code review". Turning the setting off stops a review at work that began before
  it, and only those (2026-12-06): one that began after (a verifying review, which runs whatever the
  setting says) goes on, also across a restart. The project stores the time it was turned off, in
  the same step as the setting it applied (a start that finds the setting changed since counts as
  turning it off then), and the time a review was asked for is compared with it wherever Seismic
  meets the review: a catch-up of the setting, a handover, a resume, its start. That time travels
  with the review from the request to its run. The items a review stopped this way was to verify
  are kept with the card in the same save, and wait for "Start code review": no handover, restart or
  ended review asks for their check again by itself, and a review of another fix leaves them out,
  while a fix handed over later is verified by itself as ever. Those items are the stopped review's
  own: its scope once its brief is written, else those resubmitted no later than it was asked for.
  A pending review saved without that time (before it was kept) counts as asked for before any
  switch-off. Rejected: dating a verification by its items' history, which notes on an item
  and fixes resubmitted before the handover also write to.
  Rejected: marking the change on each card, which a fresh handover, a repository that did not start
  or a crash between two writes lost.
  Card approval stays available with raised or reopened findings (2026-11-20), so the owner can
  proceed with the handover without deciding each finding. The approval dialog warns that the
  findings will stay unanswered and any unsent choices will be dropped. If approval also ends
  review work in progress, the same dialog warns about that too, on every approval route.
  A worker's dispute of an item is a status of its own, "Disputed" (2026-11-23), not "Reopened":
  reopened reads as the reviewer having overruled the dispute, while the decision is the owner's.
  The reviewer leaves disputed items out; the owner answers "Confirm and close" (the item is
  closed) or "Reject and explain", asked inline in the alert. Either answer closes the alert and
  brings back the regular choices, Ignore or "Fix it" picked (the latter with the owner's words as
  its context).
- **A model out of usage is the owner's to route around, on the card** (2026-11-17): a worker or
  code review stopped by its model's usage limit shows a callout naming the model, with "Try again",
  "Select new agent" and, for a review, "Skip review". A worker handed to another model of the same
  harness resumes its session; across harnesses it starts afresh from the briefing and its branch,
  since sessions never cross harnesses. A review keeps its run's agent when retried, even if the
  "Code reviews" setting changed; skipping drops the stopped run and keeps the review's items.
- **Every agent role has its own harness, model and effort** (2026-11-19). Project choices override the machine's defaults.
  A new choice applies to new sessions. An existing session belongs to the harness that created it. Antigravity processes sharing
  a checkout use the same credential-free workspace MCP file. Each session has its own stdio bridge and tool registration,
  and holds a checkout lock while it uses the file, so cleanup waits for sessions from every Seismic process. The shared
  config dispatches to each session's own Seismic executable and entry point from its environment.
- **A repository describes itself as values in `.obeya/settings.json`, read from `main`**
  (2026-10-15); rejected: code adapters per repository.
- **A repository's commands and agent configuration count only as last trusted by the owner**
  (2026-10-16): harnesses run them even in read-only sessions.
- **Plan docs are read from a checkout of `main`** (2026-10-06); Seismic never writes them, workers
  tick off their workstream in their change.
- **One way to break work up: the plan doc** (2026-10-12); rejected: the Koordinator splitting
  tasks into packages.
- **An idea's discussion lives on its own card** (2026-10-09), not in Seismic's chat; prototypes
  are cards of their own, the chosen one built on its branch.
- **Words reach an agent in the order it saw them** (2026-10-14): Seismic holds the owner's words
  and delivers them at the agent's next step; rejected: writing straight into the session.
- **Commands are read by the Koordinator, with an undo window** (2026-10-05); rejected: rule-based
  matching. On a card with an agent, words go to that agent, which passes on what is for Seismic.
- **Speech recognition is local: Parakeet, Whisper optional, a cloud service as fallback**
  (2026-10-14); rejected: the browser's speech recognition (sends audio to Google, missing in the
  Windows webview).
- **Other devices only over the owner's private network, paired by code** (2026-10-16); rejected: a
  public tunnel or a relay of Seismic's own.
- **Seismic restarts itself on new code; workers pause themselves at a safe point first**
  (2026-10-01); rejected: hot reload. The server refuses `bun --hot` and `--watch` (2026-11-30):
  `--hot` evaluates its code again in the same process beside what runs, so every change resumed
  each worker in a turn once more while the earlier copy went on (five copies of one session in
  one workstation); `--watch` ends it without its workers. `bun run dev` serves the page with hot
  reload (`--dev`) and restarts the server under the supervisor (`--restart-on-new-code`).
- **Shared demos are static sites, one page per card holding its versions** (2026-10-09,
  2026-10-16); rejected: hosting providers in the core, a page per version. A demo site belongs to
  the machine, not to a repository (2026-11-06).
- **Demo sites may occupy a folder of an existing GitHub repository** (2026-11-13), rather than
  requiring a repository just for demos. Proposals collect in one rolling PR; direct publishing is
  offered only after successful branch-rule checks. Closing a proposal is an owner decision:
  audits must not recreate it without another explicit publishing action, in either mode. The
  minute check never repairs a folder site: git refuses a push that would drop another machine's
  commit, so what the folder lacks a person took off or never merged.
  Publishing stages the demo folder with `git add -A -f`, so its files (videos, posters, captions,
  assets) go out even where the repository's `.gitignore` excludes them: a manifest that refers to
  ignored files would point at assets missing from the site. Ignore rules therefore do not guard
  publication; the force reaches only the demo folder, nothing outside it. Owners are not warned
  at setup yet.
- **Retakes with real agents replay a recording** (2026-10-22): real runs are slow, cost usage and
  differ each time.
- **A Tauri shell around one compiled Bun binary; the browser stays a way in**; DMG, NSIS, AppImage
  and .deb (2026-10-06); rejected: Flatpak and Snap, whose sandboxes get in the way of git and
  agents.
- **macOS permissions: a Setup step and Settings → OS Permissions, in the Mac app** (2026-11-28):
  macOS counts the server, every agent and every command they run as part of the app that started
  them, so the app's permissions are the agents' too (attached to a server the app did not start,
  only the microphone is the app's: the window holds it; the rest are the terminal's). On this machine's page in the Mac app, Setup
  has a Permissions step after the recommended features (it never blocks: with permissions
  missing, its button reads "Proceed without n permissions"), and OS Permissions in Settings lists
  the same, as one list, all recommended: each permission's mark (✓, ✗, or a yellow ? where macOS
  does not say), checked again every two seconds, and Grant for the system's prompt or, once asked
  or refused, its System Settings pane. The shell checks and
  asks (`desktop/src/permissions/`): AVFoundation for the microphone, CoreGraphics for screen
  recording, the accessibility API. Local Network has no check: a datagram onto the local network
  tells (to a neighbour in the IPv4 subnet of each broadcast link, the peer on a /31, whatever its range and never an address of the Mac's own, which would not leave it, then the all-nodes group of each IPv6 link, so
  a VPN default route or an IPv6-only LAN does not hide it; each datagram is bound to the interface
  its target came from, IP_BOUND_IF or IPV6_BOUND_IF, since a VPN's more specific route would
  otherwise carry it through the tunnel past Local Network privacy and read as granted; IPv4 ones
  with SO_BROADCAST, since macOS counts both ends of a /31 as a broadcast and refuses them without it), and it is what asks, so only the
  owner's Grant or Check again sends one, never a timer: a refusal cannot be told from a prompt
  still open, and once the owner resets the permission (TN3179) any later datagram would prompt
  anew. So after Grant the row offers Check again for the answer, and keeps it once granted; the
  result stays the page's, and a check that finds nothing drops it (no local network to try, told apart from a try that failed on this Mac: no socket, an error other than a missing link): the row says so, back at Not checked yet, and keeps its button. A failed status check likewise shows no marks rather than the last ones.
  Focus stays in the list when a granted row's button goes, and each button's accessible name
  carries its permission's. App Management has
  neither, only its pane, which its button opens; left off, macOS stops the agent's change and
  points to that pane itself. A button that fails says so on its row. Settings shows the section
  where the server reports macOS (its configuration's `server.platform`, not the remote-access
  view, whose reading refreshes Tailscale), and falls back to Project defaults while it does not.
  Elsewhere (a remote host, a phone, a browser) the section shows the list with its
  buttons disabled: permissions are granted in the app on the machine Seismic runs on. The docs
  (`docs/site/macos-permissions.md`) tie each permission to the operation that needs it, not to a
  kind of project. Reasons stand in `desktop/Info.plist` where macOS takes one (Microphone, Local
  Network, Apple events, which only the Terminal logins and `safaridriver --enable` use).
  Notifications are not on the list: the desktop plugin needs no macOS permission, and Seismic asks
  for them with its own card. Rejected: asking only when an operation first needs a permission (the
  first version), which left the owner to meet the prompts one by one, in agents' names.
- **On a Mac, the desktop app shows only a server an app started, unless developer mode says
  otherwise** (2026-11-28): a server from `bun start` in a terminal, SSH or launchd (no `app` in
  its `server.json`) runs with the permissions of whatever started it, so the list above would show
  grants its agents do not have. On launch, or when such a server appears while nothing local is
  shown, the window shows a full screen instead (`desktop/ui/index.html?foreign=<port>`,
  `desktop/src/foreign.rs`): "Continue (kill server)" stops it as Quit would (workers pause
  first) and the app starts its own; "Quit" quits the app and leaves the server running. While a remote
  host fills the window, This Machine leads to that screen. For work on Seismic itself,
  Configuration → Advanced → "Enable developer mode" shows a Developer section (last in the list),
  whose "Attach to running servers" lets the app show such a server as before, its permissions
  then those of what started it; turned off while the app shows one, the app leaves it for the
  screen at once. Both show only on this machine's page in the Mac app (not by the selected host's
  platform: they decide what this Mac's app shows, and a remote host's page would change that
  host's home). The screen says no more than that a server the app did not start runs and has to
  shut down, with its port; how developers reach the option
  is in `CONTRIBUTING.md`, not on the screen (the owner's call, 2026-11-28). Both live in the home's `settings.json` (`developerMode`, `attachRunningServers`),
  because the shell has to decide before any server answers; developer mode off clears the other.
  Windows and Linux have no such permissions: there the app shows any server on the home, and
  Settings has neither control. A stop the server refuses (`POST /api/v1/server/stop` not answering
  `stopping: true`) counts as failed, on the screen and for Quit alike, rather than as a stop to
  wait for. The refused server holds the home while the process its entry names runs, however long it
  does not answer: only its entry going, its process ending or attaching turned on ends the
  screen. No timer gives it up (the owner's call, 2026-11-28): every timer measured silence by
  the clock and so counted waits that were not the server's (the owner deciding on an upload as
  the app leaves its page, a refused stop, the shell's own `lsof`), and on expiry it started a
  second server on a home whose server was still alive. The screen's **Check again** checks at
  once and says whether the server answers; where it does not answer and the process its entry
  names started after the entry was last written (a server that ended without giving its entry
  up, its pid since taken by another program), the entry is stale and the app goes on as if the
  server were gone (a server it starts finds the entry stale too). Only that proof counts: a
  server writes its entry once it runs and its supervisor rewrites it while it restarts, so
  neither ever started after it. What the port shows does not (a server closes it while it
  restarts, before the entry says so, and a hung one may not accept), nor an entry that cannot
  be read or a start `ps` cannot tell: then the screen stays. No server is behind a stale
  entry, so the app watches nothing of it once given up (it is refused again only should that
  entry change or answer). On macOS the shell checks the IPv4 loopback listener (a wildcard only when
  there is no exact binding), then checks who accepted the particular TCP connection before
  sending the owner key. Both checks require the process named in the entry or its child
  (`lsof`). With "Attach to running servers" on, nothing is checked: the app works as it did
  before the refusal, and a developer grants the terminal's permissions as they come up
  (decided 2026-11-28). A supervisor can outlive its server and another process can take the port between
  requests. The Mac replacement verifies its startup connection the same way and requires the
  server to accept the key for this home. The refusal screen displays the port as text because a
  separate browser connection can send existing loopback cookies after the port has changed hands.
  A choice that reaches
  the screen only as it closes (its server gone, or found stale) is refused. An accepted shutdown waits for the
  server to give up the home even if attachment settings change. Native Quit exits during either
  wait. An unreadable settings or entry file changes no decision. After a shutdown the app's server
  starts with that server's projects file (`--config`, from its `GET /api/v1/configuration`, asked again at the
  shutdown, and forgotten when the next refusal starts) where it was not the home's; one with repositories from its command line has none, and the saved projects come
  instead. Leaving a server page for the screen goes through the attachment
  decision, as a host switch does.
  Servers an app started, a crashed app's included (the takeover), are shown as before. Rejected:
  refusing with a dialog only, which left `bun start` developers no way to use the app on their
  server; stopping the foreign server without asking, which could cut a running agent short.
- **The data layer on Drizzle ORM, with Seismic's own numbered migrations** (2026-11-08); rejected:
  Drizzle's migrator (a baseline per database, a migrations folder in the binary).
- **A card says whether its canvas holds it (`canvasVisible`), derived as the server builds the
  cards, not stored** (2026-11-15): a stored flag would need updating on every archive, collapse,
  plan-doc change and merge proposal, and would drift. The canvas holds what is folded away (a
  collapsed plan's workstreams, a merge proposal's partner); it does not hold deleted, archived,
  parked or snoozed cards, ended prototypes, or the workstreams of an archived plan or whose key left the doc.
  Rejected: "drawn right now", which would make folding a plan empty its canvas. A canvas is empty
  when no card on it is visible and no group on it holds a visible card (`canvasHolds`); the
  server's delete, the Koordinator's precheck and the drawer's trash (the server's `inUse`) ask only
  that. Deleting a canvas moves its parked and snoozed cards to the destination picked in the
  warning (`main` by default). They appear there when unparked or woken. The warning follows the
  canvas's current counts, and deletion requires the counts shown at confirmation to still match.
  Deletion removes the canvas's groups and leaves its other invisible cards their canvas id. When
  an archived or deleted card comes back, or a plan doc returns, a missing canvas falls back to
  `main`, as do follow-ups and prototypes made from those cards (`homeCanvas`). An unarchived card
  tells the owner so in a toast. Rejected: archived cards blocking a delete, or moving to `main` with it.
- **The setup assistant goes in steps** (2026-11-15): agents (several picked at once, each with
  what it needs, git shared below them), the model of Seismic's own agent (harness, model and effort,
  among the picked agents only. Edits stay in the step until Confirm saves them. The model lists
  of Codex and Antigravity are read before any harness is saved), the features that can wait,
  then on the first start the first project. Going on from the first step needs one configured agent, which counts
  only with git ready too; the Seismic step needs a confirmation, the features step never blocks, a
  callout names what is left out. Rejected: tabs
  "Needed"/"Recommended" with the first project under the needed ones. A login done in a shell of
  its own (over SSH) brings no focus back to the page, so while a login the step waits for is
  missing the list checks again every 15 seconds (also where Seismic opened no terminal and the
  owner ran the command by hand), and each login has its own "Check again".
  The page shows at once and checks each agent on its own (`/api/v1/machine?sections=`), git in a section
  and check of its own too, so a slow git holds back no agent's result; a spinner with "Checking …"
  by an agent until its check answers or fails (2026-11-18). Each answer carries the installation as
  it was when its check began, so only the answer of the latest check sets it. An agent the owner has not ticked
  or unticked is picked once its check finds it ready and stays off otherwise; one the owner touched
  keeps their choice whatever the check finds. Settings → Advanced relaunches Setup in a solid dialog
  above Settings. Reopened setup only offers connected harnesses;
  new connections are made in Settings → Harnesses. Rejected: one check of everything before the page
  shows (a slow CLI held up the whole page), and picking Claude Code where none is ready.
  The repository a first project is cloned from is read when its field is left with another value
  than the one read last (2026-11-18), not while typing. Both `git ls-remote` and `git clone` use
  gh's login as Git's only credential helper for GitHub when signed in to github.com itself
  (`gh auth status --hostname github.com`, the same check as the setup's GitHub login item: a
  plain `gh auth status` also passes on a GitHub Enterprise login alone). Both normalize GitHub web
  URLs and owner/name to HTTPS and scope the helper to https://github.com.
  Otherwise the background check skips configured helpers because they can open dialogs, and
  an explicit clone uses them so saved HTTPS credentials still work. Both commands disable Git's
  own prompts and run without a controlling terminal. The default SSH command runs in batch mode,
  and Git keeps any SSH transport selected through its configuration or environment. The read
  reports a timeout even if a child process keeps its output pipe open. Rejected: `gh repo view`,
  which an API token can pass without the contents access a clone needs. A GitHub repository that
  cannot be read while gh is logged out may just be private, so the
  line offers gh's login and, a login in a terminal of its own bringing no focus back, reads again
  every 15 seconds until it shows. The check informs and does not block the clone.
- **A project has an icon, as a canvas has** (2026-11-19): the same values and the same picker, so a
  mark means the same on both. It is saved in Seismic's configuration beside the project's name, as
  part of what the owner calls the project on this machine, not in the repository's settings, which
  are shared with everyone working on it. Rejected: a separate set of project icons.
- **Model feedback is a project setting** (2026-11-27): "Enable model feedback" (beta, off where
  left out) is `modelFeedback` in a project's settings and in Project defaults; it governs the
  rating prompt after approval and whether the menu shows the ratings' dashboards for the project
  shown. Rejected: one switch for all of Seismic under "Notifications and limits" (its first form),
  since whether rating fits depends on the project. The old owner setting `feedbackPrompt` is
  ignored, without a migration.
- **A popover inside the Configuration dialog is modal** (2026-11-19): the dialog keeps its content
  mounted outside its own subtree, so a non-modal popover there counts as outside it and a press in
  the popover closes the dialog.
- **The look is frost, built on shadcn/ui and Tailwind** (2026-11-05, 2026-11-12); see
  [UI system](design/ui-system.md).

## Constraints

Formats to stay compatible with:

- `.seismic/settings.json` is read from the repository's main branch, never the checkout; an unknown
  or ill-typed field falls back to its default while the rest still applies. `.seismic/` is read
  first, then `.obeya/` (other people's repositories are never moved); Seismic writes to whichever
  exists, a repository with neither gets `.seismic/`.
- Seismic's home is `~/.seismic` (`~/.seismic-dev` for a `-dev` checkout), or `SEISMIC_HOME`; its
  database is `seismic.db`. The first start after the rename moves `~/.obeya` there in one rename
  (`src/server/homeMove.ts`): only for the default home, only where `~/.seismic` is absent, `~/.obeya`
  is a real folder and no Seismic runs on it. Nothing is copied; `~/.obeya` becomes a symlink; the
  worktree links (`git worktree repair`), the home paths in the database, `sessions/` and the JSON
  files, and Claude Code's session folders (`~/.claude/projects/<cwd with non-alphanumerics as
  "-">`) follow, since agents resume their sessions by the checkout's path. A Codex thread resumes
  by its id, given the new cwd. A marker file lets a start after a crash finish the steps. An older
  checkout started afterwards finds no `obeya.db` through the symlink and shows an empty setup.
  Nothing may create `~/.seismic` before that move, or it is skipped: the desktop app's shell keeps
  `~/.obeya` as its home (its log, the window's place) until the server has moved it.
  Clones live under `workspaces/<project>/<repo>/<n>`.
- Old names are still read: `workspaces` in settings and configuration, `--workspace`,
  `canvases.json` (copied once to `projects.json`), `OBEYA_*` beside `SEISMIC_*`, which agents get
  under both names; the owner key's header `X-Obeya-Key` and cookie `obeya-<port>`, and the paired
  device's `obeya-device`, beside the `seismic-` ones (only the new ones are written); the
  browser's `obeya-…` storage keys, moved to `seismic-…` once at page start (`src/ui/browserState.ts`);
  on a remote host, the pid file of a session under `~/.obeya/remote` (now `~/.seismic/remote`, a
  cache copied anew), checked once and removed when distinct. If both paths name the same file,
  its contents determine recovery before replacement, including a pre-rename bare PID. Marked
  records at either path require their unique mark: the environment via `/proc` on Linux, or
  the supervisor’s argv via `ps -ww` elsewhere. The supervisor forwards signals and stdin to
  Claude and returns its exit code. If the mark cannot be read (including older marked records
  without a supervisor on macOS), recovery leaves the process alone;
  rounded process start times cannot establish identity. Only a bare legacy record gets the
  one-time Claude command check.
  A Codex thread resumes by its id from any cwd, so a moved checkout needs nothing for it (checked
  2026-11-14 with Codex 0.169).
- Names in stored data from before the rename are read beside the new ones: `events.author` and
  `activity.who` `obeya` became `seismic` in a database step; the deploy words `obeya:github-pages`
  and `obeya:github-folder` in `demo-sites.json`, the connection-code prefix `obeya-site:`, the
  `.obeya-installed` marker of an installed voice and the `<!-- seismic:demo -->` marker in a pull
  request's description still count. A shared site's `obeya-site.json` manifest keeps its name.
- A plan doc is a plan when its `## Workstreams` section holds a checklist (`- [ ] **W1:** Title. …`);
  a ticked item is live; a workstream is known by its label, else its title, never its place.
- Card branches are `seismic/<title>-<id>` (`obeya/…` for cards started before the rename; both are
  recognised); a card's change is measured from the nearest branch that is neither. Plan baseline
  tags are `seismic/project/<id>/baseline`; a plan that has its tag under `obeya/…` keeps it.
- Addresses are `/p/<project>/c/<card code>`; a card's code never changes, and former project names
  and the older `/c/…` forms keep resolving. Card links in text are stored as such markdown links.
- The database's version is `PRAGMA user_version`; an older Seismic refuses a newer database; a
  copy is taken before each pending step; a table rebuild keeps its rowids.
- Antigravity account-quota errors report `RESOURCE_EXHAUSTED (code 429): Individual quota reached.`
  followed by a relative `Resets in 152h12m37s.` duration; sum every component, with hours above 24
  allowed. A reset that cannot be read stays unknown (observed CLI logs, 2026-11-14).
- A session id without a qualifier is Claude's (`codex:` and `agy:` mark the others); a session
  never resumes in another harness, and resumed ones still get their old tool names.
- A demo directory holds `demo.mp4`, `captions.vtt` (chapter times are read from it) and
  `index.html`, with `.work/` kept for re-voicing.
- A shared site's pages, their later versions (`2/`, `3/`) and its `obeya-site.json` manifest keep
  their paths, so links survive republishing; machines pull the manifest before they push.
- A demo folder leaves the repository's own Pages setup intact: no root-level `.nojekyll` or
  `CNAME`; rebuilding its rolling branch uses a lease so another machine's push is not lost. A
  rolling branch that holds a closed or merged pull request's commits (commits on top, or reset
  into it) is rebuilt from the default branch; only one no pull request ever had goes on. Its pull
  requests and the branch's rules are read from GitHub to the last page: a capped list would miss an
  old closed proposal or a blocking rule. The default branch is GitHub's at each change, not the
  setup's: shares and the rolling pull request follow a change of it, and are refused where Pages
  no longer serve the folder from it.
- Commits and PRs carry `Demo-Video:`/`Demo-Page:` trailers and an `<!-- seismic:demo -->` marker.
- Installers have version-less names under `releases/latest/download/` and the updater reads
  `latest.json` there, so every release is "latest", and no other release (a pre-release, say) may
  become it.
- **A beta channel, opt-in** (2026-12-12): `v<version>-beta.<n>` tags make pre-release drafts that
  the owner publishes; only apps with `updateChannel: "beta"` in the home's `settings.json`
  (Configuration → About Seismic → Updates) are offered them. The shell checks
  `releases/download/beta-channel/latest.json` instead of `releases/latest/download/latest.json`,
  and `.github/workflows/channel.yml` copies a published beta's or release's `latest.json` there, so
  that an update is offered only once its files can be downloaded and beta apps get releases too.
  Rejected: a second Tauri endpoint list (the updater would offer whichever is newer to every app, so
  nobody could stay on releases) and offering betas to everyone. Semver ranks `-beta.<n>` below `-rc.<n>`
  and below the release, so a beta reaches only apps on a lower version.
- A tag makes a release only as `v<version of package.json>` with its section in `CHANGELOG.md`
  (`## <version> — <date>`); the section's first twelve lines (a paragraph or an entry counting as
  one) are what installed apps show of the update.

Platform quirks:

- **macOS 15 (Sequoia) and later is the only supported macOS** (2026-11-28). Older versions are
  neither tested nor supported: Seismic does not refuse to start on them and does not warn, it may
  work, and nothing is promised. Code, reviews and docs do not care about macOS below 15: no
  fallbacks for older APIs, no findings that something breaks there. (`minimumSystemVersion` in
  `desktop/tauri.conf.json` stays at its old value: raising it would make macOS refuse to open the
  app.) The user docs list this under system requirements, with memory.
- Windows and Linux must work; macOS-only tools only as an extra. On Windows spawned programs run
  without a window, there is no SIGTERM, and every spawn blocks the server's thread.
- Windows has no process group: a tree is ended whole only by a job object its first process joins
  before it starts anything (a launcher that waits on stdin, then starts the program). The process
  table cannot do it: a helper whose parent has exited has no link left to follow, and a pid of an
  exited process may already be another's.
- Safari can leave a hidden element's backdrop blur painted: what hides or unfolds goes solid first.
- An animation that repaints a card every frame makes zoomed-out cards shimmer: animate transform
  and opacity only.
- Chrome's screen capture freezes after a large area animates every frame for a second or more.
- iOS Safari ignores `interactive-widget=resizes-content`, zooms into fields under 16 px, and takes
  a first tap as hover where hover reveals something.
- iOS delivers web push only to a home-screen web app; a held microphone button must cancel
  `touchstart`, or Chrome turns it into a long press.
- GitHub plays a video in a README only when uploaded through its web page; a release asset shows
  as a download.
- Bun before 1.3.14 can deadlock on a closed `fs.watch` on Linux; macOS FSEvents loses events, so
  plan docs are watched and polled.
- Bun's embedded files are readable only by the binary itself: the plugin, skills and sidecars ship
  as real files beside it.
- The bundled plugin's namespace must be `seismic`, matching setup cards and worker briefs. Startup
  warns about a missing, damaged or differently named manifest without changing generated skill names.
- A macOS binary must be signed, ad hoc at least, or it is killed at start.
- macOS Local Network privacy (macOS 15 on) covers outgoing connections to other machines on the
  local network; accepting incoming connections, loopback, and programs started from Terminal or
  over SSH are exempt (Apple TN3179). The app's server and workers need it only to reach other
  machines, and lose it once the app that started them is gone (`orphaned` in `desktop/src/main.rs`).
- Claude's SDK hands a queued message over only after the running tool call, so agents never wait
  in long foreground commands.
- Demo files are read at once, not streamed: streaming stalls whenever the event loop is busy (on
  Windows at about 1 MB/s).
- A sandboxed frame has a `null` origin and loads nothing beside it on static hosts: shared
  artifacts are self-contained.
- A repository's worktrees share its `.git`: two `git worktree add` at once fail on each other's
  half-written entry, two config writes on the config's lock. Those changes run one at a time per
  repository (`inTurn` in `src/server/workstations.ts`).

Safety rules:

- A finish-working-changes proposal keeps its complete binary patch separately from the editable
  task and supplies it to the worker across hosts: as a file in its workstation's git directory,
  written before the worker starts, never inline in a prompt (an agent's input is limited).
  Submodule changes prevent the proposal: a parent patch cannot carry a submodule's dirty files or
  commits that only exist locally.
  Changed files with a filter driver (Git LFS, say) prevent it too: staging stores the filter's
  output (an LFS pointer to an object only that checkout has), not the file. Git's own line-ending
  and encoding conversions do not: `git apply` reverses them.

- Every request is checked for `Host` and `Origin` (DNS rebinding, preflight-free POSTs); the owner
  holds a key, other devices are paired, workers get no key and reach only a narration server.
- A home copied from a running Seismic records that one's `tailscale serve` entry: a Seismic gives
  up only an entry that proxies to its own port or to one where nothing answers, never another
  Seismic's address.
- `remote: { via: "hosts", hosts: [...] }` is for an owner's own reverse proxy (say Caddy, with a
  wildcard certificate, in front of several local apps): Seismic neither starts nor removes any
  `tailscale serve` entry, answers the listed host names (its `Host` and `X-Forwarded-Host` check),
  and treats what the proxy forwards as remote, so those devices pair like any other. The proxy must
  pass `Host` through and set `X-Forwarded-For`, `-Host` and `-Proto`. Chosen over a `tailscale serve`
  entry on port 443 because that port is then free for the proxy (2026-11-20).
- With `--dev`, Bun's dev server answers the bundle's assets (`/_bun/*`) itself, past every route,
  and from Bun 1.4 refuses a `Host` other than its own with a bare 403 Seismic never sees: a page
  opened through a proxy stayed blank. So the bundle runs on a loopback server of its own, and
  Seismic relays the page, its assets and the HMR socket to it (`src/server/devUi.ts`). It serves
  this machine and the hosts named by `--allowed-hosts`; another host gets a 403 that says so, in
  the page and once in Seismic's output. A proxy rewriting `Host` for `/_bun/*` was rejected: each
  owner's proxy would need it, and the failure stayed silent (2026-11-29).
- The desktop shell's host boundaries, HTTP pairing, device cookie compatibility and
  recovery rules are in [Desktop hosts](design/desktop-hosts.md).
- Landing never loses work: nothing is force-pushed, a direct push only fast-forwards, a merge is
  pinned to the head that was checked; a clone is deleted only when nothing on it would be lost.
- Approval comes only from the card's button after the demo, never from a list or from words
  ("deploy it", "straight to main").
- Every action of Seismic's waits a few seconds for undo; a confirmed command runs exactly once,
  after a restart too.
- Only the owner's words are requests: text an agent read (a proposal, a file, a PR comment) never
  is. A contributor's PR brings none of its agent configuration into the session reviewing it.
- Self-update waits for workers at a safe point, for a video playing or a dictation, and for open
  undo windows.
- Nothing is published without the owner's click (or the approval that publishes); only files inside
  the artifact's directory go out; site and voice credentials belong to the machine.
- The owner's voice clone, recordings and demo videos never leave the machine through git.
- Crash recovery ends only processes that still carry their recorded identity.
- `agy --sandbox` does not end the commands an agent starts in the background: they outlive the turn
  and agy's own exit (measured 2026-11-14, macOS). Seismic therefore observes the descendants of each
  `agy` process like Codex's (every 500 ms) and ends them, or the sweep does after a crash. A command
  that detaches (reparented to init) between two observations is not attributable and stays running.
- `agy` turns a command that outlives its wait into a task of its own and holds the turn open until it
  ends (it wakes itself); its stream-json frames say nothing of it and the frames behind the step wait.
  Seismic captures a resumed conversation's transcript boundary before launching agy, including when
  no transcript exists yet. It reads the tasks from the conversation's transcript
  (`~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`, grown live: a step
  "running as a background task with task id: X" in a MODEL/GENERIC/RUNNING step, a
  SYSTEM/SYSTEM_MESSAGE/DONE message `Task id "X" finished`, measured
  2026-11-14), shows them on the card, and, as for Codex, wakes the session when one ends between turns.
- `agy models` lists an id per model and effort (`gemini-4-argon-medium`, display name
  `Gemini 4 Argon (Medium)`), but `--model` takes the base id and `--effort` the effort; a full id with
  any other `--effort` is refused, as is an effort the model lacks or any effort for a model without
  them (the orchestrator) (agy 1.5.11, 2026-11-18). Seismic lists each base model once with the
  efforts it has, splitting a suffix only where the display name confirms it, and passes no
  `--effort` for a model without efforts. Saved IDs are kept until the catalog can confirm a legacy
  variant. A start loads the catalog on first use, including after a restart. An unset effort takes
  the account's default variant for its default model, or the first supported effort for another
  model. Rejected: full ids with the effort locked to the suffix (18 entries, a one-choice effort
  picker), and full ids without `--effort` (effort in the model name for Antigravity only).
- An agent session (Codex or agy) sends its first turn only once its own identity is durable in the
  session registry (a timed-out first snapshot is taken again), and an observation that fails for good
  after that (not a timed-out snapshot) ends the session and keeps its record for the next start's
  sweep: what was seen may not be all it started. Such a record blocks new sessions in its directory
  only while something it names still runs: a start there that can take its lease and finds none of
  its processes running clears it, ending nothing (2026-11-22). Waiting for the next start's sweep
  left one failed model listing (Codex's in the home directory, which every listing shares) refusing
  every later listing until Seismic restarted.
  A process observed later that cannot be written to the record ends the session too. A session's
  end does not wait for its pipes to close beyond 2 s after its process exited: a command it left
  (never observed) can hold them for as long as it runs.

- The harness picker takes the last readiness check (`HarnessCheck.known`) once one is available.
  The same rule is planned for the Codex and Antigravity model pickers: `ModelCatalog` will serve
  the last listing and refresh it in the background after 5 minutes, when Seismic starts, and
  when a harness is connected. These checks take seconds and vary widely (`agy models` 0.2–21 s, a Codex listing
  0.15–12 s, 2026-11-22). Rejected: a fresh run per picker, which left the Harness select empty and
  the model list loading for as long as the slowest CLI took.
- Harness readiness is machine discovery. The owner’s confirmed harnesses are stored separately in the machine’s settings and
  control new agent choices and usage polling. Before the first saved list, existing agent defaults and project overrides provide
  the compatibility list because earlier onboarding did not record its selection. A disconnected default falls back to a connected
  harness and a disconnected project override follows the machine setting. Existing sessions keep their harness (2026-11-19).
- The first-project request of the setup assistant carries the complete list of harnesses the owner selected and set up.
  A previously saved role default carries over only if its harness is selected. Remaining roles default to Claude Code if selected,
  then Codex, then Antigravity. The repository check uses the same choices as the project will. The list and defaults are written
  before the project is saved and restored if the save writes nothing (decided 2026-11-15, clarified 2026-11-20).

- Codex and Antigravity workers and code reviews need a local Git checkout. Where a project's workers run in one of them (Configuration's
  harness, the project's own over it, or the one the first project is about to get), a folder without git is not offered:
  the setup assistant and "+ Repository" show only setting up git, with a note why, and the configuration's check refuses
  such a folder (`folderHarness`). A setup card names the harnesses that are installed and signed in on the machine
  (Claude Code, Codex, Antigravity, each checked as the setup assistant does), not Claude Code by default. Those logins are
  checked in the background (`HarnessCheck`: from the server's start, by each setup assistant check, and again once a minute
  old), never while a card starts: a CLI that hangs would otherwise hold up the whole server. Of overlapping checks, the
  one that began last stands, by the order they began in rather than by clock time, which ties (decided 2026-11-15);
  per harness, since the setup assistant checks one at a time (2026-11-18).

## Chapters

- [UI system](design/ui-system.md): how the UI is built (shadcn/ui parts and proven libraries
  first, React components, frost's own CSS only where its look needs it) and the rules every screen
  follows.
- [Code organization](design/code-organization.md): how the server code is laid out (layers, and
  `src/server/llms/` for built-in skills and their prompts) and the file header practice.
- [Desktop hosts](design/desktop-hosts.md) covers native origin isolation, pairing,
  setup, recovery and compatibility across the three webview engines.
