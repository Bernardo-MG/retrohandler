/** Metadata and paths in the EmulationStation document, not library records. */
export type GameListEntry = {
  kind?: 'game' | 'folder';
  path: string;
  name: string;
  description?: string;
  image?: string | null;
  marquee?: string | null;
  players?: string;
  released?: string;
  developer?: string;
  publisher?: string;
  genre?: string;
};
