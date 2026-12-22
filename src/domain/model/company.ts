import { optionalMetadataText } from './rom-metadata';

export interface Company {
  id: number;
  name: string;
}

/** Compare normalized Unicode spellings, keeping the display name of the first occurrence. */
export function companyName(value: string): string {
  const name = optionalMetadataText(value)?.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (!name) {
    throw new Error('Company name must not be empty.');
  }
  return name;
}

export function companyKey(name: string): string {
  return companyName(name).toLowerCase().normalize('NFKC');
}
