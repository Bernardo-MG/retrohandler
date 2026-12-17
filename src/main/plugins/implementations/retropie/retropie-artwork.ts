import type { ArtworkType } from '../../../../contracts/collection-metadata';
import type { CollectionExportEntry } from '../../../contracts/collection-export';

/** Map the supported artwork roles to EmulationStation fields without inventing image types. */
export class RetroPieArtwork {
  public readonly imageCandidates: readonly string[];
  public readonly marquee: string | null;

  constructor(entry: CollectionExportEntry) {
    const files = new Map(entry.artworks.map(({ type, filename }) => [type, filename]));
    const priority: readonly ArtworkType[] = ['boxart', 'mix', 'screenshot', 'title_screen'];
    this.imageCandidates = [
      ...new Set(priority.map((type) => files.get(type)).filter((id) => id !== undefined))
    ];
    this.marquee = files.get('logo') ?? null;
  }
}
