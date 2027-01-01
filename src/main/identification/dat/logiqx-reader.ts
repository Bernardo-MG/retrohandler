import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { SaxesParser } from 'saxes';
import { RegularFileIdentity } from '../../components/filesystem/regular-file-identity';
import { throwIfCancelled } from '../../components/cancellation';
import { DAT_METADATA_TAGS } from '../../../domain/model/dat-catalogue';

const MAX_DAT_BYTES = 64 * 1024 * 1024;
const CHUNK_BYTES = 64 * 1024;

type Attributes = Readonly<Record<string, string>>;
type EntryReader = (kind: 'rom' | 'disk', fields: Attributes) => void;

export interface DatVisitor {
  name(value: string): void;
  game(fields: Attributes): { entry: EntryReader; metadata(tag: string, value: string): void };
}

/** Bounded Logiqx traversal shared by DAT consumers; never fetches a DTD or expands custom entities. */
export class LogiqxReader {

  // Public methods

  public parse(xml: string, visitor: DatVisitor): void {
    this.assertSize(Buffer.byteLength(xml, 'utf8'));
    this.createParser(visitor).write(xml).close();
  }

  public async read(filename: string, visitor: DatVisitor, signal?: AbortSignal): Promise<void> {
    throwIfCancelled(signal);
    const identity = await RegularFileIdentity.observe(filename, 'DAT changed during reading.');
    this.assertSize(identity.stats.size);
    const handle = await open(identity.filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const opened = await handle.stat();
      if (!RegularFileIdentity.sameVersion(identity.stats, opened)) {
        throw new Error('DAT changed during reading.');
      }
      const parser = this.createParser(visitor);
      const decoder = new TextDecoder('utf-8', { fatal: true });
      const buffer = Buffer.alloc(CHUNK_BYTES);
      let received = 0;
      while (true) {
        throwIfCancelled(signal);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
        if (!bytesRead) {
          break;
        }
        received += bytesRead;
        this.assertSize(received);
        parser.write(decoder.decode(buffer.subarray(0, bytesRead), { stream: true }));
      }
      parser.write(decoder.decode()).close();
      if (received !== opened.size || !RegularFileIdentity.sameVersion(opened, await handle.stat())) {
        throw new Error('DAT changed during reading.');
      }
      await identity.assertUnchanged('DAT changed during reading.');
      throwIfCancelled(signal);
    } finally {
      await handle.close();
    }
  }

  // Private methods

  private assertSize(size: number): void {
    if (size > MAX_DAT_BYTES) {
      throw new Error('DAT exceeds 64 MiB import limit.');
    }
  }

  private attributes(attributes: Record<string, string>): Attributes {
    const fields: Record<string, string> = Object.create(null);
    for (const [name, value] of Object.entries(attributes)) {
      fields[name.toLowerCase()] = value;
    }
    return fields;
  }

  private createParser(visitor: DatVisitor): SaxesParser<{ xmlns: false }> {
    const parser = new SaxesParser<{ xmlns: false }>({ xmlns: false });
    let depth = 0;
    let game: ReturnType<DatVisitor['game']> | null = null;
    let metadata: { tag: string; value: string; valid: boolean } | null = null;
    let inHeader = false;
    let headerName: string | null = null;
    let hasHeaderName = false;
    parser.on('error', (error) => {
      throw new Error(`Incomplete or malformed Logiqx XML DAT: ${error.message}`);
    });
    parser.on('doctype', (declaration) => {
      // Standard Logiqx files declare an external DTD. Saxes does not resolve it.
      // Internal subsets, custom entities and other declarations remain disallowed.
      if (
        declaration.includes('[') ||
        declaration.includes(']') ||
        !/^datafile\s+(?:SYSTEM\s+(?:"[^"<>]+"|'[^'<>]+')|PUBLIC\s+(?:"[^"<>]+"|'[^'<>]+')\s+(?:"[^"<>]+"|'[^'<>]+'))$/.test(
          declaration.trim()
        )
      ) {
        throw new Error('DTD internal subsets and entity declarations are unsupported.');
      }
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
        game = tag === 'game' || tag === 'machine' ? visitor.game(this.attributes(attributes)) : null;
      } else if (depth === 3 && inHeader && tag === 'name' && !hasHeaderName) {
        headerName = '';
      } else if (depth === 3 && game && (tag === 'rom' || tag === 'disk')) {
        game.entry(tag, this.attributes(attributes));
      } else if (depth === 3 && game && DAT_METADATA_TAGS.some((field) => field === tag)) {
        metadata = { tag, value: '', valid: true };
      } else if (metadata && depth > 3) {
        metadata.valid = false;
      }
    });
    const collectText = (text: string): void => {
      if (headerName !== null) {
        headerName += text;
      }
      if (metadata?.valid) {
        if (metadata.value.length + text.length <= 8192) {
          metadata.value += text;
        } else {
          metadata.valid = false;
        }
      }
    };
    parser.on('text', collectText);
    parser.on('cdata', collectText);
    parser.on('closetag', () => {
      if (depth === 3 && headerName !== null) {
        const name = headerName.trim().slice(0, 250);
        if (name) {
          visitor.name(name);
        }
        headerName = null;
        hasHeaderName = true;
      }
      if (depth === 3 && metadata) {
        if (metadata.valid) {
          game?.metadata(metadata.tag, metadata.value);
        }
        metadata = null;
      }
      if (depth === 2) {
        game = null;
        inHeader = false;
      }
      depth--;
    });
    return parser;
  }

}
