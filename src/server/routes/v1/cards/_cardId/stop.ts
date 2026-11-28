import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner stops the card's agent: the card is planned again, its workstation kept where it holds work. Answered with the card. */
export class Stop extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/stop';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'stop' }) };
  };
}
