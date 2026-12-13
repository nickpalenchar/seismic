

import { mergeQuestionTexts } from '../core/merge';
import { actionsClass } from './cardClasses';
import { cn } from 'cn';
import { type CSSProperties, Fragment, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Collapsible, CollapsibleTrigger } from './components/collapsible';
import { Callout, CalloutDescription } from './components/callout';
import { TriangleAlert } from 'lucide-react';
import { type CardAction, type Item, merging, mergeableWith, mergeRank, canMergeFrom, withPart } from '../core/types';
import { Inline, plain } from './markdown';
import { Body, Cards } from './message';
import { getArchivedCards } from './clients/seismic';
import { CardFace, cardTone, stateVars } from './card';
import { Badge } from './components/badge';
import { MergeMark } from './parts';
import { Shots } from './shots';
import { stateLabel, t } from './strings';
import { Button, CloseButton } from './components/button';
import { Command, CommandInput, CommandItem, CommandList } from './components/command';
import { Dialog, DialogContent, DialogTitle } from './components/dialog';

type Act = (a: CardAction, done: { close: true; ack: string; next?: string } | { close: false }, failed?: () => void) => Promise<void>;


const SHOWN = 30;

/** Eligible partners, matching the search and ordered by stage, then newest first. */
export function mergeCandidates(p: Item, all: Item[], query: string): Item[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (i: Item) => `${i.title}\n${i.body}`.toLowerCase();
  return all
    .filter((i) => mergeableWith(p, i) && words.every((w) => text(i).includes(w)))
    .sort((a, b) => pickerRank(a) - pickerRank(b) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** A card's own state, stripping duplicate/merge wrappers so each side shows where the card itself stands. */
const ownCard = (i: Item): Item => ({
  ...withPart(i, 'idea', { proposal: i.idea?.proposal && { ...i.idea.proposal, merge: undefined } }),
  possibleDuplicates: undefined,
});

const pickerRank = (i: Item) => i.archivedAt ? 3 : mergeRank(i) <= 1 ? 0 : mergeRank(i) === 2 ? 1 : 2;
const kind = (i: Item) => (i.archivedAt ? t.merge.archived : stateLabel(ownCard(i)));

/** "Merge with" on an unworked task: opens the picker of the cards it can be merged with. */
export function MergeButton({ item, all, act }: { item: Item; all: Item[]; act: Act }) {
  const [open, setOpen] = useState(false);
  
  const [picked, setPicked] = useState(false);
  const cards = useContext(Cards);
  useEffect(() => setPicked(false), [item.idea?.proposal?.merge]);
  if (!canMergeFrom(item)) return null;
  return (
    <>
      <Button title={t.merge.buttonHint} disabled={picked} onClick={() => setOpen(true)}>
        <MergeMark size={13} /> {t.merge.button}
      </Button>
      {open && <MergePicker item={item} all={all} onClose={() => setOpen(false)} onPick={(other) => { let ok = true; setPicked(true); setOpen(false); void act({ action: 'merge', with: other.id }, { close: false }, () => { ok = false; setPicked(false); }).then(() => { if (ok && mergeRank(other) < mergeRank(item)) cards.open(other); }); }} />}
    </>
  );
}

/** Search both active and archived partners by title and task. */
function MergePicker({ item, all, onClose, onPick }: { item: Item; all: Item[]; onClose: () => void; onPick: (other: Item) => void }) {
  const [archived, setArchived] = useState<Item[]>([]);
  useEffect(() => { let live = true; getArchivedCards().then((a) => { if (live) setArchived(a); }, console.error); return () => { live = false; }; }, []);
  const mergedIds = new Set(all.flatMap((i) => i.idea?.proposal?.merge ? [i.idea.proposal.merge.with] : []));
  const candidates = [...all, ...archived.filter((i) => !all.some((x) => x.id === i.id))].filter((i) => !mergedIds.has(i.id));
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const found = useMemo(() => mergeCandidates(item, candidates, query).slice(0, SHOWN), [item, all, archived, query]);
  return (
    <div className="contents" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent id="merge-pick" glass className="box-border flex w-[640px] flex-col px-6 pt-6 pb-4" layerClassName="items-start pt-[10vh]" onOpenAutoFocus={(e) => { e.preventDefault(); field.current?.focus(); }}>
          <CloseButton label={t.merge.cancel} className="close absolute top-3 right-3.5" onClick={onClose} />
          <DialogTitle asChild><h2 className="m-0 mr-11 mb-3 text-xl">{t.merge.pickTitle(plain(item.title))}</h2></DialogTitle>
          <Command shouldFilter={false} label={t.merge.pickTitle(plain(item.title))} className="min-h-0 flex-1">
            <CommandInput ref={field} icon={false} className="text-base px-3 py-2" aria-label={t.merge.search} placeholder={t.merge.search} value={query} onValueChange={setQuery} />
            <p className={pickHint}>{t.merge.hint}</p>
            <CommandList>
              {found.map((i) => (
                <CommandItem key={i.id} value={i.id} className="w-full gap-3 px-2.5 py-2 data-[selected=true]:bg-proposal/10 *:flex-1" onSelect={() => onPick(i)}>
                  <CardFace item={i} size="xs" tail={i.archivedAt && t.merge.archived} />
                </CommandItem>
              ))}
            </CommandList>
            {!found.length && <p className={pickHint}>{query.trim() ? t.merge.noMatch : t.merge.none}</p>}
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}


const pickHint = 'hint mx-0 mt-2 mb-1.5';




const viewClass = 'merge-view flex flex-col items-center gap-0 mt-2.5';
const sidesClass = 'merge-sides flex items-stretch w-full';
const sideClass = (cut: boolean, faded = false) =>
  cn(
    'merge-side relative flex-[1_1_0] min-w-0 box-border py-3.5 px-4 rounded-xs bg-card [box-shadow:var(--shadow)] [@media(max-width:700px)]:p-2.5',
    'first:[box-shadow:none] first:border-[1.5px] first:border-dashed first:border-proposal first:bg-proposal/4',
    cut && 'max-h-[clamp(140px,22dvh,280px)] overflow-clip',
    faded && "after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-7 after:pointer-events-none after:bg-[linear-gradient(transparent,var(--card))]",
  );
const kindClass = 'merge-side-kind text-xs font-semibold tracking-[.04em] uppercase text-muted-foreground';
const titleClass = 'mt-0.5 mx-0 mb-1.5 [font-family:var(--font)] text-lg leading-[1.2]';
const sideTitleClass = `${titleClass} [@media(max-width:700px)]:text-base`;
const glueClass =
  "merge-sides-glue relative flex-[0_0_56px] flex items-center justify-center text-proposal before:content-[''] before:absolute before:left-0 before:right-0 before:top-[calc(50%-1.5px)] before:h-[3px] before:bg-proposal before:opacity-55 [@media(max-width:700px)]:basis-6";
const arrowClass =
  "merge-arrow relative w-[3px] h-[26px] text-proposal bg-current opacity-65 after:content-[''] after:absolute after:-bottom-px after:-left-1 after:border-x-[5.5px] after:border-x-transparent after:border-t-[7px] after:border-t-current";
const resultClass = 'merge-result w-[min(720px,100%)] box-border py-4 px-5 rounded-xs bg-card [box-shadow:0_0_0_2px_var(--proposal),var(--shadow)] [@media(max-width:700px)]:p-3.5';

const duplicateSideClass = cn(
  'merge-side relative flex flex-[1_1_0] min-w-0 flex-col max-h-[clamp(140px,22dvh,280px)] overflow-hidden box-border rounded-xs bg-card border border-border',
  'first:border-[1.5px] first:border-dashed first:border-proposal first:bg-proposal/4',
);
const duplicateHeadClass =
  'merge-side-head flex-none flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 pt-3.5 pb-2 border-b border-transparent transition-colors [@media(max-width:700px)]:px-2.5 [@media(max-width:700px)]:pt-2.5 [@media(max-width:700px)]:pb-1.5';
const duplicateBodyClass =
  'merge-side-body min-h-0 flex-1 overflow-y-auto overflow-x-clip px-4 pt-1 pb-3.5 [@media(max-width:700px)]:px-2.5 [@media(max-width:700px)]:pb-2.5 [overflow-wrap:anywhere] [&_.p-table]:[overflow-wrap:normal] focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-ring';

/** A card's current status as a compact pill in its state's colour. */
function CardStatusBadge({ item }: { item: Item }) {
  const own = ownCard(item);
  const label = item.archivedAt ? t.merge.archived : stateLabel(own, true);
  const full = item.archivedAt ? t.merge.archived : stateLabel(own);
  const tone = item.archivedAt ? 'muted-foreground' : cardTone(own);
  return (
    <Badge
      variant="secondary"
      title={full !== label ? full : undefined}
      className="merge-side-status max-w-full rounded-sm bg-c-subtle text-c-strong"
      style={stateVars(tone) as CSSProperties}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-c" aria-hidden />
      <span className="truncate">{label}</span>
    </Badge>
  );
}

/** One side of the duplicate comparison: fixed header with role and status, scrollable card content underneath. */
function DuplicateSide({ card, label }: { card: Item; label: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => {
      setScrollable(el.scrollHeight > el.clientHeight + 1);
      setScrolled(el.scrollTop > 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [card.title, card.body, card.images?.length]);
  return (
    <div className={duplicateSideClass}>
      <div className={cn(duplicateHeadClass, scrolled && 'border-border')}>
        <span className={kindClass}>{label}</span>
        <CardStatusBadge item={card} />
      </div>
      <div
        ref={bodyRef}
        tabIndex={scrollable ? 0 : undefined}
        className={duplicateBodyClass}
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
      >
        <h3 className={cn(sideTitleClass, 'mt-0')}><Inline md={card.title} /></h3>
        <Body md={card.body} />
        <Shots ids={card.images} />
      </div>
    </div>
  );
}

/** The two original cards, before the owner asks an agent to prepare a merge. */
export function DuplicateMergePreview({ item, partner }: { item: Item; partner: Item }) {
  return <div className={`${viewClass} duplicate-preview mt-2.5!`}>
    <div className={sidesClass}>
      {([item, partner] as const).map((card, n) => <Fragment key={card.id}>
        {n === 1 && <div className={glueClass} aria-hidden><span className="merge-knot"><MergeMark /></span></div>}
        <DuplicateSide card={card} label={n ? t.duplicate.otherCard : t.duplicate.thisCard} />
      </Fragment>)}
    </div>
  </div>;
}

/**
 * An unworked card merged with another card, in its panel: the two cards side by side on top, the merged
 * card under them, centred, with the spinner while an agent writes it; then "Approve merge"
 * and "Separate".
 */
export function MergeView({ item, partner, act, error }: { item: Item; partner?: Item; act: Act; error?: string | null }) {
  const now = item.idea!.proposal!.merge!;
  
  const stale = now.task === undefined && !!now.previous;
  const updating = merging(item) && stale;
  const m = stale ? { ...now, ...now.previous, compared: undefined } : now;
  const questionTexts = mergeQuestionTexts(m);
  const [archivedPartner, setArchivedPartner] = useState<Item>();
  useEffect(() => { if (partner) return; let live = true; getArchivedCards().then((a) => { if (live) setArchivedPartner(a.find((i) => i.id === m.with)); }, console.error); return () => { live = false; }; }, [partner, m.with]);
  partner ??= archivedPartner;
  const busy = merging(item) && !stale;
  const [expanded, setExpanded] = useState(false);
  const sidesId = useId();
  const [clipped, setClipped] = useState(false);
  const sides = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (expanded || !sides.current) return;
    const cards = [...sides.current.querySelectorAll<HTMLElement>('.merge-side')];
    const observer = new ResizeObserver(() => setClipped(cards.some((card) => card.scrollHeight > card.clientHeight + 1)));
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [expanded, item.body, partner?.body]);
  const side = (i: Item | undefined, label: string, left = false) => (
    <div className={sideClass(!expanded, clipped && !expanded)}>
      <div className={kindClass}>{label}</div>
      {i ? (
        <>
          <h3 className={cn(sideTitleClass, left && !stale && m.outcome && m.titleCovered && 'merge-covered-title line-through text-muted-foreground')}>
            <Inline md={i.title} />
          </h3>
          {left && !stale && m.outcome ? (
            <div className="merge-coverage whitespace-pre-wrap [overflow-wrap:anywhere] leading-[1.55]">{m.parts?.map((p, n) => p.covered ? <del key={n} className="text-muted-foreground">{p.text}</del> : <span key={n}>{p.text}</span>)}</div>
          ) : <Body md={i.body} />}
          <Shots ids={i.images} />
          {i.idea?.proposal?.questions.map((q, n) => <p className="hint" key={n}>{q.text}{q.options.length ? ` (${q.options.join(' / ')})` : ''}</p>)}
        </>
      ) : (
        <p className="hint">{t.merge.gone}</p>
      )}
    </div>
  );
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} className={cn(viewClass, expanded && 'expanded', clipped && 'clipped')}>
      <div className={sidesClass} ref={sides} id={sidesId}>
        {side(item, kind(item), true)}
        <div className={glueClass}>
          <span className="merge-knot">{busy || updating ? <span className="spinner" /> : <MergeMark />}</span>
        </div>
        {side(partner, partner ? kind(partner) : '')}
      </div>
      {(clipped || expanded) && (
        <CollapsibleTrigger asChild aria-controls={sidesId}>
          <Button className="merge-toggle mt-2.5">{expanded ? t.merge.showLess : t.merge.showAll}</Button>
        </CollapsibleTrigger>
      )}
      <div className={arrowClass} aria-hidden />
      <div className={cn(resultClass, (busy || updating) && 'busy [box-shadow:0_0_0_1.5px_--alpha(var(--proposal)/45%),var(--shadow)]')}>
        {updating && <p className="merge-wait merge-updating flex items-center gap-2.5 mt-0 mb-3 text-proposal font-semibold"><span className="spinner" /> {t.merge.updating}</p>}
        <div className={cn(kindClass, stale && 'stale opacity-45')}>{t.merge.result}</div>
        {busy ? (
          <p className="merge-wait flex items-center gap-2.5 mt-2.5 mx-0 mb-1 text-proposal">
            <span className="spinner" /> {t.merge.merging}
          </p>
        ) : m.task !== undefined ? (
          <div className={stale ? 'stale opacity-45' : undefined}>
            <h3 className={titleClass}>
              <Inline md={m.title ?? ''} />
            </h3>
            <Body md={m.task ?? ''} />
          </div>
        ) : null}
        {now.failed !== undefined && <p className="p-error" role="alert">{now.failed}</p>}
      </div>
      {m.followUp && <>
        <div className={cn(arrowClass, 'merge-follow-arrow text-working')} aria-hidden />
        <div className={cn(resultClass, stale && 'stale opacity-45', 'merge-follow-up [box-shadow:0_0_0_1.5px_var(--working),var(--shadow)]')}>
          <div className={kindClass}>{t.merge.followUp}</div>
          <h3 className={titleClass}><Inline md={m.followUp.title} /></h3>
          <Body md={m.followUp.task} />
          <Shots ids={m.followUp.images} />
          {questionTexts ? questionTexts.map((text, n) => <p className="hint" key={n}>{text}</p>) : <p className="hint">{t.merge.questionsUnavailable}</p>}
        </div>
      </>}
      {m.outcome === 'followUp' ? <Callout kind="warn" className={cn('mt-3 max-w-[720px] box-border', stale && 'stale opacity-45')}>
        <TriangleAlert />
        <CalloutDescription>{t.merge.extra}</CalloutDescription>
      </Callout> : m.outcome === 'covered' ? <p className={cn(stale && 'stale opacity-45', "merge-callout covered w-[min(720px,100%)] box-border py-3 px-4 rounded-xs leading-[1.45] bg-approved/14 text-foreground")}>{t.merge.covered}</p> : m.task !== undefined && partner && <p className={cn("hint merge-intro text-center max-w-[720px]", stale && 'stale opacity-45')}>{t.merge.intro(plain(partner.title))}</p>}
      {error && <p className="p-error" role="alert">{error}</p>}
      { }
      <div className={cn(actionsClass, "merge-actions justify-center w-full [#panel_&]:panel-foot phone:sticky phone:-bottom-[70px] phone:z-5 phone:py-3 phone:px-0 phone:bg-background phone:border-t phone:border-t-border phone:after:content-[''] phone:after:absolute phone:after:top-full phone:after:left-0 phone:after:right-0 phone:after:h-[calc(87px+env(safe-area-inset-bottom))] phone:after:bg-background phone:after:pointer-events-none")}>
        {m.task !== undefined && partner && (
          <Button variant="primary" disabled={stale} onClick={() => act({ action: 'approveMerge' }, { close: true, ack: t.merge.approved, next: partner.archivedAt ? undefined : partner.id })}>
            <MergeMark size={13} /> {t.merge.approve}
          </Button>
        )}
        {m.failed !== undefined && partner && (
          <Button variant="primary" onClick={() => act({ action: 'merge', with: partner.id }, { close: false })}>
            {t.merge.retry}
          </Button>
        )}
        <Button title={t.merge.separateHint} onClick={() => act({ action: 'separate' }, { close: false })}>
          {t.merge.separate}
        </Button>
      </div>
    </Collapsible>
  );
}
