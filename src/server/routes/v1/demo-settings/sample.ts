import { singleton } from '../../../lib/singleton';
import { ConfigurationService } from '../../../services/configurationService';
import { HttpRoute, type RouteRequest } from '../../httpRoute';

/** A spoken sample of the demo voice the settings name (`{ ...settings, sampleText? }`), as a WAV file. */
export class DemoSettingsSample extends HttpRoute {
  readonly path = '/api/v1/demo-settings/sample';

  constructor(private readonly configurationService = singleton(ConfigurationService)) {
    super();
  }

  override POST = async (request: RouteRequest): Promise<Response> => {
    const wav = await this.configurationService.sampleDemoVoice(await request.json().catch(() => null));
    return new Response(wav, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
  };
}
