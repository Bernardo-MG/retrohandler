import { isRecord, isText } from './validation';

/** Identifies an indexed ROM without depending on its physical location. */
export interface RomTarget {
  romId: string;
}

export const IDENTIFICATION_STATUSES = [
  'pending',
  'verified',
  'probable',
  'ambiguous',
  'unknown',
  'unsupported',
  'error'
] as const;

export type IdentificationStatus = (typeof IDENTIFICATION_STATUSES)[number];

export const LIBRARY_SORTS = ['name', 'system', 'bytes'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export function isRomTarget(value: unknown): value is RomTarget {
  return isRecord(value) && isText(value.romId, 128) && value.romId.length > 0 && !value.romId.includes('\0');
}
