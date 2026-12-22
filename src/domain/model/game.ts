import { optionalMetadataText } from './rom-metadata';
export interface Game {
  id: number;
  title: string;
}

export function gameTitle(title: string): string {
  const name = optionalMetadataText(title);
  if (!name) {
    throw new Error('Game title must not be empty.');
  }
  return name;
}
