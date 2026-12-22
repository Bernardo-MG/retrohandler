import { optionalMetadataText } from './metadata-values';

export function gameTitle(title: string): string {
  const name = optionalMetadataText(title);
  if (!name) {
    throw new Error('Game title must not be empty.');
  }
  return name;
}
