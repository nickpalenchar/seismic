import type { Item } from '../../../../../../core/types';
import { CardService } from '../../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../../httpRoute';
import { singleton } from '../../../../../lib/singleton';

/** The owner stops the card's code review while it runs. Answered with the card. */
export class StopCodeReview extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/code-review/stop';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => ({ card: await this.cardService.performAction(request.params.cardId!, { action: 'stopCodeReview' }) });
}
