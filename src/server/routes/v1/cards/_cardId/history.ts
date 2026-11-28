import type { PlanHistory } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** A plan's decisions and the idea it came from. Answered with `{ history }`. */
export class History extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/history';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ history: PlanHistory }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { history: project.board.planHistory(request.params.cardId!) };
  };
}
