# UI system

How Seismic's UI is built and the rules every screen follows. Unlike the rest of the design docs,
this chapter names parts, libraries and tokens: they are the system. The conventions inside a
component (cva, `cn`, `data-slot`, portals) are the header of `src/ui/components/ui.tsx`; the
tokens and what each means are the header of `src/ui/tailwind.css`.

## Order of preference

When a screen needs a control, take the first of these that does the job:

1. **A shadcn/ui part**, added with the CLI (`bunx --bun shadcn@latest add <part>`, configured by
   `components.json`) into `src/ui/components/`. Once copied it is ours: edit it freely, with
   frost's needs written into it rather than patched over from outside.
2. **A proven library already in use**: AI Elements for conversations (`components/ai/`), cmdk for
   command lists, Lucide for every icon (devicons for brand logos, `components/levelIcon.tsx` for
   the level shapes; both exceptions under Type and icons), Shiki for code, sonner for toasts,
   TanStack Table under data tables, Radix Primitives under the shadcn parts. A new dependency only where none of these covers the need.
3. **Tailwind and cva next to the component**, on the tokens of `tailwind.css` (`bg-primary`,
   `text-muted-foreground`, `bg-waiting-subtle`): no one-off pixel values or colours, no inline
   `style={{}}` for looks. A tint over glass is Tailwind's opacity (`bg-waiting/10`), never a
   hand-mixed colour; no hex or `rgb()` outside the token file (a test holds this).
4. **frost's own CSS** (`frost.css` and the few shared classes in `tailwind.css`): the glass, the
   gradient board, the state colours as `--c`, keyframes and the font. It is the only bespoke
   stylesheet and grows only for what Tailwind cannot say.

## Components, not class strings

Screens are built from React components in `src/ui/components/` (and the feature folders' own
components built on them), not from class strings handed around between files. A look used in two
places becomes a component or a cva variant; layout (gap, alignment, margin) belongs to the
container. A bespoke control is built only where no part exists, and then as a component in the
same style. UI text comes from `src/ui/strings.ts`, never a literal. The desktop shell's bundled
pages (`desktop/ui/`) show before any server answers and are embedded as they are, so they read
theirs (`desktopPages`) from the committed `desktop/ui/strings.js`, which `bun
scripts/desktop-strings.ts` writes and a test keeps current (2026-11-24).

## Frost, Seismic's look

- **Glass panes over a cool board.** The board is a soft gradient with faint washes of blue, pink
  and mint under a faint dot grid; cards, the bar, the open card, sheets and dialogs are frosted
  glass with large soft corners, a thin bright edge and a diffuse shadow. Menus and tooltips are
  solid panes with the same edge. Light and dark, following the system until the owner picks;
  dark is smoked glass on a night board.
- **Glass gives way while the canvas moves.** During a pan, zoom or flight, and zoomed far out,
  cards drop the blur and take a solid tint that keeps their resting colour, so a pan never
  changes a card's colour; blur on every card costs too many frames. Reduced motion removes the
  blur everywhere.
- **Each state has a colour**, carried as a solid fill, a subtle tint and strong text on that tint,
  in both modes:
  - *planned* slate grey; *working* blue (also the primary colour);
  - *waiting* for the owner orange, the loudest colour, used for every count of what waits;
  - *approved* green; *reviewing* teal; *in PR* cyan; *live* and *done* faded slate;
  - *proposal* violet, pencilled in (dashed, no glass); *idea* rose;
  - an agent *asking* the owner a question yellow; a Question card and the highlight of a link
    under the pointer sky (*question*);
  - *destructive* red, *warning* amber.
- **A card needing the owner** gets an orange frame, a soft glow and a pulsing pin ("!", "!!" in red
  when its worker failed, "?" in yellow for a question). Group colours show only in territories and
  the minimap, never on cards.
- **Contrast**: marks at least 3:1 against glass, state text at least 4.5:1, in both modes, measured
  by `frost.test.ts`.
- **Type and icons**: Inter, self-hosted; the system monospace for code; Lucide icons only, never
  typographic stand-ins (▾, ✕), with two exceptions. The first is a brand: a harness (Claude Code, Codex,
  Antigravity) is shown by its own logo from `@dev.icons/react` (devicons.io), never a drawn
  stand-in, since Lucide has no brand marks (2026-11-19; first in the usage pills). The second is
  the scale that ranks a level: a card's priority and a review item's severity share one set of
  filled shapes from `components/levelIcon.tsx`, circle, square, diamond, double diamond, and the
  double diamond with "!", from least to most, so the same rank reads the same in both places
  (2026-11-26, the owner's choice). Trivial priority (Lucide's `circle-dot-dashed`) and the info
  severity (`lightbulb`) stay Lucide. A card's complexity is drawn as rising bars beside them
  (`card/labels.tsx`). These shapes are drawn even where Lucide has a look-alike (`circle`,
  `square`, `diamond`), so all levels share one filled style; any other icon is Lucide's.

## Rules every screen follows

- **Keyboard**: every menu, popover, dialog and trigger works from the keyboard. Space and Enter
  activate it (Space never starts push-to-talk on it), it has a keyboard path to open it, and closing
  it leaves focus where the user expects.
- **Toggle or checkbox**: a single on/off setting is a toggle switch; checkboxes only where several
  options of a set can be picked.
- **No coloured accent bars**: no coloured vertical bar down either side of anything, list items,
  entries and chat messages included; emphasis comes from a tint, a full outline or ring, or bolder
  text.
- **Links** are blue as well as underlined.
- **Space**: dialogs and text fields use the space the screen offers (the owner works on a tall
  monitor) instead of staying small with a scrollbar of their own; never two scrollbars side by side.
- **Rare actions stay out of the way**: shown only where they apply, behind hover or an overflow
  menu. A button's label says what it does to someone who doesn't know the use case yet.
- **Discoverable**: every new feature and shortcut gets a way for first-time users to find it, a
  visible icon or a hint that shows until it has been used once. A button that appears on hover over
  what it acts on needs no more; a tooltip or a documented key alone is not enough.
- **Undo where it matters**: a button that is easy to hit by accident and sets a lot in motion gets
  an undo; what is easy to reverse afterwards takes effect at once, without an undo window.
- **Nothing is lost**: whatever the owner entered on a card but has not sent (text, pasted
  screenshots, picked options, comments) survives closing the card, switching projects and a reload,
  for every input on the card, not only the text field.
- **What the owner is looking at is not flagged**: a message arriving in an open conversation gets
  no notification or unread marker, and an answered question no longer shows as open.
- **No command line**: where a message suggests a step (pushing `main` first, say), the UI offers it
  as an action right there, or the message doesn't mention it.
- **Shared interactions are built once**: what several kinds of card share (answering questions with
  comments and one Send button, the conversation history, starting while the agent still works)
  lives in shared code and works the same on each; no card kind gets its own variant.
- **The phone** stays as simple as possible: not every desktop view belongs on it (the workstations
  list stays desktop-only). What it shows follows the desktop: same controls, icons, button states
  and card layout, departing only where the small screen requires. A tap on a button while the
  keyboard is open does what the button does on the first tap, never just closing the keyboard.
  Its pages scroll only up and down: what comes out wider than the screen is clipped, never a
  sideways pan (decided 2026-11-19, after the Needs you page could slide sideways). The same holds
  for every conversation's scroll box (`components/ai/conversation.tsx`), on every screen: text in
  it wraps anywhere, a wide table or code block scrolls inside itself, and anything still wider is
  clipped (decided 2026-11-28, after the agent's one-line gist of a long path panned the chat).
  The clip sits on the list inside the box (`overflow-x: clip`), not on the box: use-stick-to-bottom
  lets go of the bottom on a wheel up only where the computed `overflow` is exactly `auto`.
- **Polish before handover**: look closely at screenshots of new UI and fix what is off (text
  vertically centred with neighbouring buttons, enough padding to the edges of its block, controls
  such as a remove × where the eye expects them).

## Decisions

- **Frost on shadcn/ui with Tailwind** (2026-11-05, 2026-11-10): one token file, shadcn's parts on
  Radix, AI Elements for conversations, glass kept on every card with the blur dropped during motion.
  Rejected: an own stylesheet on Radix, shadcn's neutral look, a Tailwind prefix, Base UI, frost as a
  layer over upstream CSS.
- **Colours are Tailwind's palette on shadcn's semantic tokens** (2026-11-12): neutrals from
  `slate`, three steps per state. Rejected: Radix Colors, a hue scale of frost's own, CSS-in-JS.
- **frost's class names never share a name with a Tailwind utility** (`hidden`, `fixed`, `ring`),
  or the utility applies to them too.
- **The project settings sheet is a list of sections, each pushed in as a view of its own**
  (2026-11-14): full-width rows with an icon each, Allowed commands first (a red count while
  commands wait for trust), "Archive project" at the foot; Back and Esc return to the list;
  per-repository views have a switcher of the project's repositories. Every change saves at once, a
  repository's into its own entry of the configuration; what restarts a repository's agents (where
  they work, clones, slots, hosts) waits for an inline "Save and restart agents". Rejected: one long
  scroll, and the Configuration dialog's draft with a Save button. Each setting has one place
  (2026-11-20): Configuration has no project pages; it holds what goes for every project and the
  machine. The project's own entry (name, icon, old names, repositories with their paths, folder
  mode and git setup, its place in the list) is the sheet's first section, "Configuration" with a
  cog, and the one section that is a draft with a Save button, since a path or repository changed
  starts or stops agents. "+ New project" opens a pop-up with the same fields; once created, the page
  goes to the new project. Jumps to a field (a card waiting for a clone or slot, a proposal for a
  setting, a plan directory) open the sheet's section at that repository and mark the field.
  Rejected: a short project page left in Configuration beside the sheet.
- **Data tables are shadcn's Table part on @tanstack/react-table (v8)** (2026-11-17), as shadcn's
  data-table pattern builds them: the library holds the column model, header sort toggles and
  column visibility; the rows' order and filters are plain functions of ours (`table/rows.ts`,
  `manualSorting`), so that enumerations sort by their own order and stay unit-tested. Rejected: a
  hand-built table, and TanStack's own sorting and filtering (alphabetical enumerations, empty
  values not last in both directions).
- **The view over the canvas is in the address as `?view=`** (2026-11-17), only `table` so far:
  switching replaces the address rather than adding a history step, as switching canvases does;
  a card's address keeps it, and an unknown value is dropped in place. Parked may join it later.
- **A card's result tabs (Video, Diff, files) each take their own height** (2026-11-17), with
  one floor: while a tab switched to still loads (a placeholder marked `aria-busy`), it is as tall
  as the one left, up to what the card shows of the tabs, so the card does not shrink and grow
  back; once loaded, the floor goes. Rejected: a floor at the tallest tab
  seen; after a long diff it left the video above a screen of empty space.
- **Tab on the canvas** (2026-11-20): from the project itself (nothing focused, or a focus a click
  left) Tab opens the next card that needs the owner; from a control the keyboard reached, and
  whenever nothing waits, it moves the focus on as anywhere: through the plans (the title opens
  one), the card faces (Enter or Space opens one, and the focus comes back to it when it folds;
  the camera brings one reached outside the view in), the bars, the canvas tabs and the views.
  Shift+Tab from the project goes into those controls from the end. If focus is still outside an
  unfolded card, the panel itself takes focus. Space can then start push-to-talk and Esc can fold
  the card. Tab moves focus to the Card actions menu. Esc also folds the card when that menu is open.
  The connection dots stay out of the Tab order: an arrow follows the pointer.
- **The left menu docks wherever the window is wide enough** (2026-11-27): by the window's width
  alone (more than 760 px and room for the project beside the menu), the menu is a sidebar;
  narrower, it drops down under its button. A sheet opening on the right does
  not undock it: the sheet takes its width from what the menu leaves. Rejected: a pin inside the
  menu to choose between the two, a choice the window size already makes; undocking whenever a
  sheet leaves the project too little room, which swapped the sidebar for the dropdown each time
  a plan doc opened.
- **The left menu peeks on hover and locks on click** (2026-12-13), as Notion's sidebar does: its
  button is three lines (Lucide `menu`) everywhere. Where it docks, pointing at the button slides
  the menu in over the project, as a panel from under the button to above the status bar that stays
  while the pointer is on it; a click (or ⌘\ / Ctrl+\) keeps it open beside the project, where the
  three lines leave and the menu's own `panel-left` button at its top (on every page of it) and the
  same key let it go. Narrower, the key opens and closes the dropdown. The peek is for a mouse
  alone: a tap would peek and lock at once. In the browser the button sits at the bar's start
  beside the logo; in the desktop app it floats at
  the start of the project's row, before the project pill, and the logo stays in the bar alone.
- **The left menu is about the open project** (2026-11-27): under Inbox and Configure agents, a
  "Project" section names the open project and lists its views (Canvas, Table, Queue, Parked,
  Archive); a "Configure" section holds Appearance, Settings and, below a line, the controls and
  "Give Feedback"; docked, that section sits at the foot of the menu, on the menu's own glass, and
  only the list above it scrolls (2026-11-30; it scrolled under a lighter Configure box before). The
  menu never scrolls sideways: its pages slide by, each scrolling up and down on its own. The Preferences dialog is gone: its rules are Configure agents › Rules (a dialog
  of their own), language and appearance a page sliding in within the menu, About Seismic the last
  section of Settings. The menu lists no other projects: the project pill (switching and "New
  project"), which stays at the start of the project, beside the docked menu too, and ⌘P switch
  them; the project's settings are the button on the right. The pill's rows keep each project's
  pause of its agents; the phone's picker is a native select that only switches, so on the phone
  the Project section ends with the open project's pause and resume (2026-11-27). Both show while
  some agents work and others are paused, on the pill's rows too: a single toggle hid the resume.
- **⌘P / Ctrl+P is the quick project switcher** (2026-11-22). Seismic uses the browser's print
  shortcut to search and switch projects within the page. Project menus and the keyboard legend
  show the active shortcut for the platform. On a Mac, iPhone or iPad it is ⌘P. Elsewhere it is
  Ctrl+P. On a Mac, Ctrl+P and the other native text editing keys keep their usual meaning in
  the search field.
  The switcher is available across desktop pages, including while a canvas loads. Search survives
  page changes underneath it. The picker shows the current projects and what waits for the owner
  on each, including after returning from a page without a live project connection. It puts the
  open project last because the shortcut is primarily for going elsewhere.
  System-wide views keep their place because switching applies to a project. The one exception to
  a search surviving the page change: a system-wide view that opens while the picker is open (the
  performance dashboard a project's address asks for, opening as its first snapshot replaces the
  loading splash) closes the picker and drops its search, leaving focus in that view. The newer
  dialog holds the focus trap and Escape, so a picker left over it would take no typing and its
  Escape would close the view underneath. The picker can open over project dialogs where it can own keyboard input, and Escape dismisses just the picker and
  restores focus to the previous control or its menu trigger.
- **Hints are one pattern with one memory, kept on the server** (2026-11-27, replacing the
  per-browser keys of the same day): a hint is a one-time message that goes once the owner has used
  what it points to or dismissed it, and stays gone on every device. Each is registered with a
  unique id and a description in `src/registries/hintRegistry.ts`; the components take only a registered
  id (`HintId`) and the server stores only those. The ids seen are the `seen_hints` table, behind
  the `HintsService` (`src/server/services/hintsService.ts`: `getSeenHints`, `markHintSeen`,
  `resetHints`; `/api/v1/hints`). The page loads them once per page load, before its first paint
  (`loadSeenHints` in `main.tsx`), keeps them in `HintsProvider` (`src/ui/hints.ts`, React state
  and context, no external store), and marks a hint seen in the page at once and on the server
  after. When they cannot be loaded no hint shows and none is recorded. Types so far: the *alert
  hint* (`AlertHint`, `components/hint.tsx`), shadcn's Alert (through Callout) with a ✕ at its top
  right, for a tip that has a place of its own; the *label hint* (`HintLabel`), text on a button
  that is otherwise only an icon, until its first use; other inline hints (a key shown on hover)
  use `useHint` directly. Settings has a section of its own, Hints: "Enable first-time hints"
  turns every hint off without touching which were seen, so turning it back on shows only the
  hints not seen before (this one switch stays in the browser's local storage); "Reset all
  hints", confirmed in a dialog whose confirm button is the primary blue (the reset loses nothing
  the owner made, so it is not red), empties the table. A hint that must read differently on the
  phone is its own registered id. Hints seen in another tab or device show their change with the
  next page load. A page from before this change sent the `seismic-<id>-known` keys of its local
  storage to the server once, then removed them. Rejected: keeping hints per browser, which
  showed them again on every device.
- **Phone settings and Needs you share one history step**: switching between them replaces that
  step; closing returns to the project. Pages covering the project make its controls inert.
- **Clone values parked while choosing worktrees belong to the repository draft**, rather than
  its mounted view. They survive section and repository switches, and are omitted from saves.
- **Esc in a docked sheet's inner view** goes back to its list: the docked sheet's Radix layer
  prevents Esc's default and the page's key handler listens in the capture phase, so the view
  marks itself `data-esc-back` and the page leaves Esc there to it.
- **A card link is one pill everywhere** (2026-12-13): `CardPill` (`cardLink.tsx`) draws it in
  rendered text and in the description field, which renders it through a portal into each pill's
  element, so a pill there follows its card live. Rejected: `renderToStaticMarkup` in the field,
  which pulled `react-dom/server` into the page and over its size budget. In the field, Backspace or
  Delete next to a pill selects it, ringed, and only a second press deletes it (the owner's choice,
  against losing a pill to one key too many). Copying or cutting text with pills, in the field or
  in rendered text, puts each pill on the clipboard as its card's title in double asterisks.
