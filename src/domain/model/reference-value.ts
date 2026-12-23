import type { Genre } from './genre';
import type { Region } from './region';
import type { Language } from './language';

export interface ReferenceValue {
  readonly code: string;
  readonly name: string;
}

export interface ReferenceCatalogues {
  genres: readonly Genre[];
  regions: readonly Region[];
  languages: readonly Language[];
}

/** Resolve a ROM's reference selection against the authoritative catalogue. */
export function referenceCodes(
  field: 'genres' | 'regions' | 'languages',
  values: readonly string[],
  catalogue: readonly ReferenceValue[]
): readonly string[] {
  if (!Array.isArray(values)) {
    throw new Error(`Invalid ${field}.`);
  }
  const known = new Set(catalogue.map(({ code }) => code));
  const codes = [...new Set(values)];
  for (const code of codes) {
    if (!known.has(code)) {
      throw new Error(`Unknown ${field} code: ${String(code)}`);
    }
  }
  return codes;
}
