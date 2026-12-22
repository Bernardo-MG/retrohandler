import { ARTWORK_TYPES, type ArtworkType, type RomArtwork } from '../../../domain/model/rom-artwork';
import { type MetadataUpdateMode } from '../../../domain/model/rom-metadata';
import type { CollectionArtworkRepository } from '../../../domain/repositories/artwork';
import { isImageId } from '../../components/images';
import type { QueryExecutor } from '../../components/sqlite';

/** Artwork is associated with a ROM independently of its descriptive metadata. */
export class SqliteCollectionArtworkRepository implements CollectionArtworkRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public list(romId: string): RomArtwork[] {
    this.requireRom(romId);
    return this.executor
      .findAll<RomArtwork>('collection-artwork.list', romId)
      .map(({ type, filename }) => ({ type, filename }));
  }

  public assign(
    romId: string,
    type: ArtworkType,
    filename: string,
    mode: MetadataUpdateMode = 'replace'
  ): boolean {
    this.validateType(type);
    if (!isImageId(filename)) {
      throw new Error('Invalid artwork filename.');
    }
    if (mode !== 'replace' && mode !== 'fill-missing') {
      throw new Error('Invalid artwork update mode.');
    }
    return this.executor.transaction(() => {
      this.requireRom(romId);
      const query = mode === 'replace' ? 'collection-artwork.assign' : 'collection-artwork.fillMissing';
      return this.executor.execute(query, romId, type, filename) > 0;
    });
  }

  public remove(romId: string, type: ArtworkType): boolean {
    this.validateType(type);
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

  private validateType(type: ArtworkType): void {
    if (!ARTWORK_TYPES.includes(type)) {
      throw new Error('Unsupported artwork type.');
    }
  }

  private requireRom(romId: string): void {
    if (!this.executor.findOne('collection.findRom', romId)) {
      throw new Error('ROM not found in the collection.');
    }
  }
}
