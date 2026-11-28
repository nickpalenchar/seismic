import type { CardEvent } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The card's events, oldest first: what happened on it, as its history shows them. Answered with `{ events }`. */
export class Events extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/events';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ events: CardEvent[] }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { events: project.board.events(request.params.cardId!) };
  };
}
