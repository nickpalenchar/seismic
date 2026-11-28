import { BadRequest } from '../../../../board';
import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner snoozes the card until `until` (a time within the coming year); it comes back then. Answered with the card. */
export class Snooze extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/snooze';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const { until } = await this.bodyOf(request);
    if (typeof until !== 'string') throw new BadRequest('invalid', 'until must be a time');
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'snooze', until }) };
  };
}
