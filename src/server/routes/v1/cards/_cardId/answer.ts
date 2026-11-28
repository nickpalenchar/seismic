import { BadRequest } from '../../../../board';
import type { CardAction, Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner answers the question the card waits on. `text`, and `picks` (the options chosen),
 * `spoken` (said aloud), `images`, `replyTo` and `spot` as for a message. Answered with the card
 * as it then stands.
 */
export class Answer extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/answer';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const body = await this.bodyOf(request);
    if (typeof body.text !== 'string') throw new BadRequest('invalid', 'text must be a string');
    return { card: await this.cardService.performAction(request.params.cardId!, { ...body, action: 'answer' } as CardAction) };
  };
}
