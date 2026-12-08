const artworkDirectory = 'images';

/** POSIX paths relative to the export root or, for artwork, to a system directory. */
export const retroPiePaths = {
  system: (systemId: string) => `roms/${systemId}`,
  artworkDirectory,
  artwork: (id: string) => `${artworkDirectory}/${id}`,
  gamelist: 'gamelist.xml'
} as const;
