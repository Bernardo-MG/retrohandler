import type { CollectionExportLibrary } from '../../src/main/contracts/collection-export';

export function protectedRoots(
  roots: () => string[] = () => []
): Pick<CollectionExportLibrary, 'protectedRoots'> {
  return { protectedRoots: roots };
}
