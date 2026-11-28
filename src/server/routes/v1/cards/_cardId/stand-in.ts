import type { WorkerSupervisor } from '../../../../workerSupervisor/workerSupervisor';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * A script acts as the card's agent, in a scratch Seismic whose workers are idle (`{ say }`, `{ tool, args }`,
 * `{ end }` or `{ step }`). Answered with `{ result }`: what the agent would have read back.
 */
export class StandIn extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/stand-in';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ result: string }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    const act = (await this.bodyOf(request)) as Parameters<WorkerSupervisor['standIn']>[1];
    return { result: await project.standIn(request.params.cardId!, act) };
  };
}
