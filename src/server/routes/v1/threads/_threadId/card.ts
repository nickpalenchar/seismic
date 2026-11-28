import type { Item } from '../../../../../core/types';
import { ProjectService } from '../../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../../httpRoute';
import { singleton } from '../../../../lib/singleton';

/**
 * "Make it a card": a looked-up thread moves onto a Question card, near the card whose log holds
 * it. A thread that moved before has its card, put back from the archive if need be. Answered
 * with the card.
 */
export class ThreadCard extends HttpRoute {
  readonly path = '/api/v1/threads/:threadId/card';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ card: Item }> => {
    const { project, thread } = await this.projectService.getProjectRuntimeForThread(request.params.threadId!);
    return { card: project.answers.toCard(thread) };
  };
}
