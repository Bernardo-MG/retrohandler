import type { StreamFingerprint } from '../../components/hashing/content-fingerprint';
import { type FingerprintData, normalizeFingerprints } from '../../../domain/model/fingerprint';

export function streamFingerprints(value: StreamFingerprint): FingerprintData[] {
  return normalizeFingerprints([
    { algorithm: 'crc32', hash: value.crc32 },
    { algorithm: 'md5', hash: value.md5 },
    { algorithm: 'sha1', hash: value.sha1 }
  ]);
}
