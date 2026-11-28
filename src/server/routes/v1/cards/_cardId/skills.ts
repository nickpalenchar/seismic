import type { Skill } from '../../../../../core/types';
import type { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';

/** The skills the owner can ask the card's agent for by `/name`. Answered with `{ skills }`. */
export class Skills extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/skills';

  constructor(private readonly cardService: CardService) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ skills: Skill[] }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { skills: await project.skillsOf(request.params.cardId!) };
  };
}
