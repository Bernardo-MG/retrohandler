import type { LibraryExportReader } from '../../src/main/export/library-export-reader';

export function protectedRoots(
  roots: () => string[] = () => []
): Pick<LibraryExportReader, 'protectedRoots'> {
  return { protectedRoots: roots };
}
