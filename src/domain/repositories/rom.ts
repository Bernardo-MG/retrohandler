import type { Rom } from '../model/rom';

/** A logical release and the physical locations to register. */
export interface RomRegistrationInput {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}

export interface RomRepository {
  register(discoveries: readonly RomRegistrationInput[]): Rom[];
  relocate(id: string, directory: string, entryName: string): Rom;
  remove(ids: readonly string[]): number;
  assignSystem(systemId: string, romIds: readonly string[]): number;
}
