import type { RomExportEntry } from '../../src/main/contracts/library-export';

export function exportEntry(
  path: string,
  entryName: string,
  id: string,
  systemId = 'nes',
  title = entryName
): RomExportEntry {
  return {
    id,
    systemId,
    title,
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
