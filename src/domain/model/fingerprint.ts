export type FingerprintAlgorithm = 'crc32' | 'md5' | 'sha1' | 'chd_sha1';

export interface Fingerprint {
  algorithm: FingerprintAlgorithm;
  hash: string;
}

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

export function isStrongFingerprint(algorithm: FingerprintAlgorithm): boolean {
  // CHD SHA-1 is declared in the container header, not recomputed from its data.
  return algorithm === 'sha1' || algorithm === 'md5';
}
