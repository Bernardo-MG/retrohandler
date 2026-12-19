import type { InspectionStatus } from './collection';
import type { InspectedContent } from '../domain/identification';
export type {
  FingerprintAlgorithm,
  Fingerprint,
  DatEntryDefinition,
  DatGameDefinition,
  CollectionDat,
  InspectedContent,
  StoredContent,
  StoredDatEntry,
  StoredDatGame,
  ContentMatch,
  Completeness,
  DatComparison,
  CollectionIdentification,
  FileObservation,
  InspectionTarget,
  CollectionIdentificationStatus,
  CompletenessStatus
} from '../domain/identification';
export { COLLECTION_IDENTIFICATION_STATUSES, COMPLETENESS_STATUSES } from '../domain/identification';

export interface DatCatalogueReceipt {
  id: number;
  name: string;
  games: number;
  entries: number;
}

export interface FileInspection {
  bytes: number;
  modifiedAt: number | null;
  status: Exclude<InspectionStatus, 'pending'>;
  contents: readonly InspectedContent[];
}

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}
