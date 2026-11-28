import type { Feedback } from '../../../../../core/types';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** The owner's responses on the card's approved work: `GET` lists them (`{ feedback }`), `POST` gives one (`{ handover, answer }`; given again, it replaces the answer) and answers with it as `{ feedback }`. */
export class FeedbackRoute extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/feedback';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ feedback: Feedback[] }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { feedback: project.board.feedback(request.params.cardId!) };
  };

  override POST = async (request: RouteRequest): Promise<{ feedback: Feedback }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { feedback: project.board.giveFeedback(request.params.cardId!, await this.bodyOf(request)) };
  };
}
