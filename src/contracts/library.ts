export const LIBRARY_SORTS = ['title', 'system', 'bytes'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];
