import path from 'node:path';
import { GameListDocument, GameListMerger, type GameListEntry } from '../../../components/emulationstation';
import { retroPiePaths } from './retropie-paths';
import { RetroPieReference, type RetroPieInput } from './retropie-reference';

const RETROPIE_ROM_REFERENCE = /^(?:~|\/home\/[^/]+)\/RetroPie\/roms\/([^/]+)\/(.*)$/;
const UNSUPPORTED_REFERENCE = /^(?:[/~]|[A-Za-z]:)|\\/;

export type RetroPieGame = {
  entry: RetroPieInput;
  image: string | null;
  marquee?: string | null;
};

/** Convert library metadata to a RetroPie gamelist and preserve existing metadata. */
export class RetroPieGameList {
  constructor(private readonly folder: string) {}

  public generate(games: readonly RetroPieGame[]): string {
    return this.createDocument(games).toXml();
  }

  public merge(games: readonly RetroPieGame[], previousXml: string): string {
    const generated = this.createDocument(games);
    const existing = GameListDocument.parse(previousXml);
    const merger = new GameListMerger((value) => this.normalizeGameReference(value));
    const fallbackTitles = new Set(
      games.flatMap(({ entry }) =>
        'filename' in entry && !entry.metadata?.title?.trim() && !entry.identifiedTitle?.trim()
          ? [entry.filename]
          : []
      )
    );
    return merger.merge(existing, generated, {
      shouldPreserveField: ({ normalizedPath, incoming, existing: fields }) =>
        incoming.tagName === 'name' &&
        fallbackTitles.has(normalizedPath) &&
        fields.some((field) => field.textContent?.trim())
    });
  }

  private createDocument(games: readonly RetroPieGame[]): GameListDocument {
    return GameListDocument.fromEntries(games.map((game) => this.toGameListEntry(game)));
  }

  // Match local folder-relative paths and standard RetroPie home-directory paths.
  // Keep nested paths distinct from folder-root ROMs.
  private normalizeGameReference(value: string): string | null {
    const trimmed = value.trim();
    const absolute = RETROPIE_ROM_REFERENCE.exec(trimmed);
    if (absolute && absolute[1] !== this.folder) {
      return null;
    }
    const reference = absolute ? absolute[2] : trimmed;
    if (UNSUPPORTED_REFERENCE.test(reference)) {
      return null;
    }
    const normalized = path.posix.normalize(reference).replace(/\/$/, '');
    return !normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../')
      ? null
      : normalized;
  }

  private toGameListEntry({ entry, image, marquee }: RetroPieGame): GameListEntry {
    if ('entryName' in entry) {
      const reference = new RetroPieReference(entry);
      const metadata = entry.metadata;
      return {
        kind: reference.kind,
        path: `./${reference.name}`,
        name: entry.title,
        description: metadata.description ?? undefined,
        image: image ? `./${retroPiePaths.artwork(image)}` : null,
        marquee: marquee ? `./${retroPiePaths.artwork(marquee)}` : null,
        players: metadata.maxPlayers === null ? undefined : String(metadata.maxPlayers),
        released: metadata.releaseDate ?? undefined,
        developer: metadata.developers.join(', '),
        publisher: metadata.publishers.join(', '),
        genre: metadata.genreNames.join(', ')
      };
    }
    const metadata = entry.metadata;
    return {
      path: `./${entry.filename}`,
      name: metadata?.title?.trim() || entry.identifiedTitle?.trim() || entry.name,
      description: metadata?.description,
      image: image ? `./${retroPiePaths.artwork(image)}` : null,
      released: metadata?.released,
      developer: metadata?.developer,
      publisher: metadata?.publisher,
      genre: metadata?.genre
    };
  }
}
