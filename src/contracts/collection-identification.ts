export type {
  Completeness,
  DatComparison,
  CollectionIdentification,
  CollectionIdentificationStatus,
  CompletenessStatus,
  DatCatalogueReceipt
} from '../domain/identification';
export { COLLECTION_IDENTIFICATION_STATUSES, COMPLETENESS_STATUSES } from '../domain/identification';

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}
