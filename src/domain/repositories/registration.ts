import type { Rom, DiscoveredRom } from '../model/rom';

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): Rom[];
}
