/** POSIX paths relative to the export root or, for artwork, to a system directory. */
export const retroPiePaths = {
  system: (system: string) => `roms/${system}`,
  artwork: (id: string) => `images/${id}`,
  gamelist: 'gamelist.xml'
} as const;
