import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import { GameListDocument, GameListMerger, type GameListEntry } from '../../../components/emulationstation';
import { retroPiePaths } from './retropie-paths';

const RETROPIE_ROM_REFERENCE = /^(?:~|\/home\/[^/]+)\/RetroPie\/roms\/([^/]+)\/(.*)$/;
const UNSUPPORTED_REFERENCE = /^(?:[/~]|[A-Za-z]:)|\\/;

export type RetroPieGame = {
  entry: LibraryEntry;
  image: string | null;
};

/** Convert library metadata to a RetroPie gamelist and preserve existing metadata. */
export class RetroPieGameList {
  constructor(private readonly systemId: string) {}

  public generateOrMerge(games: readonly RetroPieGame[], previousContent: Buffer | null): Buffer {
    const generated = GameListDocument.fromEntries(games.map((game) => this.toGameListEntry(game)));
    if (previousContent === null) {
      return Buffer.from(generated.toXml(), 'utf8');
    }
    const xml = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(previousContent);
    const existing = GameListDocument.parse(xml);
    const merger = new GameListMerger((value) => this.normalizeGameReference(value));
    const fallbackTitles = new Set(
      games
        .filter(({ entry }) => !entry.metadata?.title?.trim() && !entry.identifiedTitle?.trim())
        .map(({ entry }) => entry.filename)
    );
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

  // Match local system-relative paths and standard RetroPie home-directory paths.
  // Keep nested paths distinct from system-root ROMs.
  private normalizeGameReference(value: string): string | null {
    const trimmed = value.trim();
    const absolute = RETROPIE_ROM_REFERENCE.exec(trimmed);
    if (absolute && absolute[1] !== this.systemId) {
      return null;
    }
    const reference = absolute ? absolute[2] : trimmed;
    if (UNSUPPORTED_REFERENCE.test(reference)) {
      return null;
    }
    const normalized = path.posix.normalize(reference);
    return normalized === '..' || normalized.startsWith('../') ? null : normalized;
  }

  private toGameListEntry({ entry, image }: RetroPieGame): GameListEntry {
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
