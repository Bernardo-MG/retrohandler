import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

const MAX_INDEX_ITEMS = 80000;

export class LibretroIndexParser {
  /** Accept filename entries only, never paths or encoded separators. */
  private isBoxartName(value: string): boolean {
    return value.toLowerCase().endsWith('.png') && value.length <= 220 && isSafeUrlPathSegment(value);
  }

  /** Collect bounded, unique filenames from the raw or URI-encoded catalogue. */
  public collectBoxartNames(values: Iterable<string>, encoded = false): string[] {
    const names = new Set<string>();
    for (let value of values) {
      if (encoded) {
        try {
          value = decodeURIComponent(value);
        } catch {
          continue;
        }
      }
      if (this.isBoxartName(value)) {
        names.add(value);
        if (names.size === MAX_INDEX_ITEMS) {
          break;
        }
      }
    }
    return [...names];
  }

  public parse(data: string): string[] {
    return this.collectBoxartNames(this.indexNames(data), true);
  }

  private *indexNames(data: string): Generator<string> {
    if (/<(?:html|a)\b/i.test(data)) {
      for (const match of data.matchAll(/href\s*=\s*["']([^"']+\.png)["']/gi)) {
        yield match[1].replace(/&amp;/g, '&');
      }
    } else {
      for (const line of data.split(/\r?\n/)) {
        yield line.trim();
      }
    }
  }
}
