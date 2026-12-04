import { XMLSerializer, type Element } from '@xmldom/xmldom';
import type { GameListDocument } from './gamelist-document';
import { GameListRecordIndex } from './gamelist-record-index';

type FieldMergeContext = {
  normalizedPath: string;
  incoming: Element;
  existing: readonly Element[];
};

type GameListMergeOptions = {
  shouldPreserveField?: (context: FieldMergeContext) => boolean;
};

/** Merge exported metadata while preserving unrelated XML nodes. */
export class GameListMerger {
  constructor(private readonly resolvePath: (value: string) => string | null) {}

  public merge(
    existing: GameListDocument,
    generated: GameListDocument,
    options: GameListMergeOptions = {}
  ): string {
    const document = existing.copy();
    const root = document.documentElement!;
    const index = new GameListRecordIndex(Array.from(root.children), this.resolvePath);
    let changed = false;
    for (const record of generated.records) {
      const normalizedPath = this.resolvePath(GameListRecordIndex.pathOf(record));
      if (normalizedPath === null) {
        throw new Error('Malformed or unsupported gamelist XML.');
      }
      const match = index.find(normalizedPath);
      if (!match) {
        root.appendChild(document.createTextNode('\n  '));
        root.appendChild(document.importNode(record, true));
        root.appendChild(document.createTextNode('\n'));
        changed = true;
      } else if (this.mergeFields(match.record, record, normalizedPath, options)) {
        changed = true;
      }
    }
    if (!changed) return existing.toXml();
    const xml = new XMLSerializer().serializeToString(document);
    return existing.toXml().startsWith('\ufeff') && !xml.startsWith('\ufeff') ? '\ufeff' + xml : xml;
  }

  private mergeFields(
    record: Element,
    incoming: Element,
    normalizedPath: string,
    options: GameListMergeOptions
  ): boolean {
    let changed = false;
    for (const field of Array.from(incoming.children)) {
      if (field.tagName === 'path') continue;
      const matches = Array.from(record.children).filter((old) => old.tagName === field.tagName);
      if (options.shouldPreserveField?.({ normalizedPath, incoming: field, existing: matches })) continue;
      if (matches.length > 1) {
        throw new Error(`Ambiguous metadata field ${field.tagName} for ${normalizedPath}`);
      }
      const [old] = matches;
      if (!old) {
        record.appendChild(record.ownerDocument!.createTextNode('\n    '));
        record.appendChild(record.ownerDocument!.importNode(field, true));
        changed = true;
      } else if (old.textContent !== field.textContent) {
        old.textContent = field.textContent;
        changed = true;
      }
    }
    return changed;
  }
}
