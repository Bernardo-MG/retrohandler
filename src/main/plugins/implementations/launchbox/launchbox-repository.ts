import type { MetadataCandidate } from '../../../../contracts/plugins/metadata';

export interface LaunchBoxGame {
  id: number;
  title: string;
  platform: string;
  released: string;
  description: string;
  developer: string;
  publisher: string;
  genre: string;
}

export interface LaunchBoxImportRepository {
  beginLaunchBoxImport(): void;
  addLaunchBoxGame(game: LaunchBoxGame): void;
  finishLaunchBoxImport(): number;
  abortLaunchBoxImport(): void;
}

/** Numeric catalogue matches stay inside the LaunchBox adapter. */
export type LaunchBoxMatch = Omit<MetadataCandidate, 'id'> & { id: number };

export interface LaunchBoxRepository extends LaunchBoxImportRepository {
  searchLaunchBox(query: string, system: string): LaunchBoxMatch[];
  getLaunchBoxGame(id: number): LaunchBoxGame | null;
}
