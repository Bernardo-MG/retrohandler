import { sha256 } from '../components/hashing/sha256';

/** A stable ROM identity within a collection, including nested and overlapping collections. */
export function romId(collection: string, folder: string, filename: string): string {
  return sha256(Buffer.from(JSON.stringify([collection, folder, filename])));
}
