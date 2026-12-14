# Release manager: an agent that lands approved cards

## Goal

A new agent role, the **release manager**, takes over a card once the owner approves it and gets its
work out: onto `main` in a project that lands on main, or as a pull request in a project that lands
through PRs, which it then sees through to the merge. It never edits code or commits. When code has
to change (a merge conflict, a failed check, a review comment) it starts a fix worker, and takes over
again once that worker has committed. Everything it does is allowed after approval on every harness
and model, because each git and forge action is a Seismic tool carried out by the server. Its model
is set in Settings → Agents like the other roles, with **Same as worker** as the default.

## Today

- **Landing on main** is deterministic code with no agent: `land()`/`landNow()` in
  `src/server/workerSupervisor/workerSupervisor.ts` call `Workstations.landOnMain` / `pushToMain`
  (`src/server/workstations.ts`), which rebase, fast-forward and push, serialized per repository by
  `LandingQueue` (`src/server/landingQueue.ts`). On a conflict (`landConflict`) the card's own worker
  is resumed with the approval kept; it resolves the conflict and hands over, and Seismic lands
  without asking the owner again.
- **PR projects**: the worker prompt (`src/server/llms/agents/worker/systemPrompt.ts`) says "Do not
  push, do not open pull requests". On approval, `approve` in `workerSupervisor.ts` tells the card's
  own worker "from now on you may push this branch"; it opens the PR itself and reports it with
  `pr_opened`. `src/server/prWatcher.ts` then passes it review comments, failed checks and conflicts
  until Seismic merges the PR (`forge.merge`, when `autoMerge` is on). The push rule lives only in the
  prompt.
- **Permissions**: workers run in the owner's permission mode (`auto` by default,
  `src/server/llms/agents/permission.ts`). Claude's auto-mode classifier may still refuse a push or a
  force push, Codex's sandbox and approvals apply, agy runs with `--dangerously-skip-permissions`:
  whether a push goes through after approval depends on the harness. All three already let Seismic's
  own MCP tools through without asking (`ownToolAllowed` in `src/server/llms/harnesses/claude.ts`).
- **Roles**: `AGENT_ROLES` and `AGENT_DEFAULTS` (`src/core/types.ts`) hold `koordinator, worker,
  explorer, chores, review`, each with a harness/model/effort in Settings → Agents, resolved by
  `projectAgentSetting`. No role can say "same as another role".
- **Forge**: `src/server/forge.ts` acts server-side already: `open`, `status`, `comment`, `setBody`,
  and `merge` pinned to a head.
- `docs/design.md` (Safety): "Landing never loses work: nothing is force-pushed, a direct push only
  fast-forwards, a merge is pinned to the head that was checked."

## Vocabulary

| Name | What it is |
|---|---|
| **Release manager** | The agent role that takes an approved card out; no shell, no edits, acts only through Seismic tools |
| **Fix worker** | A worker the release manager starts to change code after approval: no demo, no owner review |
| **Same as worker** | The release role's default: the harness/model/effort the card's worker actually ran with |

## Decisions

- **Powers: Seismic tools only** (owner, 2026-12-13). The release manager has no Edit or Write and
  no shell that can change anything: reading files and Seismic's own tools are all it has. Every git and forge
  action is a Seismic MCP tool the server carries out, with its safety rule in code, so "allowed after
  approval" and "never edits or commits" hold on every harness by construction. Rejected: giving it a
  shell and relying on each harness's permissions, which differ (see Today).
- **Its own permission profile, not `readOnly`.** The existing read-only profile is made for code
  reviews and is not tight enough: on agy it allows `command(git)` (`READ_ONLY_PERMISSIONS` in
  `src/server/llms/harnesses/agy.ts`), so `git push` or `git reset` would bypass the server's checks.
  The release manager gets a profile of its own in `src/server/llms/agents/permission.ts` that every
  harness maps to its tightest setting: Claude's read tools plus Seismic's tools, agy's `read_file`
  plus Seismic's MCP server with no `command(...)` entry, Codex's `read-only` sandbox (its shell can
  neither write, `.git` included, nor reach the network) with approvals that never escalate. Each harness has a test of the arguments and settings it actually passes for
  that profile, so a later change to the review profile cannot open it.
- **Tools** (final names are the implementer's):
  - `land_on_main`: the existing `landOnMain`/`pushToMain` through the landing queue. Main projects
    only.
  - `rebase_on_main`: only when it applies cleanly; on a conflict the rebase is aborted and the tool
    says so.
  - `push_branch`: the card's own branch only; `force` means `--force-with-lease`.
  - `open_pr`: wraps `forge.open` for the card's branch.
  - `comment_pr`: a top-level comment (`forge.comment`), also how a new review is requested: a
    comment that mentions an account counts as a request, as `prWatcher` reads it today.
  - `reply_thread` and `resolve_thread`: answer an inline review comment in its own thread and resolve
    the thread. Both are new on `Forge` (GitHub's GraphQL review-thread reply and resolve, and
    Forgejo's equivalent), because `waitsOf` keeps a PR from merging while a reviewer's inline thread
    is unresolved, and `forge.comment` can neither reply in a thread nor resolve it.
  - `request_fix`: starts a fix worker with a task.
  - `ask` / owner hand-off: for what only the owner can decide.
- **The merge stays a server decision.** The release manager has no merge tool. `prWatcher` keeps
  merging exactly as today: only when `waitsOf` finds nothing in the way (checks, threads, requested
  changes, a stale review, an unanswered request, behind or conflicting), the review confidence is at
  least `MIN_CONFIDENCE`, `autoMerge` is not off, and pinned to the head it checked. A head pin alone
  would not catch a failed check, a withdrawn review or a low-confidence hold on the same head, so the
  agent never gets to judge eligibility. Rejected: a `merge_pr` tool that re-runs those gates, which
  duplicates them in a second place that can drift.
- **PR scope** (owner, 2026-12-13): the release manager owns the PR from opening to merge, review
  comments and failed checks included. `prWatcher` events go to it instead of the card's worker. It
  answers reviewers on the PR where no code change is needed; a comment that questions a decision, or
  a conflict that needs a product call, goes to the owner, as today.
- **Force push**: only with `--force-with-lease`, only the card's own branch, only in PR projects;
  never `main`, never another branch. The `docs/design.md` rule becomes "nothing shared is
  force-pushed; a card's own PR branch only with a lease".
- **Main projects**: no path of its own to `main`. It lands through the existing landing code and its
  queue, so concurrent landings stay serialized.
- **Model setting**: a role `release` in `AGENT_ROLES`, defaulting to **Same as worker** beside the
  fixed harness/model choices. It resolves to the setting the card's worker actually ran with,
  including a model chosen at start ([Choosing an agent for a task](agent-choice.md), W1); without
  one, the project's worker setting.
- **Fix worker**: resumes the card's own worker session where it still exists (it knows the change),
  else starts fresh on the card's branch and workstation. It gets the release manager's task (the
  conflict, the failed check, the review comment) with the approval kept, and has no demo and no owner
  review. It hands back with the handover tool it already has, `ready_for_review`: while the card is
  in its fix phase, the server takes that handover as "fix committed" (no demo asked, the checks
  must pass) and hands the card back to the release manager. A fix that would change what the owner
  approved is the owner's call (ask), as today.
- **No tool appears in a resumed session.** Codex advertises a session's tools only when its thread
  starts (`dynamicTools` on `thread/start`, none on `thread/resume`), so a tool added later never
  reaches a resumed Codex session. That is why the fix handover reuses `ready_for_review` instead of a
  new tool. The same holds for every resumed session in this plan: a tool the worker loses (the PR
  tools in W3) answers with a refusal that names what to do instead, and a release manager whose tool
  set changed since its session started (W2 → W3) starts a fresh session with a briefing instead of
  resuming.

## Flow

1. The owner approves. The card's worker session ends as after a landing today, and Seismic starts
   the release manager on the card's branch and workstation. The card shows it as the active agent,
   with a status line.
2. **Main project**: `land_on_main`. Once it lands, the card goes live with the same messages and
   side effects as `landNow` today (plan docs landed, restarts, the demo page).
3. **PR project**: `rebase_on_main` if needed, `push_branch`, `open_pr` (title and body from the card,
   the handover summary and the demo page link, written for readers who have not seen Seismic). Then
   it waits for `prWatcher` events:
   - review comments: it answers each inline comment in its thread (`reply_thread`) and resolves it
     (`resolve_thread`), or calls `request_fix` first and answers once the fix is pushed;
   - failed checks: `request_fix`;
   - a conflict with main: `rebase_on_main`, or `request_fix` when the rebase conflicts, then
     `push_branch` with a lease;
   - behind main, where the repository merges only up-to-date branches: `rebase_on_main` and
     `push_branch` with a lease;
   - a stale review (commits the reviewers have not seen): asks for a new review with `comment_pr`.
   Merging stays with `prWatcher` and its gates, as today; once it merges, the card goes live.
4. **Fix needed**: `request_fix` → the fix worker commits → its `ready_for_review` in the fix phase →
   the release manager resumes at step 2 or 3.
5. **Owner needed** (a push refused by branch protection, a product call, a refused merge): the card
   waits for the owner with the reason, as `landNow` already does for problems a worker cannot fix.

## Workstreams

- [ ] **W1:** Role and setting. Add `release` to `AGENT_ROLES` and `AGENT_DEFAULTS` with **Same as worker** as its default value, stored so that older settings files without it keep loading. Resolve it in `projectAgentSetting` against the card's pinned worker setting (a model chosen at start included), else the project's worker setting; a fixed harness/model/effort choice works as for the other roles. Add the Settings → Agents row "Release manager" with the hint "Lands approved work or opens its PR. Never edits code." on desktop and phone (strings in `src/ui/strings.ts`, `docs/design/ui-system.md` followed), and describe the role on the agents settings page in `docs/site/`. Test the resolution with and without a pinned worker setting. Nothing runs as this role yet; W2 is its first user. Small.
- [ ] **W2:** Release manager and landing on main. `ReleaseManagerAgent` in `src/server/llms/agents/release/`: prompt, briefing (card, handover summary, demo page, land mode), its Seismic tools, and the release permission profile in `permission.ts` mapped on every harness (Claude: read tools and Seismic's tools; agy: `read_file` and Seismic's MCP server, no `command(...)`; Codex: `read-only` sandbox, no escalation), with a test per harness of the flags and settings it actually passes, so that a git mutation can only go through the server's card and approval checks. The git tools in `workstations.ts`: `land_on_main` through the existing `landOnMain`/`pushToMain` and `LandingQueue`, `rebase_on_main` that aborts on a conflict. Rewire `approve`/`land` in `workerSupervisor.ts` so approval in a main project ends the worker session and starts the release manager, which the card shows as its active agent with a status line; landing keeps `landNow`'s messages and side effects. `request_fix` starts the fix worker (resumed session where it exists, else fresh on the card's branch and workstation) with the approval kept; in the card's fix phase the worker's own `ready_for_review` hands back to the release manager once the fix is committed and the checks pass, with no demo asked (no new worker tool, since a resumed Codex thread keeps the tools it started with); the conflict path that resumes the card's worker today moves onto it. Owner hand-off for what the release manager cannot settle. PR projects keep today's worker-driven flow until W3. Update the Safety rule in `docs/design.md` and add the release manager to its Agents concept. Test against the fake runtime and `gitRepo`: a clean landing, a conflict fixed by the fix worker and then landed, two cards landing at once staying serialized, a refused push going to the owner, a fix handed back from a resumed Codex session, and that the release manager can neither write a file nor run a git command that changes anything on any harness. The largest piece.
- [ ] **W3:** PR lifecycle. `push_branch` (own branch only, `--force-with-lease` when forced, refused on `main` and any other branch), `open_pr` and `comment_pr` over `src/server/forge.ts`, and `reply_thread`/`resolve_thread` over two new `Forge` methods (reply in an inline review thread, resolve it) on GitHub and Forgejo. No merge tool: `prWatcher` keeps merging with all its gates (`waitsOf`, `MIN_CONFIDENCE`, `autoMerge`, the head pin), unchanged. Approval in a PR project starts the release manager instead of telling the worker it may push; `pr_opened` bookkeeping moves to the server's `open_pr`. Route every `prWatcher` event that goes to the worker today (review comments, failed checks, conflict, behind, stale review) to the release manager, which answers and resolves threads, rebases and pushes with a lease, asks for a new review, or calls `request_fix`; a comment that questions a decision goes to the owner. Remove the push and PR-opening parts of the worker's prompt and approval message, leaving external contributions' PR pushes (`card.review.contribution`) as they are; a resumed worker session that still calls `pr_opened` or pushes gets a refusal naming the release manager. A release manager session started under W2 starts fresh, with a briefing, once its tool set has grown. Test against the fake runtime, `gitRepo` and a fake forge: opening, an inline comment fixed, answered in its thread and resolved so the `threads` wait clears, a failed check fixed, behind and conflicting PRs rebased with a lease, a stale review asked again, and no merge while a check fails or confidence is low on an unchanged head. Demo: a PR card going from approval to merge with one review comment fixed. Then move this plan's lasting decisions into `docs/design.md` (or a chapter) and delete this plan doc. Builds on W2.

## Boundaries

W1, W2 and W3 land in that order; each leaves Seismic working: after W1 the setting exists unused,
after W2 main projects land through the release manager while PR projects keep today's flow, W3
moves PR projects over. Out of scope: deploys after landing, landing several cards together, and
pushes to an external contributor's pull request, which keep their own path. Details such as tool
names, the status line text and the card's label for the release manager are the implementer's.
