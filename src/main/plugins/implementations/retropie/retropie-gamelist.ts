import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import { GameListDocument, GameListMerger, type GameListEntry } from '../../../components/emulationstation';
import { retroPiePaths } from './retropie-paths';

export type RetroPieGame = {
  entry: LibraryEntry;
  filename: string;
  image: string | null;
};

/** Convert library metadata to a RetroPie gamelist and preserve existing metadata. */
export class RetroPieGameList {
  constructor(private readonly system: string) {}

  // Match local system-relative paths and standard RetroPie home-directory paths.
  // Do not infer that a game in a different subdirectory is the same ROM.
  public static normalizeGameReference(value: string, system: string): string | null {
    let reference = value.trim();
    const absolute = /^(?:~|\/home\/[^/]+)\/RetroPie\/roms\/([^/]+)\/(.*)$/.exec(reference);
    if (absolute) {
      if (absolute[1] !== system) {
        return null;
      }
      reference = absolute[2];
    }
    if (
      reference.startsWith('/') ||
      reference.startsWith('~') ||
      reference.includes('\\') ||
      /^[A-Za-z]:/.test(reference)
    ) {
      return null;
    }
    const normalizedPath = path.posix.normalize(reference);
    return normalizedPath === '..' || normalizedPath.startsWith('../') ? null : normalizedPath;
  }

  public generateOrMerge(games: readonly RetroPieGame[], previousContent: Buffer | null): Buffer {
    const generated = GameListDocument.fromEntries(games.map((game) => this.toGameListEntry(game)));
    if (previousContent === null) {
      return Buffer.from(generated.toXml(), 'utf8');
    }
    const xml = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(previousContent);
    const existing = GameListDocument.parse(xml);
    const merger = new GameListMerger((value) => RetroPieGameList.normalizeGameReference(value, this.system));
    const fallbackTitles = this.pathsWithFallbackTitles(games);
    return Buffer.from(
      merger.merge(existing, generated, {
        shouldPreserveField: ({ normalizedPath, incoming, existing: fields }) =>
          incoming.tagName === 'name' &&
          fallbackTitles.has(normalizedPath) &&
          fields.some((field) => field.textContent?.trim())
      }),
      'utf8'
    );
  }

  private toGameListEntry({ entry, filename, image }: RetroPieGame): GameListEntry {
    const metadata = entry.metadata;
    return {
      path: `./${filename}`,
      name: metadata?.title?.trim() || entry.identifiedTitle?.trim() || entry.name,
      description: metadata?.description,
      image: image ? `./${retroPiePaths.artwork(image)}` : null,
      released: metadata?.released,
      developer: metadata?.developer,
      publisher: metadata?.publisher,
      genre: metadata?.genre
    };
  }

  private pathsWithFallbackTitles(games: readonly RetroPieGame[]): ReadonlySet<string> {
    return new Set(
      games
        .filter(({ entry }) => !entry.metadata?.title?.trim() && !entry.identifiedTitle?.trim())
        .map((game) => game.filename)
    );
  }
}
