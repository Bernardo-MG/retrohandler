import type { FingerprintData } from './fingerprint';

export interface DatEntryDefinition {
  filename: string;
  fingerprints: readonly FingerprintData[];
}

export interface DatEntry extends DatEntryDefinition {
  id: number;
}
