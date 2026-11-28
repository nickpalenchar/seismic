import { BadRequest } from '../../../../board';
import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner sets when an accepted proposal starts (`at`, a time within the coming year), or with `null` takes the time back. Answered with the card. */
export class StartAt extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/start-at';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const { at } = await this.bodyOf(request);
    if (at !== null && typeof at !== 'string') throw new BadRequest('invalid', 'at must be a time, or null');
    return { card: await this.cardService.performAction(request.params.cardId!, { action: 'startAt', at }) };
  };
}
