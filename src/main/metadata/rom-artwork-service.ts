import {
  ARTWORK_TYPES,
  RomArtwork,
  type ArtworkType,
  type RomArtworkData
} from '../../domain/model/rom-artwork';
import type { MetadataUpdateMode } from '../../domain/services/metadata-update-data';
import type { ArtworkCandidate } from '../../contracts/metadata/rom-metadata';
import type { CoverLookup, CoverSearch } from '../../contracts/plugins/artwork';
import type { ImageCache } from '../components/images';
import { isImageId } from '../../domain/model/image-identity';
import type { RomArtworkRepository } from '../../domain/repositories/artwork';
import type { ArtworkProvider } from '../plugins/capabilities';
import { throwIfCancelled } from '../components/cancellation';

/** Assign only validated content addresses; the cache owns the image files. */
export class RomArtworkService {

  constructor(
    private readonly repository: RomArtworkRepository,
    private readonly cache: Pick<ImageCache, 'read'>
  ) {}

  // Public methods

  public async assign(
    romId: string,
    type: ArtworkType,
    filename: string,
    mode: MetadataUpdateMode = 'replace',
    signal?: AbortSignal
  ): Promise<boolean> {
    throwIfCancelled(signal);
    let artwork: RomArtwork;
    try {
      artwork = new RomArtwork(type, filename);
    } catch {
      throw new Error('Invalid artwork assignment.');
    }
    await this.cache.read(artwork.filename);
    throwIfCancelled(signal);
    return this.repository.assign(romId, artwork.type, artwork.filename, mode);
  }

  public list(romId: string): RomArtworkData[] {
    return this.repository.list(romId).map(({ type, filename }) => ({ type, filename }));
  }

  public async lookup(
    provider: ArtworkProvider,
    query: CoverLookup & { type: ArtworkType },
    signal?: AbortSignal
  ): Promise<string | null> {
    this.requireSupportedType(provider, query.type);
    throwIfCancelled(signal);
    const filename = await provider.getCover(query, signal);
    throwIfCancelled(signal);
    if (filename !== null && !isImageId(filename)) {
      throw new Error('Provider returned an invalid artwork filename.');
    }
    return filename;
  }

  public remove(romId: string, type: ArtworkType): boolean {
    return this.repository.remove(romId, type);
  }

  public async search(
    provider: ArtworkProvider,
    query: CoverSearch & { type: ArtworkType }
  ): Promise<ArtworkCandidate[]> {
    this.requireSupportedType(provider, query.type);
    const results = await provider.search(query);
    return results.map(({ title, artworkId }) => {
      if (!isImageId(artworkId)) {
        throw new Error('Provider returned an invalid artwork filename.');
      }
      return { title, type: query.type, filename: artworkId };
    });
  }

  // Private methods

  private requireSupportedType(provider: ArtworkProvider, type: ArtworkType): void {
    if (!ARTWORK_TYPES.includes(type) || !provider.artworkTypes?.includes(type)) {
      throw new Error(`Unsupported artwork type: ${type}.`);
    }
  }

}
