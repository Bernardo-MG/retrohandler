export type FingerprintAlgorithm = 'crc32' | 'md5' | 'sha1' | 'chd_sha1';

export interface Fingerprint {
  algorithm: FingerprintAlgorithm;
  hash: string;
}
