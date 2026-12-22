import type { StreamFingerprint } from '../../components/hashing/content-fingerprint';
import type { Fingerprint } from '../../../domain/model/fingerprint';
import { normalizeFingerprints } from '../../../domain/services/fingerprints';

export function streamFingerprints(value: StreamFingerprint): Fingerprint[] {
  return normalizeFingerprints([
    { algorithm: 'crc32', hash: value.crc32 },
    { algorithm: 'md5', hash: value.md5 },
    { algorithm: 'sha1', hash: value.sha1 }
  ]);
}
