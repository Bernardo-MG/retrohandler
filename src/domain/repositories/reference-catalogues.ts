import type { ReferenceCatalogues } from '../model/reference-catalogues';

export interface ReferenceCatalogueReader {
  referenceCatalogues(): ReferenceCatalogues;
}
