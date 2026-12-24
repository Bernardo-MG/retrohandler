import type { ReferenceCatalogues } from '../model/rom-metadata';

export interface ReferenceCatalogueReader {
  referenceCatalogues(): ReferenceCatalogues;
}
