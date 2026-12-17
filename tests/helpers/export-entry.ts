import type { CollectionExportEntry } from '../../src/main/contracts/collection-export';

export function exportEntry(
  path: string,
  entryName: string,
  id: string,
  systemId = 'nes',
  title = entryName
): CollectionExportEntry {
  return {
    id,
    gameId: null,
    systemId,
    title,
    version: null,
    path,
    entryName,
    files: [{ relativePath: '.', filename: entryName }],
    artworks: [],
    metadata: {
      description: null,
      releaseDate: null,
      maxPlayers: null,
      developers: [],
      publishers: [],
      genreNames: []
    }
  };
}
