import { BadRequest } from '../../../../board';
import { Forbidden } from '../../../../forbidden';
import { ApiRequestService } from '../../../../services/apiRequestService';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * "Open on the computer" on a file of the card's work (`{ file, show? }`), or with `show` "Show in
 * folder": with the system's app on this machine. Only a caller on this machine may ask for it.
 */
export class OpenFile extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/open';

  constructor(
    private readonly cardService = singleton(CardService),
    private readonly apiRequestService = singleton(ApiRequestService),
  ) {
    super();
  }

  override POST = async (request: RouteRequest, server: Bun.Server<unknown>): Promise<void> => {
    if (!this.apiRequestService.isCallerLocal(request, server)) throw new Forbidden('onlyHere', 'only on the machine Seismic runs on');
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    const { file, show } = await this.bodyOf(request);
    if (typeof file !== 'string') throw new BadRequest('invalid', 'file must be a path');
    await project.openCardFile(request.params.cardId!, file, show === true);
  };
}
