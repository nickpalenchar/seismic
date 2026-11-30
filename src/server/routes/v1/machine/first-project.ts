import type { FirstProject, MachineView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { MachineService } from '../../../services/machineService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** Makes the first project, of a folder (`{ path, git?, agents? }`) or a clone (`{ clone, into, agents? }`); answers `{ firstProject }`, or `{ machine }` while it is still cloning. */
export class MachineFirstProject extends HttpRoute {
  readonly path = '/api/v1/machine/first-project';

  constructor(private readonly machineService = singleton(MachineService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<{ firstProject: FirstProject } | { machine: MachineView }> => {
    const made = await this.machineService.createFirstProject(await request.json());
    return 'project' in made ? { firstProject: made } : { machine: made };
  };
}
