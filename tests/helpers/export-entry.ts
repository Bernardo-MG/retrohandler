import type { RomExportEntry } from '../../src/main/plugins/capabilities';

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
    entryPoints: [{ id: 1, romId: id, relativePath: entryName, label: null }],
    disks: [],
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
