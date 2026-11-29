import type { Feedback } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { ProjectService } from '../../services/projectService';
import { HttpRoute } from '../httpRoute';

/** Every response the owner gave on agents' work, on every project (`{ feedback }`). */
export class AllFeedback extends HttpRoute {
  readonly path = '/api/v1/feedback';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (): Promise<{ feedback: Feedback[] }> => ({ feedback: await this.projectService.getAllFeedback() });
}
