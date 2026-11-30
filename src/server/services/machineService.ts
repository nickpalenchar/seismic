import type { Harness, HarnessAvailability } from '../../core/types';
import type { MachineSetup } from '../machine';
import { NotFound } from '../notFound';

/**
 * What this machine needs for Seismic to run, as the setup assistant checks it: the agent harnesses
 * and what else it lists. A Seismic without a setup of its own has none, and each call is then
 * refused with `NotFound`.
 */
export class MachineService {
  constructor(private readonly machine: MachineSetup | undefined) {}

  /** The harnesses connected on this machine. */
  async getHarnesses(): Promise<Harness[]> {
    return this.requireMachine().harnesses();
  }

  /** The harnesses connected on this machine; none known where this Seismic has no machine setup. */
  async findHarnesses(): Promise<Harness[] | undefined> {
    return this.machine?.harnesses();
  }

  /** The connected harnesses and those of them that are ready now. */
  async getHarnessAvailability(): Promise<HarnessAvailability> {
    return this.requireMachine().harnessAvailability();
  }

  /** Connects or disconnects a harness (`{ harness, connected }`); answers the connected ones as they then read. A harness not yet set up is refused. */
  async setHarness(input: unknown): Promise<Harness[]> {
    return this.requireMachine().setHarness(input);
  }

  private requireMachine(): MachineSetup {
    if (!this.machine) throw new NotFound('noConfiguration', 'this Seismic runs without a setup of its own');
    return this.machine;
  }
}
