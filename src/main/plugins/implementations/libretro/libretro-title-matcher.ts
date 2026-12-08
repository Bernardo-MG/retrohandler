import path from 'node:path';
import { detectRomRegion } from '../../../../rom/rom-region';
import { RomFormats } from '../../../rom/rom-formats';
import { createDefaultSystemCatalogue } from '../../../systems';

const TRAILING_TAGS = /(?:\s*[([][^)\]]+[)\]])+$/g;
const REGION_TAGS =
  /(?:\s*[([](?:USA|Europe|Japan|World|Rev[^)\]]*|En[^)\]]*|Proto|Beta|USA, Europe|Europe, USA)[)\]])+$/gi;
const REGION_VARIANTS = ['USA', 'Europe', 'Japan', 'USA, Europe', 'World'];
const MAX_CANDIDATES = 24;
const MAX_MATCHES = 32;

type TitleMatch = { filename: string; score: number };
type TitleQuery = { title: string; region?: string };

/** Deterministic title matching; no network, artwork or catalogue state. */
export class LibretroTitleMatcher {
  constructor(private readonly formats = new RomFormats(createDefaultSystemCatalogue)) {}

  public candidates(names: readonly string[]): string[] {
    const candidates = new Set<string>();
    const baseNames = new Set<string>();
    for (const input of names) {
      const name = this.romTitle(input);
      this.addCandidate(candidates, name);
      if (candidates.size === MAX_CANDIDATES) {
        return [...candidates];
      }
      this.addBaseName(baseNames, name);
    }
    // Exact names always precede the common regional variants and bare title.
    for (const base of baseNames) {
      for (const region of REGION_VARIANTS) {
        this.addCandidate(candidates, `${base} (${region})`);
        if (candidates.size === MAX_CANDIDATES) {
          return [...candidates];
        }
      }
    }
    for (const base of baseNames) {
      this.addCandidate(candidates, base);
      if (candidates.size === MAX_CANDIDATES) {
        break;
      }
    }
    return [...candidates];
  }

  public match(files: readonly string[], query: TitleQuery): string[] {
    const needle = this.normalizedTitle(query.title);
    if (needle.length < 2) {
      return [];
    }
    const wantedRegions = this.normalizedRegions(query.region);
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

  private romTitle(input: string): string {
    const filename = path.win32.basename(input);
    const extension = path.extname(filename);
    return (this.formats.isScannableRom(extension) ? filename.slice(0, -extension.length) : filename).trim();
  }

  private addCandidate(candidates: Set<string>, title: string): void {
    const safe = title
      .replace(/[&*/<>:|?"\\]/g, '_')
      .replace(/\s+/g, ' ')
      .trim();
    if (safe && safe.length <= 160) {
      candidates.add(safe);
    }
  }

  private addBaseName(baseNames: Set<string>, name: string): void {
    const clean = name.replace(REGION_TAGS, '').trim();
    if (clean !== name || !/[([](?:USA|Europe|Japan|World)[)\]]/i.test(name)) {
      this.addCandidate(baseNames, clean);
    }
  }

  private normalizedTitle(title: string): string {
    return this.romTitle(title)
      .replace(TRAILING_TAGS, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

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
