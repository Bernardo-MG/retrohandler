import type { CollectionRom, DiscoveredRom } from '../../contracts/collection';

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): CollectionRom[];
}
