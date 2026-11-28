


import { useContext } from 'react';
import type { Item } from '../core/types';
import { cardPath } from './address';
import { projectOf } from './api';
import { cardHref, referenced } from './cardRefs';
import { plain } from './markdown';
import { Cards } from './message';
import { CardFace } from './card';
import { Badge } from './components/badge';

/** The card by `title` (its own by default); plain text where it is not on the project. `onOpen` in place of the `Cards` around it. */
export function CardLink({ card, title, onOpen }: { card: Item | undefined; title?: string; onOpen?: (i: Item) => void }) {
  const cards = useContext(Cards);
  const text = plain(title ?? card?.title ?? '');
  
  if (!card || card.archivedAt) return <>{text}</>;
  return <CardFace item={card} size="inline" title={text} href={cardPath(projectOf(card.id), card)} onOpen={() => (onOpen ?? cards.open)(card)} />;
}

const MARK = '\u0000';

/** A sentence of the strings that names cards: `text` gets a mark for each name, which becomes the card's link. */
export function Naming({ text, cards, onOpen }: { text: (...names: string[]) => string; cards: { card: Item | undefined; title?: string }[]; onOpen?: (i: Item) => void }) {
  const parts = text(...cards.map((_, k) => `${MARK}${k}${MARK}`)).split(MARK);
  
  return (
    <>
      {parts.map((x, k) => {
        if (k % 2 === 0) return x;
        const c = cards[Number(x)]!;
        return <CardLink key={k} card={c.card} title={c.title} onOpen={onOpen} />;
      })}
    </>
  );
}

/**
 * A card a text links to, as a pill: a dot in the colour of its state, its title as it is now and
 * its priority where it has one. With `href` it is a link `onOpen` follows; without, a pill alone,
 * as the editors hold it. A card not on the project (`card` missing or archived) keeps the link's
 * `text`, muted. The one pill of rendered text and the editors alike: further facts join it here.
 */
export function CardPill({ card, text, href, onOpen }: { card: Item | undefined; text: string; href?: string; onOpen?: () => void }) {
  if (!card || card.archivedAt) {
    return (
      <Badge variant="pill" className="smart-link gone">
        <span className="sl-dot" />
        <span className="sl-title">{plain(text)}</span>
      </Badge>
    );
  }
  return <CardFace item={card} size="inline" title={plain(card.title || text)} href={href} onOpen={onOpen} />;
}

/**
 * A card a text links to, as a smart link: its `CardPill`, its state line as tooltip, a click opens
 * the card as `CardLink` does. A card on another project shows muted, as a gone one does.
 */
export function SmartLink({ href, text }: { href: string; text: string }) {
  const cards = useContext(Cards);
  const found = referenced(cards.items, href);
  const card = found && projectOf(found.id) === cardHref(href)?.project ? found : undefined;
  return <CardPill card={card} text={text} href={card && cardPath(projectOf(card.id), card)} onOpen={() => card && cards.open(card)} />;
}

/** For `CardRefs`: a link to a card's address as a smart link, null for any other. */
export const smartLink = (href: string, text: string) => (cardHref(href) ? <SmartLink href={href} text={text} /> : null);
