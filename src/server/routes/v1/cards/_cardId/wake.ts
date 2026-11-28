import type { Item } from '../../../../../core/types';
import type { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The owner wakes the snoozed card before its time. Answered with the card. */
export class Wake extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/wake';

  constructor(private readonly cardService: CardService) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'wake' }) };
  };
}
