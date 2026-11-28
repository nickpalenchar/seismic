import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner approves the merge proposed for the card. Answered with the card. */
export class ApproveMerge extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/approve-merge';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => ({ card: await this.cardService.performAction(request.params.cardId!, { action: 'approveMerge' }) });
}
