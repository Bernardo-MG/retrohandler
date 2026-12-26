import { DOMImplementation, DOMParser, XMLSerializer, type Document, type Element } from '@xmldom/xmldom';
import { SaxesParser } from 'saxes';
import { sanitizeXmlText } from '../xml/xml-text';
import { formatReleaseDate } from './gamelist-date';
import type { GameListEntry } from './gamelist-entry';

/** A validated gamelist, with original bytes retained for unchanged exports. */
export class GameListDocument {

  public get records(): readonly Element[] {
    return Array.from(this.document.documentElement!.children);
  }

  private constructor(
    private readonly document: Document,
    private readonly source: string
  ) {}

  // Public methods

  /** A merge must not mutate either input document. */
  public copy(): Document {
    return GameListDocument.parseDocument(this.source);
  }

  public static fromEntries(entries: readonly GameListEntry[]): GameListDocument {
    const document = new DOMImplementation().createDocument(null, 'gameList', null);
    const root = document.documentElement!;
    for (const entry of entries) {
      root.appendChild(document.createTextNode('\n  '));
      root.appendChild(this.createRecord(document, entry));
    }
    root.appendChild(document.createTextNode(entries.length ? '\n' : '\n\n'));
    const xml = new XMLSerializer().serializeToString(document);
    return new GameListDocument(document, '<?xml version="1.0" encoding="UTF-8"?>\n' + xml + '\n');
  }

  public static parse(xml: string): GameListDocument {
    this.validate(xml);
    const document = this.parseDocument(xml);
    const result = new GameListDocument(document, xml);
    for (const record of result.records) {
      const paths = Array.from(record.children).filter((field) => field.tagName === 'path');
      if (paths.length !== 1 || !paths[0].textContent?.trim()) {
        this.invalid();
      }
    }
    return result;
  }

  public toXml(): string {
    return this.source;
  }

  // Private methods

  private static createRecord(document: Document, game: GameListEntry): Element {
    const element = document.createElement(game.kind ?? 'game');
    const fields: Array<[string, string | null | undefined]> = [
      ['path', game.path],
      ['name', game.name],
      ['desc', game.description],
      ['image', game.image],
      ['marquee', game.marquee],
      ['players', game.players],
      ['releasedate', formatReleaseDate(game.released || '')],
      ['developer', game.developer],
      ['publisher', game.publisher],
      ['genre', game.genre]
    ];
    for (const [name, value] of fields) {
      if (value?.trim()) {
        const field = document.createElement(name);
        field.textContent = sanitizeXmlText(value);
        element.appendChild(document.createTextNode('\n    '));
        element.appendChild(field);
      }
    }
    element.appendChild(document.createTextNode('\n  '));
    return element;
  }

  private static invalid(): never {
    throw new Error('Malformed or unsupported gamelist XML.');
  }

  private static parseDocument(xml: string): Document {
    try {
      return new DOMParser({
        onError: (level) => {
          if (level !== 'warning') {
            this.invalid();
          }
        }
      }).parseFromString(xml.replace(/^\ufeff/, ''), 'application/xml');
    } catch {
      return this.invalid();
    }
  }

  /** Saxes checks XML syntax; this only enforces the supported gamelist schema. */
  private static validate(xml: string): void {
    const parser = new SaxesParser({ xmlns: false });
    let depth = 0;
    const namePattern = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
    parser.on('error', () => this.invalid());
    parser.on('doctype', () => this.invalid());
    parser.on('processinginstruction', () => this.invalid());
    parser.on('xmldecl', ({ version, encoding }) => {
      if (version !== '1.0' || (encoding && encoding.toLowerCase() !== 'utf-8')) {
        this.invalid();
      }
    });
    parser.on('opentag', ({ name, attributes }) => {
      depth++;
      if (
        depth > 3 ||
        (depth === 1 && name !== 'gameList') ||
        (depth === 2 && name !== 'game' && name !== 'folder') ||
        !namePattern.test(name) ||
        Object.keys(attributes).some((attribute) => attribute === 'xmlns' || !namePattern.test(attribute))
      ) {
        this.invalid();
      }
    });
    parser.on('closetag', () => depth--);
    parser.on('text', (value) => {
      if (depth < 3 && /[^ \t\r\n]/.test(value)) {
        this.invalid();
      }
    });
    parser.on('cdata', () => {
      if (depth !== 3) {
        this.invalid();
      }
    });
    parser.write(xml).close();
  }

}
