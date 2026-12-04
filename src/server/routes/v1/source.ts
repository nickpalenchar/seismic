import type { SourceUpdate } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { SourceService } from '../../services/sourceService.ts';
import { HttpRoute } from '../httpRoute';

/** The checkout Seismic runs from and whether its upstream has moved on (`{ source }`, null where it runs from none). */
export class SourceRoute extends HttpRoute {
  readonly path = '/api/v1/source';

  constructor(private readonly sourceService = singleton(SourceService)) {
    super();
  }

  override GET = async (): Promise<{ source: SourceUpdate | null }> => ({ source: await this.sourceService.getSource() });
}
