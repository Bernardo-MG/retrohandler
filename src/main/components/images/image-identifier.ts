import { sha256 } from '../hashing/sha256';
import { requireImageFormat } from './image-validation';

export { isImageId } from '../../../domain/model/image-identity';

/** Preserve content addresses independently of a cache's size or retention policy. */
export function createImageId(bytes: Buffer): string {
  const { extension } = requireImageFormat(bytes);
  return `${sha256(bytes)}.${extension}`;
}
