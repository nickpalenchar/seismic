import { ProjectService } from '../../../services/projectService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';
import { singleton } from '../../../lib/singleton';

export interface RecentChatView {
  chat: { id: number; at: string } | null;
}

/**
 * The chat the owner talked in last on the project (`?project=`), and when: what the chat panel
 * resumes when it opens soon after it closed. `null` while nothing was said in any chat.
 */
export class RecentChat extends HttpRoute {
  readonly path = '/api/v1/chats/recent';

  constructor(private readonly projectService = singleton(ProjectService)) {
    super();
  }

  override GET = async (request: RouteRequest): Promise<RecentChatView> => ({
    chat: (await this.projectService.getProjectRuntime(new URL(request.url).searchParams.get('project'))).board.recentChat(),
  });
}
