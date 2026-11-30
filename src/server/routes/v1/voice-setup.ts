import type { VoiceSetupView } from '../../../core/types';
import { singleton } from '../../lib/singleton';
import { VoiceSetupService } from '../../services/voiceSetupService';
import { HttpRoute } from '../httpRoute';

/** What is installed, measured and chosen for the speech recognition on this machine (`{ voiceSetup }`). */
export class VoiceSetupRoute extends HttpRoute {
  readonly path = '/api/v1/voice-setup';

  constructor(private readonly voiceSetupService = singleton(VoiceSetupService)) {
    super();
  }

  override GET = async (): Promise<{ voiceSetup: VoiceSetupView }> => ({ voiceSetup: await this.voiceSetupService.getView() });
}
