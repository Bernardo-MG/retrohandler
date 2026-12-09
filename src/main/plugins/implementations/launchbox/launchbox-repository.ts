import type { MetadataCandidate } from '../../../../contracts/plugins/metadata';
import type { LaunchBoxGame } from './launchbox-game';

/** Numeric catalogue matches stay inside the LaunchBox adapter. */
export type LaunchBoxMatch = Omit<MetadataCandidate, 'id'> & { id: number };

export interface LaunchBoxRepository {
  search(query: string, system: string): LaunchBoxMatch[];
  getGame(id: number): LaunchBoxGame | null;
}
