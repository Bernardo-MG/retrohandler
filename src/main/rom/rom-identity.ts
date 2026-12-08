import { sha256 } from '../components/hashing/sha256';

/** A stable ROM identity within a ROM source, including nested and overlapping sources. */
export function romId(source: string, folder: string, filename: string): string {
  return sha256(Buffer.from(JSON.stringify([source, folder, filename])));
}
