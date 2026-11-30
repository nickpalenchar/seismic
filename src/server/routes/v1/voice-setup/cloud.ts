import type { VoiceSetupView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { VoiceSetupService } from '../../../services/voiceSetupService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** `PUT` recognizes speech with a cloud service (`{ preset, baseUrl?, model?, key? }`), `DELETE` locally again; both answer `{ voiceSetup }`. */
export class VoiceSetupCloud extends HttpRoute {
  readonly path = '/api/v1/voice-setup/cloud';

  constructor(private readonly voiceSetupService = singleton(VoiceSetupService)) {
    super();
  }

  override PUT = async (request: RouteRequest): Promise<{ voiceSetup: VoiceSetupView }> => ({ voiceSetup: await this.voiceSetupService.useCloud(await request.json()) });

  override DELETE = async (): Promise<{ voiceSetup: VoiceSetupView }> => ({ voiceSetup: await this.voiceSetupService.useLocal() });
}
