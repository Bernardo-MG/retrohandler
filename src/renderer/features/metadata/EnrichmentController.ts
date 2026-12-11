import type { EnrichmentProgress } from '../../../contracts/enrichment';
import type { MetadataPreferences } from '../../../contracts/settings';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';

type EnrichmentState = { busy: boolean; progress: EnrichmentProgress | null; message: string };

export class EnrichmentController extends ControllerState<EnrichmentState> {
  private jobId: string | null = null;
  private started = false;

  constructor(
    private readonly api: Pick<
      DesktopApi,
      | 'listMetadataProviders'
      | 'listArtworkProviders'
      | 'enrichCollection'
      | 'cancelEnrichment'
      | 'onEnrichmentProgress'
    >,
    private readonly createJobId = () => `enrich_${Date.now()}_${Math.random().toString(36).slice(2)}`
  ) {
    super({ busy: false, progress: null, message: '' });
  }

  public connect(): () => void {
    return this.api.onEnrichmentProgress(({ jobId, progress }) => {
      if (jobId === this.jobId) {
        this.update({ progress });
      }
    });
  }

  public async run(
    systemId: string | null,
    preferences: MetadataPreferences,
    refresh: () => void,
    reportError: (message: string) => void
  ): Promise<void> {
    if (this.getSnapshot().busy) {
      return;
    }
    const jobId = this.createJobId();
    this.jobId = jobId;
    this.update({ busy: true, progress: null, message: '' });
    reportError('');
    try {
      const [metadata, artwork] = await Promise.all([
        this.api.listMetadataProviders(),
        this.api.listArtworkProviders()
      ]);
      if (this.jobId !== jobId) {
        return;
      }
      const metadataProvider =
        preferences.startWith === 'manual'
          ? metadata[0]
          : metadata.find(({ id }) => id === preferences.startWith);
      const artworkProvider =
        preferences.artwork === 'saved-only'
          ? artwork[0]
          : artwork.find(({ id }) => id === preferences.artwork);
      if (!metadataProvider || !artworkProvider) {
        throw new Error('A metadata provider and artwork provider must be registered.');
      }
      this.started = true;
      const result = await this.api.enrichCollection(
        { systemId, metadataProviderId: metadataProvider.id, artworkProviderId: artworkProvider.id },
        jobId
      );
      this.update({
        message: `${result.cancelled ? 'Cancelled' : 'Completed'}: ${result.processed} games checked, ${result.metadataAdded} metadata records and ${result.coversAdded} covers added, ${result.unresolved} unresolved, ${result.errors} errors.`
      });
      const lastError = this.getSnapshot().progress?.lastError;
      if (lastError) {
        reportError(lastError);
      }
    } catch (error) {
      reportError(`Collection enrichment failed: ${String(error)}`);
    } finally {
      this.jobId = null;
      this.started = false;
      this.update({ busy: false, progress: null });
      refresh();
    }
  }

  public async cancel(reportError: (message: string) => void): Promise<void> {
    if (this.jobId && !this.started) {
      this.jobId = null;
      this.update({ message: 'Cancelled before starting.' });
    } else if (this.jobId) {
      try {
        await this.api.cancelEnrichment(this.jobId);
      } catch (error) {
        reportError(String(error));
      }
    }
  }
}
