import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { addAbortSignal, type Readable } from 'node:stream';
import { readAtMost } from '../../components/filesystem/binary-reader';
import { RegularFileIdentity } from '../../components/filesystem/regular-file-identity';
import { StreamSizeVerifier } from '../../components/streams/stream-size-verifier';
import type { FingerprintData } from '../../../domain/model/fingerprint';
import { throwIfCancelled } from '../../components/cancellation';

const MAX_HEADER_BYTES = 124;

/** Read only the declared combined data/metadata SHA-1 of CHD v4 and v5. */
export class ChdFingerprintReader {

  // Public methods

  public async readFile(
    identity: RegularFileIdentity,
    signal?: AbortSignal
  ): Promise<FingerprintData | null> {
    throwIfCancelled(signal);
    const handle = await open(identity.filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const opened = await handle.stat();
      if (!RegularFileIdentity.sameVersion(identity.stats, opened)) {
        throw new Error('CHD changed during inspection.');
      }
      const header = await readAtMost(handle, MAX_HEADER_BYTES, 0);
      if (!RegularFileIdentity.sameVersion(opened, await handle.stat())) {
        throw new Error('CHD changed during inspection.');
      }
      await identity.assertUnchanged('CHD changed during inspection.');
      throwIfCancelled(signal);
      return this.parse(header, opened.size);
    } finally {
      await handle.close();
    }
  }

  /** Exhaust the archive entry and verify its advertised size, retaining only the CHD header. */
  public async readStream(
    stream: Readable,
    bytes: number,
    signal?: AbortSignal
  ): Promise<FingerprintData | null> {
    throwIfCancelled(signal);
    if (signal) {
      addAbortSignal(signal, stream);
    }
    const verifier = new StreamSizeVerifier(bytes, {
      invalidSize: 'Invalid CHD entry size.',
      invalidChunk: 'Invalid CHD entry data.',
      oversized: 'CHD entry exceeds advertised size.',
      truncated: 'Truncated CHD entry.'
    });
    const header = Buffer.alloc(MAX_HEADER_BYTES);
    let received = 0;
    for await (const chunk of stream) {
      throwIfCancelled(signal);
      const data = verifier.accept(chunk);
      const prefix = data.subarray(0, MAX_HEADER_BYTES - received);
      header.set(prefix, received);
      received += prefix.length;
    }
    verifier.assertComplete();
    throwIfCancelled(signal);
    return this.parse(header.subarray(0, received), bytes);
  }

  // Private methods

  private parse(header: Buffer, bytes: number): FingerprintData | null {
    if (header.length < 16 || header.toString('ascii', 0, 8) !== 'MComprHD') {
      throw new Error('Invalid CHD header.');
    }
    const version = header.readUInt32BE(12);
    // V3 has a raw-data SHA-1 rather than the combined data/metadata digest.
    if (version !== 4 && version !== 5) {
      return null;
    }
    const length = version === 4 ? 108 : 124;
    if (header.readUInt32BE(8) !== length || header.length < length || bytes <= length) {
      throw new Error('Invalid or truncated CHD header.');
    }
    const logicalBytes = header.readBigUInt64BE(version === 4 ? 28 : 32);
    const hunkBytes = header.readUInt32BE(version === 4 ? 44 : 56);
    if (logicalBytes === 0n || hunkBytes === 0 || (version === 5 && header.readUInt32BE(60) === 0)) {
      throw new Error('Invalid CHD dimensions.');
    }
    const offset = version === 4 ? 48 : 84;
    const hash = header.subarray(offset, offset + 20).toString('hex');
    return /^0+$/.test(hash) ? null : { algorithm: 'chd_sha1', hash };
  }

}
