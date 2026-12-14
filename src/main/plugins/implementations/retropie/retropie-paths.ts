const artworkDirectory = 'images';

/** POSIX paths relative to the export root or, for artwork, to a destination folder. */
export const retroPiePaths = {
  folder: (folder: string) => `roms/${folder}`,
  artworkDirectory,
  artwork: (id: string) => `${artworkDirectory}/${id}`,
  gamelist: 'gamelist.xml'
} as const;
