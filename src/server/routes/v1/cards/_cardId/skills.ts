import type { Skill } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The skills the owner can ask the card's agent for by `/name`. Answered with `{ skills }`. */
export class Skills extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/skills';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ skills: Skill[] }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { skills: await project.skillsOf(request.params.cardId!) };
  };
}
