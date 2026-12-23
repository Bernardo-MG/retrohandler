import type { RomData } from '../../domain/model/rom';

/** A scanner supplies an entry and the absolute paths of its associated files. */
export interface DiscoveredRom {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): RomData[];
}
