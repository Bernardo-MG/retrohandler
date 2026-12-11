import { setImmediate } from 'node:timers/promises';
import type { LibraryEntry } from '../../../shared';
import { PROVISIONAL_METADATA_SOURCE, type GameMetadataInput } from '../../../contracts/metadata';
import type { EnrichmentProgress, EnrichmentReceipt } from '../../../contracts/enrichment';
import type { RomRepository, MetadataRepository } from '../../contracts/persistence';
import type { ArtworkProvider, MetadataProvider } from '../../plugins/capabilities';
import { romSearchIdentity } from '../../../rom/rom-search-identity';
import { throwIfCancelled } from '../../utils/cancellation';

const PAGE_SIZE = 200;

/** Fills missing collection data using the existing independent provider capabilities. */
export class CollectionEnrichment {
  constructor(
    private readonly roms: Pick<RomRepository, 'queryLibrary'>,
    private readonly metadata: MetadataRepository
  ) {}

  public async run(
    systemId: string | null,
    provider: MetadataProvider,
    artwork: ArtworkProvider,
    signal: AbortSignal,
    reportProgress: (progress: EnrichmentProgress) => void
  ): Promise<EnrichmentReceipt> {
    const query = {
      search: '',
      systemId,
      sort: 'name',
      descending: false,
      limit: PAGE_SIZE,
      offset: 0
    } as const;
    const receipt: EnrichmentReceipt = {
      processed: 0,
      metadataAdded: 0,
      coversAdded: 0,
      unresolved: 0,
      errors: 0,
      cancelled: false
    };
    let lastError: string | null = null;
    let total = 0;
    try {
      throwIfCancelled(signal);
      let page = this.roms.queryLibrary(query);
      total = page.total;
      while (page.items.length > 0) {
        for (const entry of page.items) {
          throwIfCancelled(signal);
          try {
            if (!(await this.enrich(entry, provider, artwork, signal, receipt))) {
              receipt.unresolved++;
            }
          } catch (error) {
            throwIfCancelled(signal);
            receipt.errors++;
            lastError = `${entry.name}: ${String(error)}`;
          }
          receipt.processed++;
          reportProgress({ ...receipt, total, title: entry.name, lastError });
          if (receipt.processed % 50 === 0) {
            await setImmediate();
          }
        }
        throwIfCancelled(signal);
        if (receipt.processed >= total) {
          break;
        }
        page = this.roms.queryLibrary({ ...query, offset: receipt.processed });
      }
    } catch (error) {
      if (!signal.aborted) {
        throw error;
      }
      receipt.cancelled = true;
    }
    return receipt;
  }

  private async enrich(
    entry: LibraryEntry,
    provider: MetadataProvider,
    artwork: ArtworkProvider,
    signal: AbortSignal,
    receipt: EnrichmentReceipt
  ): Promise<boolean> {
    const identity = romSearchIdentity(entry);
    let saved = entry.metadata;
    let hasMetadata = !!saved && saved.provider !== PROVISIONAL_METADATA_SOURCE;
    let metadataError: unknown;
    if (!hasMetadata && identity.title) {
      try {
        const candidates = await provider.search({
          query: identity.title,
          system: identity.system,
          exact: true
        });
        throwIfCancelled(signal);
        // Never select the first of several equally plausible matches.
        if (candidates.length === 1 && candidates[0].title.toLowerCase() === identity.title.toLowerCase()) {
          const candidate = candidates[0];
          const metadata = await provider.getMetadata(candidate.id);
          throwIfCancelled(signal);
          if (metadata && metadata.title.toLowerCase() === candidate.title.toLowerCase()) {
            saved = this.metadata.saveMetadata(entry.id, {
              ...metadata,
              provider: provider.id,
              providerId: candidate.id
            });
            hasMetadata = true;
            receipt.metadataAdded++;
          }
        }
      } catch (error) {
        throwIfCancelled(signal);
        metadataError = error;
      }
    }
    if (!saved?.artworkId && identity.title) {
      const artworkId = await artwork.getCover(identity, signal);
      throwIfCancelled(signal);
      if (artworkId) {
        const input: GameMetadataInput = saved ?? {
          title: identity.title,
          description: '',
          released: '',
          developer: '',
          publisher: '',
          genre: '',
          provider: PROVISIONAL_METADATA_SOURCE,
          providerId: null,
          providerSlug: null
        };
        saved = this.metadata.saveMetadata(entry.id, { ...input, artworkId });
        receipt.coversAdded++;
      }
    }
    if (metadataError !== undefined) {
      throw metadataError;
    }
    return hasMetadata && !!saved?.artworkId;
  }
}
