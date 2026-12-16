import path from 'node:path';
import type { DatEntry, ParsedDat } from '../../contracts/identification';
import { LogiqxReader, type DatVisitor } from './logiqx-reader';

/** Read the existing identification projection from a Logiqx DAT. */
export class DatReader {
  constructor(private readonly reader = new LogiqxReader()) {}

  public async read(filename: string): Promise<ParsedDat> {
    const catalogue: ParsedDat = {
      name: path.basename(filename).trim().slice(0, 250) || 'Imported DAT',
      entries: []
    };
    await this.reader.read(filename, this.visitor(catalogue));
    return this.finish(catalogue);
  }

  public parse(xml: string): ParsedDat {
    const catalogue: ParsedDat = { name: 'Imported DAT', entries: [] };
    this.reader.parse(xml, this.visitor(catalogue));
    return this.finish(catalogue);
  }

  private visitor(catalogue: ParsedDat): DatVisitor {
    return {
      name: (name) => { catalogue.name = name; },
      game: (attributes) => (kind, fields) => {
        if (kind === 'rom' && attributes.name) {
          const entry = this.parseRom(attributes.name, fields);
          if (entry) {
            catalogue.entries.push(entry);
          }
        }
      }
    };
  }

  private finish(catalogue: ParsedDat): ParsedDat {
    if (!catalogue.entries.length) {
      throw new Error('No supported ROM hashes found in DAT.');
    }
    return catalogue;
  }

  private parseRom(game: string, fields: Readonly<Record<string, string>>): DatEntry | null {
    const size = Number(fields.size);
    if (!fields.name || !/^[0-9]+$/.test(fields.size ?? '') || !Number.isSafeInteger(size) || size < 0) {
      return null;
    }
    const crc32 = readDigest(fields.crc, 8);
    const md5 = readDigest(fields.md5, 32);
    const sha1 = readDigest(fields.sha1, 40);
    if (!crc32 && !md5 && !sha1) {
      return null;
    }
    return { game, file: fields.name, size, crc32, md5, sha1 };
  }
}

function readDigest(value: string | undefined, length: number): string | null {
  return value && new RegExp(`^[0-9a-f]{${length}}$`, 'i').test(value) ? value.toLowerCase() : null;
}
