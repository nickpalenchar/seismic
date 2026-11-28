import { BadRequest } from '../../../../board';
import type { Item } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * The owner pauses the card's agent (`safePoint`: when its turn ends, not within it). Answered with
 * the card.
 */
export class Pause extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/pause';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const { safePoint } = await this.bodyOf(request);
    if (safePoint !== undefined && typeof safePoint !== 'boolean') throw new BadRequest('invalid', 'safePoint must be true or false');
    return { card: await this.cardService.performAction(request.params.cardId!, safePoint ? { action: 'pause', safePoint: true } : { action: 'pause' }) };
  };
}
