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
| **Release manager** | The agent role that takes an approved card out; read-only, acts only through Seismic tools |
| **Fix worker** | A worker the release manager starts to change code after approval: no demo, no owner review |
| **Same as worker** | The release role's default: the harness/model/effort the card's worker actually ran with |

## Decisions

- **Powers: Seismic tools only** (owner, 2026-12-13). The release manager runs read-only: no Edit or
  Write, no writing shell. Every git and forge action is a Seismic MCP tool the server carries out,
  with its safety rule in code, so "allowed after approval" and "never edits or commits" hold on every
  harness by construction. Rejected: giving it a shell and relying on each harness's permissions,
  which differ (see Today). Tools (final names are the implementer's):
  - `land_on_main`: the existing `landOnMain`/`pushToMain` through the landing queue. Main projects
    only.
  - `rebase_on_main`: only when it applies cleanly; on a conflict the rebase is aborted and the tool
    says so.
  - `push_branch`: the card's own branch only; `force` means `--force-with-lease`.
  - `open_pr`, `comment_pr`, `merge_pr`: wrap `forge.open`, `forge.comment`, `forge.merge`;
    `merge_pr` is pinned to the head that was checked.
  - `request_fix`: starts a fix worker with a task.
  - `ask` / owner hand-off: for what only the owner can decide.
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
  conflict, the failed check, the review comment) with the approval kept, has no demo and no owner
  review, and ends with a handover tool (say `fix_committed`) once the fix is committed and the checks
  pass. A fix that would change what the owner approved is the owner's call (ask), as today.

## Flow

1. The owner approves. The card's worker session ends as after a landing today, and Seismic starts
   the release manager on the card's branch and workstation. The card shows it as the active agent,
   with a status line.
2. **Main project**: `land_on_main`. Once it lands, the card goes live with the same messages and
   side effects as `landNow` today (plan docs landed, restarts, the demo page).
3. **PR project**: `rebase_on_main` if needed, `push_branch`, `open_pr` (title and body from the card,
   the handover summary and the demo page link, written for readers who have not seen Seismic). Then
   it waits for `prWatcher` events: on review comments it replies or calls `request_fix`; on failed
   checks it calls `request_fix`; on a conflict with main it rebases, or calls `request_fix` when the
   rebase conflicts, then pushes with a lease. Once checks and review pass, `merge_pr` (where
   `autoMerge` is on) and the card goes live.
4. **Fix needed**: `request_fix` → the fix worker commits → `fix_committed` → the release manager
   resumes at step 2 or 3.
5. **Owner needed** (a push refused by branch protection, a product call, a refused merge): the card
   waits for the owner with the reason, as `landNow` already does for problems a worker cannot fix.

## Workstreams

- [ ] **W1:** Role and setting. Add `release` to `AGENT_ROLES` and `AGENT_DEFAULTS` with **Same as worker** as its default value, stored so that older settings files without it keep loading. Resolve it in `projectAgentSetting` against the card's pinned worker setting (a model chosen at start included), else the project's worker setting; a fixed harness/model/effort choice works as for the other roles. Add the Settings → Agents row "Release manager" with the hint "Lands approved work or opens its PR. Never edits code." on desktop and phone (strings in `src/ui/strings.ts`, `docs/design/ui-system.md` followed), and describe the role on the agents settings page in `docs/site/`. Test the resolution with and without a pinned worker setting. Nothing runs as this role yet; W2 is its first user. Small.
- [ ] **W2:** Release manager and landing on main. `ReleaseManagerAgent` in `src/server/llms/agents/release/`: prompt, briefing (card, handover summary, demo page, land mode), a read-only agent spec on every harness (no Edit/Write, no writing shell) and its Seismic tools. The git tools in `workstations.ts`: `land_on_main` through the existing `landOnMain`/`pushToMain` and `LandingQueue`, `rebase_on_main` that aborts on a conflict. Rewire `approve`/`land` in `workerSupervisor.ts` so approval in a main project ends the worker session and starts the release manager, which the card shows as its active agent with a status line; landing keeps `landNow`'s messages and side effects. `request_fix` starts the fix worker (resumed session where it exists, else fresh on the card's branch and workstation) with the approval kept, and `fix_committed` hands back to the release manager once the fix is committed and the checks pass; the conflict path that resumes the card's worker today moves onto it. Owner hand-off for what the release manager cannot settle. PR projects keep today's worker-driven flow until W3. Update the Safety rule in `docs/design.md` and add the release manager to its Agents concept. Test against the fake runtime and `gitRepo`: a clean landing, a conflict fixed by the fix worker and then landed, two cards landing at once staying serialized, a refused push going to the owner, and that the release manager has no tool that writes a file. The largest piece.
- [ ] **W3:** PR lifecycle. `push_branch` (own branch only, `--force-with-lease` when forced, refused on `main` and any other branch), `open_pr`, `comment_pr` and `merge_pr` (pinned to the checked head, only with `autoMerge` on) over `src/server/forge.ts`. Approval in a PR project starts the release manager instead of telling the worker it may push; `pr_opened` bookkeeping moves to the server's `open_pr`. Route `prWatcher` events (review comments, failed checks, conflicts with main) to the release manager, which replies on the PR, rebases and pushes with a lease, or calls `request_fix`; a comment that questions a decision goes to the owner. Remove the push and PR-opening parts of the worker's prompt and approval message, leaving external contributions' PR pushes (`card.review.contribution`) as they are. Test against the fake runtime, `gitRepo` and a fake forge: opening, a review comment fixed and answered, a failed check fixed, a rebase with a lease, merge pinned to the head. Demo: a PR card going from approval to merge with one review comment fixed. Then move this plan's lasting decisions into `docs/design.md` (or a chapter) and delete this plan doc. Builds on W2.

## Boundaries

W1, W2 and W3 land in that order; each leaves Seismic working: after W1 the setting exists unused,
after W2 main projects land through the release manager while PR projects keep today's flow, W3
moves PR projects over. Out of scope: deploys after landing, landing several cards together, and
pushes to an external contributor's pull request, which keep their own path. Details such as tool
names, the status line text and the card's label for the release manager are the implementer's.
