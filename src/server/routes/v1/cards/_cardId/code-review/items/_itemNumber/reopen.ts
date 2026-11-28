import { BadRequest } from '../../../../../../../board';
import type { Item } from '../../../../../../../../core/types';
import { CardService } from '../../../../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../../../../httpRoute';
import { singleton } from '../../../../../../../lib/singleton';

/** The owner reopens an item (a finding) of the card's code review. Answered with the card. */
export class ReopenReviewItem extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/code-review/items/:itemNumber/reopen';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const number = Number(request.params.itemNumber);
    if (!Number.isSafeInteger(number)) throw new BadRequest('invalid', 'the item must be a number');
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'reopenReviewItem', number }) };
  };
}
