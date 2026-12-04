import type { SourceUpdate } from '../../core/types';
import { NotFound } from '../notFound';
import type { SourceUpdates } from '../sourceUpdate';

/** The checkout Seismic runs from, and whether its upstream has moved on. */
export class SourceService {
  constructor(private readonly sourceUpdates: SourceUpdates | undefined) {}

  /** The checkout's state; none where Seismic does not run from one. */
  async getSource(): Promise<SourceUpdate | null> {
    return this.sourceUpdates?.current() ?? null;
  }

  /** Fast-forwards the checkout to its upstream; Seismic then restarts with the new code once the workers paused. */
  async pull(): Promise<SourceUpdate | null> {
    if (!this.sourceUpdates) throw new NotFound('noConfiguration', 'Seismic does not run from a checkout');
    await this.sourceUpdates.pull();
    return this.sourceUpdates.current();
  }
}
