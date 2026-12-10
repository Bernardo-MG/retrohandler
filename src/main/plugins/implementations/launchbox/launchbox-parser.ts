import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { SaxesParser } from 'saxes';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { LaunchBoxGame } from './launchbox-types';

export const MAX_LAUNCHBOX_XML_BYTES = 750 * 1024 * 1024;

const MAX_GAME_BYTES = 256 * 1024;
const MAX_TOKEN_LENGTH = 1024 * 1024;
const GAME_FIELDS = new Set([
  'databaseid',
  'id',
  'name',
  'title',
  'platform',
  'releasedate',
  'overview',
  'notes',
  'developer',
  'publisher',
  'genres',
  'genre'
]);

type GameRecord = {
  depth: number;
  fields: Map<string, string>;
  field: string | null;
  text: string;
  bytes: number;
  countedUntil: number;
};

/** Streams bounded catalogue XML, using an independent incremental parser for each file. */
export class LaunchBoxParser {
  private readonly parser = new SaxesParser<{ xmlns: false }>({ xmlns: false });
  private depth = 0;
  private record: GameRecord | null = null;
  private completed: LaunchBoxGame[] = [];
  private chunk = '';
  private offset = 0;
  private tail = '';
  private lastEventPosition = 0;

  constructor() {
    this.parser.on('error', (error) => {
      throw new Error(`Malformed or incomplete LaunchBox XML: ${error.message}`);
    });
    this.parser.on('doctype', () => {
      throw new Error('XML declarations with entities are not supported.');
    });
    this.parser.on('xmldecl', ({ encoding }) => {
      this.markProgress();
      if (encoding && encoding.toLowerCase() !== 'utf-8') {
        throw new Error('LaunchBox XML must use UTF-8 encoding.');
      }
    });
    this.parser.on('opentagstart', ({ name }) => this.startRecord(name));
    this.parser.on('opentag', ({ name }) => this.openTag(name));
    this.parser.on('closetag', () => this.closeTag());
    this.parser.on('text', (value) => this.collectText(value));
    this.parser.on('cdata', (value) => this.collectText(value));
    this.parser.on('comment', () => this.markProgress());
    this.parser.on('processinginstruction', () => this.markProgress());
  }

  /** Read a file using fresh parser state; concurrent imports never share a SAX parser. */
  public static async *read(file: string, signal: AbortSignal): AsyncGenerator<LaunchBoxGame> {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_LAUNCHBOX_XML_BYTES) {
      throw new Error('LaunchBox XML is too large or unavailable.');
    }
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
    const records = new LaunchBoxParser();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const stream = createReadStream(file, { highWaterMark: 64 * 1024, signal });
    // Also bound the raw stream in case the input file grows after stat().
    let totalBytes = 0;
    for await (const chunk of stream) {
      throwIfCancelled(signal, 'LaunchBox import cancelled.');
      totalBytes += chunk.length;
      if (totalBytes > MAX_LAUNCHBOX_XML_BYTES) {
        throw new Error('LaunchBox XML is too large or unavailable.');
      }
      yield* records.write(decoder.decode(chunk, { stream: true }));
    }
    yield* records.write(decoder.decode());
    records.finish();
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
  }

  public write(chunk: string): LaunchBoxGame[] {
    this.chunk = chunk;
    this.parser.write(chunk);
    const end = this.offset + chunk.length;
    this.countRecordBytes(end);
    // Saxes can retain an unfinished token across writes. Bound that state too.
    this.assertTokenSize(end);
    this.offset = end;
    this.tail = chunk.length >= 8 ? chunk.slice(-8) : (this.tail + chunk).slice(-8);
    this.chunk = '';
    const games = this.completed;
    this.completed = [];
    return games;
  }

  public finish(): void {
    this.parser.close();
  }

  private startRecord(name: string): void {
    this.markProgress();
    if (name !== 'Game' || this.record || this.depth > 1) {
      return;
    }
    // Saxes has recognized the opening tag. Its position allows the original
    // UTF-8 byte limit to be enforced even when the tag spans two chunks.
    const end = this.parser.position - this.offset;
    const start = end > 0 ? this.chunk.lastIndexOf('<', end - 1) : -1;
    const previousStart = this.tail.lastIndexOf('<');
    if (start < 0 && previousStart < 0) {
      throw new Error('Malformed LaunchBox XML record.');
    }
    this.record = {
      depth: this.depth + 1,
      fields: new Map(),
      field: null,
      text: '',
      bytes: start < 0 ? Buffer.byteLength(this.tail.slice(previousStart), 'utf8') : 0,
      countedUntil: this.offset + Math.max(start, 0)
    };
  }

  private openTag(name: string): void {
    this.markProgress();
    this.depth++;
    if (this.depth > 64) {
      throw new Error('LaunchBox XML nesting limit exceeded.');
    }
    const record = this.record;
    if (record && this.depth === record.depth + 1) {
      const field = name.toLowerCase();
      record.field = GAME_FIELDS.has(field) && !record.fields.has(field) ? field : null;
      record.text = '';
    }
  }

  private collectText(value: string): void {
    this.markProgress();
    if (this.record?.field) {
      this.record.text += value;
    }
  }

  private closeTag(): void {
    this.markProgress();
    const record = this.record;
    if (record && this.depth === record.depth + 1 && record.field) {
      record.fields.set(record.field, record.text.trim());
      record.field = null;
      record.text = '';
    } else if (record && this.depth === record.depth) {
      this.countRecordBytes(this.parser.position);
      const game = this.toGame(record.fields);
      if (game) {
        this.completed.push(game);
      }
      this.record = null;
    }
    this.depth--;
  }

  private countRecordBytes(end: number): void {
    const record = this.record;
    if (!record) {
      return;
    }
    const start = record.countedUntil - this.offset;
    record.bytes += Buffer.byteLength(this.chunk.slice(start, end - this.offset), 'utf8');
    record.countedUntil = end;
    if (record.bytes > MAX_GAME_BYTES) {
      throw new Error('Oversized XML record.');
    }
  }

  private markProgress(): void {
    const position = this.parser.position;
    this.assertTokenSize(position);
    this.lastEventPosition = position;
  }

  private assertTokenSize(position: number): void {
    if (position - this.lastEventPosition > MAX_TOKEN_LENGTH) {
      throw new Error('Oversized XML token.');
    }
  }

  private toGame(fields: ReadonlyMap<string, string>): LaunchBoxGame | null {
    const id = Number(fields.get('databaseid') || fields.get('id'));
    const title = fields.get('name') || fields.get('title');
    const platform = fields.get('platform');
    if (!Number.isSafeInteger(id) || id <= 0 || !title || !platform) {
      return null;
    }
    return {
      id,
      title: title.slice(0, 200),
      platform: platform.slice(0, 120),
      released: (fields.get('releasedate') || '').slice(0, 10),
      description: (fields.get('overview') || fields.get('notes') || '').slice(0, 4000),
      developer: (fields.get('developer') || '').slice(0, 200),
      publisher: (fields.get('publisher') || '').slice(0, 200),
      genre: (fields.get('genres') || fields.get('genre') || '').slice(0, 200)
    };
  }
}
