import type { VoiceSetupView } from '../../../../core/types';
import { singleton } from '../../../lib/singleton';
import { VoiceSetupService } from '../../../services/voiceSetupService';
import { HttpRoute } from '../../httpRoute';

/** Measures how fast this machine recognizes speech; answers `{ voiceSetup }`. */
export class VoiceSetupMeasure extends HttpRoute {
  readonly path = '/api/v1/voice-setup/measure';

  constructor(private readonly voiceSetupService = singleton(VoiceSetupService)) {
    super();
  }

  override POST = async (): Promise<{ voiceSetup: VoiceSetupView }> => ({ voiceSetup: await this.voiceSetupService.measure() });
}
