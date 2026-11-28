import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * "Take out of the queue": the owner takes back the card's start before its agent begins, with the
 * agent chosen for it; on a plan, the start of the workstreams not yet planned. Answered with the card.
 */
export class Dequeue extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/dequeue';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'dequeue' }) };
  };
}
