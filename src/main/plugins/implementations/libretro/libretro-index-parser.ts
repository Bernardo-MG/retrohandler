import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

const MAX_INDEX_ITEMS = 80000;

/** Accept filename entries only, never paths or encoded separators. */
function isBoxartName(value: string): boolean {
  return value.toLowerCase().endsWith('.png') && value.length <= 220 && isSafeUrlPathSegment(value);
}

/** Collect bounded, unique filenames from the raw or URI-encoded catalogue. */
export function collectBoxartNames(values: Iterable<string>, encoded = false): string[] {
  const names = new Set<string>();
  for (let value of values) {
    if (encoded) {
      try {
        value = decodeURIComponent(value);
      } catch {
        continue;
      }
    }
    if (isBoxartName(value)) {
      names.add(value);
      if (names.size === MAX_INDEX_ITEMS) {
        break;
      }
    }
  }
  return [...names];
}

export function parseBoxartIndex(data: string): string[] {
  return collectBoxartNames(indexNames(data), true);
}

function* indexNames(data: string): Generator<string> {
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
