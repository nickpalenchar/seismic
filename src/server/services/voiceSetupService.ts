import type { VoiceSetupView } from '../../core/types';
import { NotFound } from '../notFound';
import type { VoiceSetup } from '../voiceSetup';

/** Setting up the speech recognition on this machine: the local model or a cloud service. A Seismic without a voice setup refuses each call with `NotFound`. */
export class VoiceSetupService {
  constructor(private readonly voiceSetup: VoiceSetup | undefined) {}

  /** What is installed, measured and chosen. */
  async getView(): Promise<VoiceSetupView> {
    return this.requireVoiceSetup().view();
  }

  /** Installs the local model. */
  async install(): Promise<VoiceSetupView> {
    return this.requireVoiceSetup().install();
  }

  /** Measures how fast this machine recognizes speech. */
  async measure(): Promise<VoiceSetupView> {
    return this.requireVoiceSetup().measure();
  }

  /** Recognizes speech with a cloud service (`{ preset, baseUrl?, model?, key? }`). */
  async useCloud(input: unknown): Promise<VoiceSetupView> {
    return this.requireVoiceSetup().useCloud(input);
  }

  /** Recognizes speech locally again. */
  async useLocal(): Promise<VoiceSetupView> {
    return this.requireVoiceSetup().useLocal();
  }

  private requireVoiceSetup(): VoiceSetup {
    if (!this.voiceSetup) throw new NotFound('noConfiguration', 'this Seismic has no voice setup');
    return this.voiceSetup;
  }
}
