import path from 'node:path';
import { XMLSerializer, type Element } from '@xmldom/xmldom';
import { portablePathKey } from '../filesystem/paths';
import type { GameListDocument } from './gamelist-document';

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

  // Public methods

  public merge(
    existing: GameListDocument,
    generated: GameListDocument,
    options: GameListMergeOptions = {}
  ): string {
    const document = existing.copy();
    const root = document.documentElement!;
    const { recordsByPath, unresolvedBasenames } = this.indexRecords(Array.from(root.children));
    let changed = false;
    for (const record of generated.records) {
      const normalizedPath = this.resolvePath(this.pathOf(record));
      if (normalizedPath === null) {
        throw new Error('Malformed or unsupported gamelist XML.');
      }
      if (unresolvedBasenames.has(portablePathKey(path.posix.basename(normalizedPath)))) {
        throw new Error(`Unmapped existing ROM path may conflict: ${normalizedPath}`);
      }
      const match = recordsByPath.get(portablePathKey(normalizedPath));
      if (
        match === null ||
        (match && (match.path !== normalizedPath || match.record.tagName !== record.tagName))
      ) {
        throw new Error(`Ambiguous existing ROM path: ${normalizedPath}`);
      }
      if (!match) {
        root.appendChild(document.createTextNode('\n  '));
        root.appendChild(document.importNode(record, true));
        root.appendChild(document.createTextNode('\n'));
        changed = true;
      } else if (this.mergeFields(match.record, record, normalizedPath, options)) {
        changed = true;
      }
    }
    if (!changed) {
      return existing.toXml();
    }
    const xml = new XMLSerializer().serializeToString(document);
    return existing.toXml().startsWith('\ufeff') && !xml.startsWith('\ufeff') ? '\ufeff' + xml : xml;
  }

  // Private methods

  /** Index only once per merge; null marks an ambiguous portable destination. */
  private indexRecords(records: readonly Element[]) {
    const recordsByPath = new Map<string, { path: string; record: Element } | null>();
    const unresolvedBasenames = new Set<string>();
    for (const record of records) {
      const reference = this.pathOf(record);
      const normalizedPath = this.resolvePath(reference);
      if (normalizedPath === null) {
        unresolvedBasenames.add(portablePathKey(path.posix.basename(reference.trim().replace(/\\/g, '/'))));
      } else {
        const key = portablePathKey(normalizedPath);
        recordsByPath.set(key, recordsByPath.has(key) ? null : { path: normalizedPath, record });
      }
    }
    return { recordsByPath, unresolvedBasenames };
  }

  private mergeFields(
    record: Element,
    incoming: Element,
    normalizedPath: string,
    options: GameListMergeOptions
  ): boolean {
    let changed = false;
    for (const field of Array.from(incoming.children)) {
      if (field.tagName !== 'path') {
        const matches = Array.from(record.children).filter((old) => old.tagName === field.tagName);
        if (!options.shouldPreserveField?.({ normalizedPath, incoming: field, existing: matches })) {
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
      }
    }
    return changed;
  }

  private pathOf(record: Element): string {
    return Array.from(record.children).find((field) => field.tagName === 'path')?.textContent ?? '';
  }

}
