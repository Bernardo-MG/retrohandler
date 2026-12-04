import path from 'node:path';
import type { Element } from '@xmldom/xmldom';
import { portablePathKey } from '../filesystem/paths';

export type PathMatch = { normalizedPath: string; record: Element };

/** A per-merge index of existing records; refuse uncertain or ambiguous matches. */
export class GameListRecordIndex {
  private readonly recordsByPath = new Map<string, PathMatch[]>();
  private readonly unresolvedBasenames = new Set<string>();

  constructor(records: readonly Element[], resolvePath: (value: string) => string | null) {
    for (const record of records) {
      const reference = GameListRecordIndex.pathOf(record);
      const normalizedPath = resolvePath(reference);
      if (normalizedPath === null) {
        // Block a possible duplicate rather than guessing a nonstandard path.
        this.unresolvedBasenames.add(
          portablePathKey(path.posix.basename(reference.trim().replace(/\\/g, '/')))
        );
        continue;
      }
      const matches = this.recordsByPath.get(portablePathKey(normalizedPath)) ?? [];
      matches.push({ normalizedPath, record });
      this.recordsByPath.set(portablePathKey(normalizedPath), matches);
    }
  }

  public static pathOf(record: Element): string {
    return Array.from(record.children).find((field) => field.tagName === 'path')?.textContent ?? '';
  }

  public find(normalizedPath: string): PathMatch | undefined {
    if (this.unresolvedBasenames.has(portablePathKey(path.posix.basename(normalizedPath)))) {
      throw new Error(`Unmapped existing ROM path may conflict: ${normalizedPath}`);
    }
    const matches = this.recordsByPath.get(portablePathKey(normalizedPath)) ?? [];
    if (!matches.length) {
      return undefined;
    }
    const [match] = matches;
    if (matches.length !== 1 || match.normalizedPath !== normalizedPath || match.record.tagName !== 'game') {
      throw new Error(`Ambiguous existing ROM path: ${normalizedPath}`);
    }
    return match;
  }
}
