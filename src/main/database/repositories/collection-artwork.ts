import { RomArtwork, type ArtworkType, type RomArtworkData } from '../../../domain/model/rom-artwork';
import { type MetadataUpdateMode } from '../../../domain/model/rom-metadata';
import type { CollectionArtworkRepository } from '../../../domain/repositories/artwork';
import type { QueryExecutor } from '../../components/sqlite';

/** Artwork is associated with a ROM independently of its descriptive metadata. */
export class SqliteCollectionArtworkRepository implements CollectionArtworkRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public list(romId: string): RomArtworkData[] {
    this.requireRom(romId);
    return this.executor
      .findAll<RomArtworkData>('collection-artwork.list', romId)
      .map(({ type, filename }) => {
        const artwork = new RomArtwork(type, filename);
        return { type: artwork.type, filename: artwork.filename };
      });
  }

  public assign(
    romId: string,
    type: ArtworkType,
    filename: string,
    mode: MetadataUpdateMode = 'replace'
  ): boolean {
    const artwork = new RomArtwork(type, filename);
    if (mode !== 'replace' && mode !== 'fill-missing') {
      throw new Error('Invalid artwork update mode.');
    }
    return this.executor.transaction(() => {
      this.requireRom(romId);
      const query = mode === 'replace' ? 'collection-artwork.assign' : 'collection-artwork.fillMissing';
      return this.executor.execute(query, romId, artwork.type, artwork.filename) > 0;
    });
  }

  public remove(romId: string, type: ArtworkType): boolean {
    RomArtwork.requireType(type);
    return this.executor.transaction(() => {
      this.requireRom(romId);
      return this.executor.execute('collection-artwork.remove', romId, type) > 0;
    });
  }

  public getReferencedArtworkIds(): Set<string> {
    return new Set(
      this.executor
        .findAll<{ filename: string }>('collection-artwork.referencedFilenames')
        .map(({ filename }) => filename)
    );
  }

  private requireRom(romId: string): void {
    if (!this.executor.findOne('collection.findRom', romId)) {
      throw new Error('ROM not found in the collection.');
    }
  }
}
