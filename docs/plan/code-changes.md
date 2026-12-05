# Code changes, their reviews, and the card's assignee

## Goal

A card's work in a repository becomes a record of its own, the **code change**: its branch, the commits
it runs between, how it went out. Code reviews, their runs and their items hang on the code change, in
tables, instead of a JSON blob on the card. The reviewer is **assigned to the card** the way the worker
is, and runs on the same machinery, so `CodeReviews` stops keeping its own copy of what the card
already says (which handover is reviewed, whether the card waits, which run is at work).

Behaviour the owner sees stays the same: the same review flow, the same card, the same `CodeReview`
shape in the UI. When the plan is done, its decisions go into `docs/design.md` (next to "Code reviews
are a project setting") and into `docs/design/code-organization.md`, and this doc goes.

## Today

Checked in the code on 2026-12-05.

- **Review state is spread over three tables** (`schemas/cards/reviews.ts`). `card_review_items`
  (`card_id`, `number`) holds the items; `underReview`, `fixing` and the rest are values of its
  `status`. `card_review_item_events` is each item's log, with `handover` (an event id) and `run` (the
  review run's start time, used as its id). `card_reviews` is one row per card with three JSON columns:
  `pr`, `contribution` and `code_review`.
- **`code_review` (`StoredCodeReview`, `board.ts`) mixes three things**: the card's mode and latest
  handover; the latest run (`head`, state, error, `limited`, agent, setting, session, `scope`); and
  bookkeeping that exists only because a review starts after an async `git rev-parse` (`pending`,
  `pendingId`, `pendingStart`). Earlier runs leave only a count, `runs`.
- **Every item write rewrites the list.** `Reviews.set` deletes and reinserts all items and events of
  the card.
- **The diff is never stored.** `workstations.diff()` reads the worktree against its base;
  `landedDiff()` reads `cards.shipped` (`base`, `commit`). The branch is `cards.branch`.
- **`CodeReviews` (`workerSupervisor/codeReview.ts`) runs its agents beside the worker's machinery**:
  its own `running` map, `paused` set, restart notice (`tell`, `pause`, `resume`) and usage-limit
  handling, where the worker has `live`, restart notices and the limit callout in `WorkerSupervisor`.
  Much of what it checks is the card's state again (`waits()`, the latest handover).
- **Sessions are recorded per card** in `agent_runs` (`card_id`, `session_id`, harness, model, effort),
  without a role; the worker's current session is `cards.session_id`, the reviewer's is inside the
  `code_review` blob.
- **A card can go out in several repositories** (`pr_opened` for each PR), but its review, branch and
  landing are one per card.

## Shape

### Tables

```
code_changes        id, card_id → cards, repo, branch, base_commit, head_commit,
                    state (open | inPr | landed | discarded), landed_commit, created_at
reviews             id, code_change_id → code_changes, handover_event_id, head_commit,
                    agent_run → agent_runs, mode (auto | manual), state (running | done | failed),
                    error, limited, started_at, finished_at
review_items        (code_change_id, number) PK, title, text, severity, file, line, security,
                    bundle, status, follow_up, context
review_item_events  (code_change_id, number, position) PK, at, who, from, to, note,
                    handover_event_id, review_id → reviews
agent_runs          + role (worker | review | …)
cards               + assignee (worker | reviewer | null)
```

- **A card has code changes, one per repository it changes** (owner's direction, 2026-12-05). Today
  that is one in practice; the shape takes the several-PR case without another migration.
- **Commits, not patches.** A code change stores `base_commit`, `head_commit` and `landed_commit`;
  git produces the diff from them, and branches are kept when worktrees go (`docs/design.md`, "A
  worktree given back clean is removed, its branch kept"). A stored patch would copy what git holds
  and could disagree with it.
- **A review is a row per run.** What `StoredCodeReview.review` holds becomes its columns; `runs` is a
  count of rows; `scope` is the `underReview` events written when the run starts; the agent, setting
  and session are its `agent_runs` row. `pending`, `pendingId` and `pendingStart` go (see Assignee).
- **Items are numbered per code change.** With one code change per card the UI shows the same
  numbers; with several, an item names its repository beside its number.
- **Joins stay flat.** The board reads cards in batches: one query per table with
  `WHERE code_change_id IN (…)`, assembled in maps the way `asReview` does today, never a query per
  card. Indexes on `code_changes.card_id`, `reviews.code_change_id` and
  `review_item_events.code_change_id`.
- **Repositories from the start** (`code-organization.md`, Repository Layer): `CodeChangeRepository`,
  `ReviewRepository` (reviews, items and their events), on the shared `DatabaseProvider`. Nothing new
  goes into `Store`. Items are written one at a time, not as a replaced list.
- **The UI reads the same `CodeReview` shape.** `shownCodeReview` builds it from the new records;
  routes and UI do not change in this plan.

### Assignee

- **A card's assignee is the agent working on it: the worker or the reviewer** (owner's direction,
  2026-12-05). Each role keeps its own session in `agent_runs`; the worker's survives while the
  reviewer works, since "Fix it" goes back to it.
- **Seismic assigns the reviewer at the handover**, in `ready_for_review`, by the project's "Code
  reviews" setting, as `reviewModeOf` decides today. Decided without the owner (they can overrule):
  neither the worker (it could skip its own review) nor the Koordinator (a fixed rule gains nothing
  from a model, and costs a session) decides it.
- **The assignment is synchronous; the run reads its head.** Assigning writes the `reviews` row and
  the card's assignee in one transaction; the run reads `HEAD` when it starts and records it. The
  `pending*` fields existed for the gap between the two, which is gone.
- **What `CodeReviews` derives instead of storing**: the reviewed handover is the card's latest
  `review` event; whether the work still waits is the card's state; whether a review is at work is
  the assignee and its run's state.
- **The reviewer runs on the worker's machinery**: the live-session map, restart notices and resume,
  the usage-limit callout ("Try again", "Select new agent", "Skip review"). `CodeReviews` keeps the
  decisions on items (`decide`, `resubmit`, `dispute`, `ignore`, `reopen`, `linkTask`) and moves with
  W4 of `docs/plan/server-layers.md` into `services/agents/`.
- **Approval does not wait for the reviewer.** "Never blocking approval" (`docs/design.md`,
  2026-11-05, 2026-11-20) stands: approving ends the reviewer's assignment, its run stops, its items
  stay.

## Workstreams

Each lands on its own with `bun test --parallel` and `bun run typecheck` green, and keeps behaviour
the same. W1 carries the migration risk; W3 and W4 touch the most code and run alongside W4 of
`docs/plan/server-layers.md`, so whichever lands second moves the other's code.

- [ ] **W1: Tables and migration.** Add `code_changes`, `reviews`, `review_items` and
  `review_item_events` with their repositories, and `agent_runs.role` (existing rows `worker`, the
  reviewer's session from `code_review.review.session` and `.agent` as `review`; `AgentRuns.of`, which
  shows the card's worker sessions, reads only `worker` rows). The migration makes a code change
  for every card with a `code_review` or items, from `cards.repo`, `cards.branch` and
  `cards.shipped`; one `reviews` row from the stored latest run; items and events copied over. Events
  whose `run` matches that run get its `review_id`; older runs have no row, and their events keep a
  null `review_id`. `card_reviews.code_review` and the old item tables go; `pr` and `contribution`
  stay. Data export lists the new tables. A card without a code change gets one at its first handover
  with work in a git repository.
- [ ] **W2: `CodeReviews` on the repositories.** It reads and writes through `ReviewRepository`;
  `StoredCodeReview` and `Reviews.set` go; the handover and the card's waiting are read from the card,
  not stored; item changes are single-row writes. `shownCodeReview` builds the same `CodeReview`.
- [ ] **W3: The card's assignee.** Add `cards.assignee`. `ready_for_review` assigns the reviewer
  synchronously where the project reviews the work; the reviewer's `review` call, a failed run and
  approval end the assignment. The `pending*` fields and the `rev-parse` before a start go.
- [ ] **W4: The reviewer on the worker's machinery.** Restart pause and resume, the usage-limit
  callout and the live-session map serve the reviewer as they serve the worker; `running`, `paused`,
  `tell`, `pause`, `resume` and `interrupted()` leave `CodeReviews`.
- [ ] **W5: The code change owns the branch.** A code change is made when the worker first gets a
  branch; `cards.branch` and `cards.shipped` move into it, and the diff readers (`diff`, `landedDiff`,
  `versionsOf`) read the code change's commits. Landing sets its `state` and `landed_commit`. Last
  step: the decisions into `docs/design.md` and `code-organization.md`, and this plan doc goes.

## Boundaries

- **Contribution reviews stay as they are.** A review card's findings (`card_reviews.contribution`)
  are review items in all but name, and its PR is a code change. Bringing them onto these tables is a
  plan of its own, once this one has landed.
- **PR watching stays on the card** (`card_reviews.pr`). Moving it to the code change comes with the
  several-PR case, not before.
- **Folder projects** (no git) have no code changes and no code review, as today.
- **No UI or URL changes**: the routes under `/api/v1/cards/:cardId/` keep their shape.
