export type { Completeness, CompletenessStatus } from '../domain/services/completeness-result';
export type {
  DatComparison,
  Identification,
  IdentificationStatus
} from '../domain/services/identification-result';
export { IDENTIFICATION_STATUSES } from '../domain/services/identification-result';
export { COMPLETENESS_STATUSES } from '../domain/services/completeness-result';

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}

export interface DatCatalogueReceipt {
  id: number;
  name: string;
  games: number;
  entries: number;
}
