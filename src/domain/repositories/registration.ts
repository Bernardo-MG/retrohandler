import type { RomData, DiscoveredRom } from '../model/rom';

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): RomData[];
}
