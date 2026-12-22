import type { Genre } from './genre';
import type { Region } from './region';
import type { Language } from './language';

export interface ReferenceValue {
  code: string;
  name: string;
}

export interface ReferenceCatalogues {
  genres: readonly Genre[];
  regions: readonly Region[];
  languages: readonly Language[];
}
