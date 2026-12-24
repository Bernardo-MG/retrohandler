export const LIBRARY_SORTS = ['title', 'system', 'bytes'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export interface SystemCount {
  systemId: string;
  count: number;
}
