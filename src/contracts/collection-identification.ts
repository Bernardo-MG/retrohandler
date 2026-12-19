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

export type { DatCatalogueReceipt, FileInspection } from '../domain/identification';

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}
