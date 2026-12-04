import type { SourceUpdate } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { SourceService } from '../../../services/sourceService.ts';
import { HttpRoute } from '../../httpRoute';

/** Fast-forwards the checkout to its upstream; Seismic then restarts with the new code once the workers paused. Answers `{ source }`. */
export class SourcePull extends HttpRoute {
  readonly path = '/api/v1/source/pull';

  constructor(private readonly sourceService = singleton(SourceService)) {
    super();
  }

  override POST = async (): Promise<{ source: SourceUpdate | null }> => ({ source: await this.sourceService.pull() });
}
