import type { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** Whether the app in the card's workstation answers now. Answered with `{ up }`. */
export class App extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/app';

  constructor(private readonly cardService: CardService) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ up: boolean }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return project.appUp(request.params.cardId!);
  };
}
