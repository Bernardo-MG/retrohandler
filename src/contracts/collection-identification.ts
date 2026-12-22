export type { Completeness, CompletenessStatus } from '../domain/model/completeness';
export type { DatComparison, Identification, IdentificationStatus } from '../domain/model/identification';
export type { DatCatalogueReceipt } from '../domain/model/dat-catalogue';
export { COLLECTION_IDENTIFICATION_STATUSES } from '../domain/model/identification';
export { COMPLETENESS_STATUSES } from '../domain/model/completeness';

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}
