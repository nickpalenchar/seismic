import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The card's demo video was re-voiced on disk: its chapters are read again. Refused while the demo is on a shared page. */
export class DemoRebuilt extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/demo-rebuilt';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<void> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    project.sharing.rebuilt(request.params.cardId!);
  };
}
