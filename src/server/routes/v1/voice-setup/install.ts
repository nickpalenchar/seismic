import type { VoiceSetupView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { VoiceSetupService } from '../../../services/voiceSetupService';
import { HttpRoute } from '../../httpRoute';

/** Installs the local speech model; answers `{ voiceSetup }`. */
export class VoiceSetupInstall extends HttpRoute {
  readonly path = '/api/v1/voice-setup/install';

  constructor(private readonly voiceSetupService = singleton(VoiceSetupService)) {
    super();
  }

  override POST = async (): Promise<{ voiceSetup: VoiceSetupView }> => ({ voiceSetup: await this.voiceSetupService.install() });
}
