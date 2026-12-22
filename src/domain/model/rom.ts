/** A logical release, independent of its physical files and optional game grouping. */
export interface Rom {
  id: string;
  gameId: number | null;
  systemId: string;
  title: string;
  version: string | null;
  path: string;
  entryName: string;
}

/** A scanner supplies an entry and the absolute paths of its associated files. */
export interface DiscoveredRom {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}
