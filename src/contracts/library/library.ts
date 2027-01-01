export const LIBRARY_SORTS = ['title', 'system'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];
