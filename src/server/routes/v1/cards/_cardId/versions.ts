import type { FileVersions } from '../../../../workstations';
import { CardService } from '../../../../services/cardService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/** One file of the card's change as it was and as it is (`?path=`), for a diff to expand the lines around its hunks; with `?probe` only whether both are there. Answered with `{ versions }`, `null` where none is to show. */
export class Versions extends HttpRoute {
  readonly path = '/api/v1/cards/:cardId/versions';

  constructor(private readonly cardService = singleton(CardService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<{ versions: FileVersions | { old: boolean; new: boolean } | null }> => {
    const project = await this.cardService.getProjectRuntimeForCard(request.params.cardId!);
    const query = new URL(request.url).searchParams;
    const versions = await project.cardFileVersions(request.params.cardId!, query.get('path') ?? '');
    return { versions: versions && query.has('probe') ? { old: versions.old !== null, new: versions.new !== null } : versions };
  };
}
