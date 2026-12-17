import type { StreamFingerprint } from '../../components/hashing/content-fingerprint';
import type { Fingerprint, FingerprintAlgorithm } from '../../../contracts/collection-identification';

const LENGTHS: Readonly<Record<FingerprintAlgorithm, number>> = {
  crc32: 8,
  md5: 32,
  sha1: 40,
  chd_sha1: 40
};

export function normalizeFingerprints(values: readonly Fingerprint[]): Fingerprint[] {
  if (values.length > 1 && values.some(({ algorithm }) => algorithm === 'chd_sha1')) {
    throw new Error('CHD and raw fingerprints describe different content representations.');
  }
  const algorithms = new Set<FingerprintAlgorithm>();
  return values.map(({ algorithm, hash }) => {
    if (
      !Object.hasOwn(LENGTHS, algorithm) ||
      typeof hash !== 'string' ||
      hash.length !== LENGTHS[algorithm] ||
      !/^[0-9a-f]+$/i.test(hash) ||
      algorithms.has(algorithm)
    ) {
      throw new Error(`Invalid or duplicate ${algorithm} fingerprint.`);
    }
    algorithms.add(algorithm);
    return { algorithm, hash: hash.toLowerCase() };
  });
}

export function streamFingerprints(value: StreamFingerprint): Fingerprint[] {
  return normalizeFingerprints([
    { algorithm: 'crc32', hash: value.crc32 },
    { algorithm: 'md5', hash: value.md5 },
    { algorithm: 'sha1', hash: value.sha1 }
  ]);
}

export function isStrongFingerprint(algorithm: FingerprintAlgorithm): boolean {
  // CHD SHA-1 is declared in the container header, not recomputed from its data.
  return algorithm === 'sha1' || algorithm === 'md5';
}
