import { BadRequest } from '../../../../board';
import type { CardAction, Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner writes to the card: its agent (or the Question card's thread, or a review card's
 * decisions on its findings) gets the words. `text`, and `spoken` (said aloud), `images`, `replyTo`
 * (the exchange answered), `spot` (what the owner pointed at), `findings` and `findingNotes` (a
 * review card), `newAgent` (the agent a review goes on with). Answered with the card as it then stands.
 */
export class Message extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/message';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const body = await this.bodyOf(request);
    if (typeof body.text !== 'string') throw new BadRequest('invalid', 'text must be a string');
    return { card: await this.cardService.performAction(request.params.cardId!, { ...body, action: 'message' } as CardAction) };
  };
}
