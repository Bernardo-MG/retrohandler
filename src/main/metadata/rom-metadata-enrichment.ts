import type { RomEnrichmentProgress, RomEnrichmentResult } from '../../contracts/library/library-api';
import { setImmediate } from 'node:timers/promises';
import { METADATA_FIELDS } from '../../domain/services/metadata-update-data';
import type { RomMetadataDetails } from '../../contracts/metadata/rom-metadata';
import type { ArtworkType } from '../../domain/model/rom-artwork';
import type { ReferenceCatalogues } from '../../domain/model/reference-catalogues';
import type { CoverLookup } from '../../contracts/plugins/artwork';
import { romTitleTags } from '../../domain/services/rom-search-identity';
import type { RomMetadataEditor } from './metadata-editor-port';
import type { ArtworkProvider, MetadataProvider, MetadataCatalogueManager } from '../plugins/capabilities';
import { throwIfCancelled } from '../components/cancellation';
import type { RomArtworkService } from './rom-artwork-service';
import { providerMetadataPatch } from './provider-metadata';

export interface RomMetadataEnrichmentOptions {
  metadata?: MetadataProvider;
  catalogue?: MetadataCatalogueManager;
  artwork?: ArtworkProvider;
  artworkTypes?: readonly ArtworkType[];
  signal?: AbortSignal;
  onProgress?: (progress: RomEnrichmentProgress) => void;
}

function lookupIdentity(metadata: RomMetadataDetails, references: ReferenceCatalogues): CoverLookup {
  const taggedTitle = romTitleTags(metadata.title);
  const entry = romTitleTags(metadata.entryName.replace(/\.[^.]+$/, ''));
  const region = metadata.regions
    .map((code) => references.regions.find((item) => item.code === code)?.name)
    .filter(Boolean)
    .join(', ');
  return {
    system: metadata.systemId,
    title: taggedTitle.title || metadata.title,
    region: region || taggedTitle.region || entry.region,
    revision: metadata.version ?? taggedTitle.revision ?? entry.revision
  };
}

function sameIdentity(left: CoverLookup, right: CoverLookup): boolean {
  return (
    left.system === right.system &&
    left.title === right.title &&
    left.region === right.region &&
    left.revision === right.revision
  );
}

function titleMatches(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Enrich a stable selection by ROM identity, without replacing existing ROM metadata values. */
export class RomMetadataEnrichment {

  constructor(
    private readonly repository: RomMetadataEditor,
    private readonly artwork: RomArtworkService
  ) {}

  // Public methods

  public async run(
    systemId: string | null,
    options: RomMetadataEnrichmentOptions
  ): Promise<RomEnrichmentResult> {
    if (
      options.artwork &&
      (options.artworkTypes ?? (['boxart'] as const)).some(
        (type) => !options.artwork?.artworkTypes?.includes(type)
      )
    ) {
      throw new Error('The artwork provider does not support the selected types.');
    }
    if (options.metadata?.prepareSearch) {
      await options.metadata.prepareSearch(options.signal ?? new AbortController().signal);
    } else if (options.catalogue && (await options.catalogue.getCatalogueStatus()) !== 'available') {
      throw new Error('Refresh the metadata catalogue before enriching ROM metadata.');
    }
    const result: RomEnrichmentResult = {
      processed: 0,
      metadataUpdated: 0,
      artworksAdded: 0,
      unresolved: 0,
      errors: 0,
      cancelled: false
    };
    try {
      throwIfCancelled(options.signal);
      const ids = this.repository.listRomIds(systemId);
      const references = this.repository.referenceCatalogues();
      const types = [...new Set(options.artworkTypes ?? (['boxart'] as const))];
      for (const romId of ids) {
        throwIfCancelled(options.signal);
        let lastError: string | null = null;
        let unresolved = false;
        const initial = this.repository.find(romId);
        if (initial) {
          if (options.metadata && this.hasMissingMetadata(initial)) {
            try {
              const updated = await this.enrichMetadata(
                initial,
                options.metadata,
                references,
                options.signal
              );
              if (updated) {
                result.metadataUpdated++;
              } else {
                unresolved = true;
              }
            } catch (error) {
              throwIfCancelled(options.signal);
              lastError = String(error);
            }
          }
          if (options.artwork) {
            for (const type of types) {
              try {
                const status = await this.enrichArtwork(
                  romId,
                  options.artwork,
                  type,
                  references,
                  options.signal
                );
                if (status === 'added') {
                  result.artworksAdded++;
                } else if (status === 'unresolved') {
                  unresolved = true;
                }
              } catch (error) {
                throwIfCancelled(options.signal);
                lastError = String(error);
              }
            }
          }
        } else {
          unresolved = true;
        }
        if (unresolved) {
          result.unresolved++;
        }
        if (lastError !== null) {
          result.errors++;
        }
        result.processed++;
        options.onProgress?.({ ...result, total: ids.length, romId, lastError });
        if (result.processed % 50 === 0) {
          await setImmediate();
        }
      }
      throwIfCancelled(options.signal);
    } catch (error) {
      if (!options.signal?.aborted) {
        throw error;
      }
      result.cancelled = true;
    }
    return result;
  }

  // Private methods

  private async enrichArtwork(
    romId: string,
    provider: ArtworkProvider,
    type: ArtworkType,
    references: ReferenceCatalogues,
    signal?: AbortSignal
  ): Promise<'present' | 'added' | 'unresolved'> {
    throwIfCancelled(signal);
    const initial = this.repository.find(romId);
    if (!initial || !provider.artworkTypes?.includes(type)) {
      return 'unresolved';
    }
    if (this.artwork.list(romId).some((entry) => entry.type === type)) {
      return 'present';
    }
    const identity = lookupIdentity(initial, references);
    const filename = await this.artwork.lookup(provider, { ...identity, type }, signal);
    const current = this.repository.find(romId);
    if (!filename || !current || !sameIdentity(identity, lookupIdentity(current, references))) {
      return 'unresolved';
    }
    return (await this.artwork.assign(romId, type, filename, 'fill-missing', signal)) ? 'added' : 'present';
  }

  private async enrichMetadata(
    initial: RomMetadataDetails,
    provider: MetadataProvider,
    references: ReferenceCatalogues,
    signal?: AbortSignal
  ): Promise<boolean> {
    const identity = lookupIdentity(initial, references);
    throwIfCancelled(signal);
    const candidates = await provider.search({ query: identity.title, system: identity.system, exact: true });
    throwIfCancelled(signal);
    if (candidates.length !== 1 || !titleMatches(candidates[0].title, identity.title)) {
      return false;
    }
    const candidate = await provider.getMetadata(candidates[0].id);
    throwIfCancelled(signal);
    const current = this.repository.find(initial.romId);
    if (
      !candidate ||
      !titleMatches(candidate.title, candidates[0].title) ||
      !current ||
      !sameIdentity(identity, lookupIdentity(current, references))
    ) {
      return false;
    }
    const updated = this.repository.update(
      current.romId,
      providerMetadataPatch(candidate, references),
      'fill-missing'
    );
    return METADATA_FIELDS.some((field) => JSON.stringify(current[field]) !== JSON.stringify(updated[field]));
  }

  private hasMissingMetadata(metadata: RomMetadataDetails): boolean {
    return METADATA_FIELDS.some(
      (field) => metadata[field] === null || (Array.isArray(metadata[field]) && metadata[field].length === 0)
    );
  }

}
