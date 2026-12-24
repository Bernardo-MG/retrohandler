import type { LibraryExportReader } from '../../src/main/contracts/library-export';

export function protectedRoots(
  roots: () => string[] = () => []
): Pick<LibraryExportReader, 'protectedRoots'> {
  return { protectedRoots: roots };
}
