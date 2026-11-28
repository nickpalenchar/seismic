import type { PlanHistory } from '../../../../../core/types';
import type { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** A plan's decisions and the idea it came from. Answered with `{ history }`. */
export class History extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/history';

  constructor(private readonly cardService: CardService) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ history: PlanHistory }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { history: project.board.planHistory(request.params.cardId!) };
  };
}
