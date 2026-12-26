import path from 'node:path';
import type { CoverLookup } from '../../../../contracts/plugins/artwork';
import { detectRomRegion } from '../../../../domain/services/rom-region';
import { RomFormats } from '../../../rom/rom-formats';
import { createDefaultSystemCatalogue } from '../../../systems';

const TRAILING_TAGS = /(?:\s*[([][^)\]]+[)\]])+$/g;
const MAX_MATCHES = 32;

type TitleMatch = { filename: string; score: number };

/** Deterministic title matching; no network, artwork or catalogue state. */
export class LibretroTitleMatcher {

  constructor(private readonly formats = new RomFormats(createDefaultSystemCatalogue)) {}

  // Public methods

  public filename(query: CoverLookup): string | null {
    const title = query.title.trim();
    if (!title) {
      return null;
    }
    const tags = [query.region, query.revision]
      .map((tag) => tag?.trim())
      .filter(Boolean)
      .map((tag) => ` (${tag})`)
      .join('');
    const filename = `${title}${tags}`
      .replace(/[&*/<>:|?"\\%]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    return filename.length <= 216 && !/[\x00-\x1f]/.test(filename) ? `${filename}.png` : null;
  }

  public match(files: readonly string[], title: string, region?: string): string[] {
    const needle = this.normalizedTitle(title);
    if (needle.length < 2) {
      return [];
    }
    const wantedRegions = this.normalizedRegions(region);
    const matches: TitleMatch[] = [];
    for (const filename of files) {
      const score = this.scoreTitle(filename, needle, wantedRegions);
      if (score !== null) {
        matches.push({ filename, score });
      }
    }
    return matches
      .sort((first, second) => second.score - first.score || first.filename.localeCompare(second.filename))
      .slice(0, MAX_MATCHES)
      .map((match) => match.filename);
  }

  // Private methods

  private normalizedRegions(region?: string): string[] {
    return (region ?? '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
      .map((value) => {
        switch (value) {
          case 'eu':
            return 'europe';
          case 'us':
            return 'usa';
          case 'jp':
            return 'japan';
          default:
            return value;
        }
      });
  }

  private normalizedTitle(title: string): string {
    return this.romTitle(title)
      .replace(TRAILING_TAGS, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  private romTitle(input: string): string {
    const filename = path.win32.basename(input);
    const extension = path.extname(filename);
    return (this.formats.isScannableRom(extension) ? filename.slice(0, -extension.length) : filename).trim();
  }

  private scoreTitle(filename: string, needle: string, wantedRegions: readonly string[]): number | null {
    const title = filename.slice(0, -4);
    const base = this.normalizedTitle(title);
    const score = this.titleScore(base, needle);
    if (score === null) {
      return null;
    }
    const regions = this.normalizedRegions(detectRomRegion(title));
    return score + (wantedRegions.some((region) => regions.includes(region)) ? 20 : 0);
  }

  private titleScore(base: string, needle: string): number | null {
    // Do not match Alien 3 against Alien 3D, Alien 2 or a different game series.
    if (base === needle) {
      return 100;
    }
    if (base.startsWith(`${needle} `)) {
      return 60;
    }
    if (needle.length >= 4 && base.includes(` ${needle} `)) {
      return 30;
    }
    return null;
  }

}
