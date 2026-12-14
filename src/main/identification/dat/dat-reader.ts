import { open, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { SaxesParser } from 'saxes';
import type { DatEntry, ParsedDat } from '../../contracts/identification';

const MAX_DAT_BYTES = 64 * 1024 * 1024;
const CHUNK_BYTES = 64 * 1024;

/** Read Logiqx DAT records without retaining the source XML or expanding custom entities. */
export class DatReader {
  public async read(filename: string): Promise<ParsedDat> {
    const handle = await open(filename, 'r');
    try {
      await this.validateFile(handle);
      const catalogue: ParsedDat = {
        name: path.basename(filename).trim().slice(0, 250) || 'Imported DAT',
        entries: []
      };
      const parser = this.createParser(catalogue);
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const buffer = Buffer.alloc(CHUNK_BYTES);
      let received = 0;
      while (true) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
        if (!bytesRead) {
          break;
        }
        // Bound the actual read even if the file grows after stat().
        received += bytesRead;
        assertDatSize(received);
        parser.write(decoder.decode(buffer.subarray(0, bytesRead), { stream: true }));
      }
      parser.write(decoder.decode()).close();
      return this.finish(catalogue);
    } finally {
      await handle.close();
    }
  }

  public parse(xml: string): ParsedDat {
    assertDatSize(Buffer.byteLength(xml, 'utf8'));
    const catalogue: ParsedDat = { name: 'Imported DAT', entries: [] };
    this.createParser(catalogue).write(xml).close();
    return this.finish(catalogue);
  }

  private async validateFile(handle: FileHandle): Promise<void> {
    const info = await handle.stat();
    if (!info.isFile()) {
      throw new Error('DAT must be a regular file.');
    }
    assertDatSize(info.size);
  }

  private createParser(catalogue: ParsedDat): SaxesParser<{ xmlns: false }> {
    const parser = new SaxesParser<{ xmlns: false }>({ xmlns: false });
    let depth = 0;
    let game = '';
    let inHeader = false;
    let headerName: string | null = null;
    let hasHeaderName = false;
    parser.on('error', (error) => {
      throw new Error(`Incomplete or malformed Logiqx XML DAT: ${error.message}`);
    });
    parser.on('doctype', () => {
      throw new Error('DTD and entity declarations are unsupported.');
    });
    parser.on('xmldecl', ({ encoding }) => {
      if (encoding && encoding.toLowerCase() !== 'utf-8') {
        throw new Error('DAT must use UTF-8 encoding.');
      }
    });
    parser.on('opentag', ({ name, attributes }) => {
      depth++;
      const tag = name.toLowerCase();
      if (depth === 1 && tag !== 'datafile') {
        throw new Error('Expected Logiqx XML DAT (<datafile>).');
      }
      if (depth > 64) {
        throw new Error('DAT XML nesting limit exceeded.');
      }
      if (depth === 2) {
        inHeader = tag === 'header';
        game = tag === 'game' || tag === 'machine' ? normalizeAttributes(attributes).name || '' : '';
      } else if (depth === 3 && inHeader && tag === 'name' && !hasHeaderName) {
        headerName = '';
      } else if (depth === 3 && game && tag === 'rom') {
        const entry = this.parseRom(game, normalizeAttributes(attributes));
        if (entry) {
          catalogue.entries.push(entry);
        }
      }
    });
    const collectHeader = (text: string): void => {
      if (headerName !== null) {
        headerName += text;
      }
    };
    parser.on('text', collectHeader);
    parser.on('cdata', collectHeader);
    parser.on('closetag', () => {
      if (depth === 3 && headerName !== null) {
        const name = headerName.trim().slice(0, 250);
        if (name) {
          catalogue.name = name;
        }
        headerName = null;
        hasHeaderName = true;
      }
      if (depth === 2) {
        game = '';
        inHeader = false;
      }
      depth--;
    });
    return parser;
  }

  private finish(catalogue: ParsedDat): ParsedDat {
    if (!catalogue.entries.length) {
      throw new Error('No supported ROM hashes found in DAT.');
    }
    return catalogue;
  }

  private parseRom(game: string, fields: Record<string, string>): DatEntry | null {
    const size = Number(fields.size);
    if (!fields.name || !isValidSize(fields.size, size)) {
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

function assertDatSize(size: number): void {
  if (size > MAX_DAT_BYTES) {
    throw new Error('DAT exceeds 64 MiB import limit.');
  }
}

function isValidSize(raw: string | undefined, size: number): boolean {
  return /^[0-9]+$/.test(raw ?? '') && Number.isSafeInteger(size) && size >= 0;
}

function readDigest(value: string | undefined, length: number): string | null {
  return value && new RegExp(`^[0-9a-f]{${length}}$`, 'i').test(value) ? value.toLowerCase() : null;
}

function normalizeAttributes(attributes: Record<string, string>): Record<string, string> {
  const fields: Record<string, string> = Object.create(null);
  for (const [name, value] of Object.entries(attributes)) {
    fields[name.toLowerCase()] = value;
  }
  return fields;
}
