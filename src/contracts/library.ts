import { isText } from './validation';

export const LIBRARY_SORTS = ['title', 'system', 'bytes'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

/** Validates the ROM identifier accepted by application operations. */
export function isRomId(value: unknown): value is string {
  return isText(value, 128) && value.length > 0 && !value.includes('\0');
}

export interface SystemCount {
  systemId: string;
  count: number;
}
