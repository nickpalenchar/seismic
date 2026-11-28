import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** A plan's plan doc as written. Answered with `{ plan }`. */
export class Plan extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/plan';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ plan: { file: string; markdown: string } }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { plan: project.board.planDoc(request.params.cardId!) };
  };
}
