import type { Fingerprint } from './fingerprint';

export interface DatEntryDefinition {
  filename: string;
  fingerprints: readonly Fingerprint[];
}

export interface DatEntry extends DatEntryDefinition {
  id: number;
}
