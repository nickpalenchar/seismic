import type { CardDiff } from '../../../../../core/diff';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** What the card's work changes (`?full` with the diff itself). Answered with `{ diff }`, `null` where there is nothing to read: no workstation and not landed. */
export class Diff extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/diff';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ diff: CardDiff | null }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    return { diff: await project.diff(request.params.cardId!, new URL(request.url).searchParams.has('full')) };
  };
}
