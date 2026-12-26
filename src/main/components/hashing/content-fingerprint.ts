import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';

export interface StreamFingerprint {
  crc32: string;
  md5: string;
  sha1: string;
  size: number;
}

export interface FileFingerprint extends StreamFingerprint {
  modifiedMs: number;
}

/** One incremental fingerprint calculation, without retaining its input. */
export class ContentFingerprint {

  private crc = 0;
  private readonly md5 = createHash('md5');
  private readonly sha1 = createHash('sha1');
  private bytes = 0;

  // Public methods

  /** Finalize this calculation; like Node's Hash.digest(), call once. */
  public digest(): StreamFingerprint {
    return {
      crc32: this.crc.toString(16).padStart(8, '0'),
      md5: this.md5.digest('hex'),
      sha1: this.sha1.digest('hex'),
      size: this.bytes
    };
  }

  public update(content: Uint8Array): void {
    this.crc = crc32(content, this.crc);
    this.md5.update(content);
    this.sha1.update(content);
    this.bytes += content.length;
  }

}
