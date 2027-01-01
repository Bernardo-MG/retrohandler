import type { ReferenceCatalogues } from '../model/reference-catalogues';
import type { DatGameComparisonInput } from '../model/dat-definition';
import { RomMetadata } from '../model/rom-metadata';
import { normalizeDatMetadata } from '../model/dat-catalogue';
import { METADATA_FIELDS, type MetadataPatch } from './metadata-update-data';

const REGION_ALIASES: Readonly<Record<string, string>> = {
  'united states': 'US',
  'united states of america': 'US',
  'united kingdom': 'GB',
  'great britain': 'GB',
  'south korea': 'KR',
  'republic of korea': 'KR',
  japan: 'JP',
  europe: 'EU',
  world: 'WORLD',
  uk: 'GB'
};

function allCodes(
  tokens: readonly string[],
  resolve: (value: string) => string | undefined
): string[] | undefined {
  const codes = tokens.map(resolve);
  return codes.length && codes.every((code): code is string => code !== undefined)
    ? [...new Set(codes)].sort()
    : undefined;
}

function regionCodes(value: string, catalogues: ReferenceCatalogues, explicit = false): string[] | undefined {
  const resolve = (token: string): string | undefined => {
    // A two-letter mixed/lowercase tag is a language, not a country (Uk vs UK, Eu vs EU).
    if (!explicit && /^[a-z]{2}$/i.test(token) && token !== token.toUpperCase()) {
      return undefined;
    }
    const alias = REGION_ALIASES[token.toLowerCase()];
    return catalogues.regions.find(
      ({ code, name }) =>
        code === alias ||
        name.toLowerCase() === token.toLowerCase() ||
        code === (explicit ? token.toUpperCase() : token)
    )?.code;
  };
  const whole = resolve(value.trim());
  if (whole) {
    return [whole];
  }
  // TOSEC country codes are uppercase and separated by hyphens.
  const tokens = value
    .split(/\s*[,;/]\s*/)
    .flatMap((token) =>
      /^(?:[A-Z]{2}-)+[A-Z]{2}$/.test(token) || (explicit && /^(?:[a-z]{2}-)+[a-z]{2}$/i.test(token))
        ? token.split('-')
        : [token]
    );
  return allCodes(tokens, resolve);
}

function languageCodes(
  value: string,
  catalogues: ReferenceCatalogues,
  explicit = false
): string[] | undefined {
  const resolve = (token: string): string | undefined => {
    if (explicit) {
      const named = catalogues.languages.find(({ name }) => name.toLowerCase() === token.toLowerCase());
      if (named) {
        return named.code;
      }
    }
    // No-Intro/Redump use En,Fr,...; TOSEC uses en-fr-... . Keep country codes distinct.
    if (!explicit && !/^[A-Z]?[a-z][a-z]?(?:-[A-Za-z0-9]+)*$/.test(token)) {
      return undefined;
    }
    const match = /^([a-z]{2})(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.exec(token);
    if (!match) {
      return undefined;
    }
    return catalogues.languages.find(({ code }) => code === match[1].toLowerCase())?.code;
  };
  const tokens = value.split(/\s*[,;/]\s*/).flatMap((token) => {
    // A lower-case hyphen list is TOSEC's language list. Do not silently drop unknown members.
    if (/^(?:[a-z]{2}-)+[a-z]{2}$/.test(token)) {
      return token.split('-');
    }
    return [token];
  });
  return allCodes(tokens, resolve);
}

function date(value: string): string | undefined {
  // TOSEC uses xxxx or unknown components for incomplete dates. Keep only verified precision.
  const normalized = value.replace(/-xx(?:-xx)?$/i, '');
  return RomMetadata.isReleaseDate(normalized) ? normalized : undefined;
}

function version(value: string): string | undefined {
  return /^(?:v(?:er(?:sion)?)?\s*\d[\w.+-]*|rev(?:ision)?\s+[\w.+-]+)$/i.test(value) ? value : undefined;
}

/** Parse suffix tags rather than treating every parenthesized word in a title as metadata. */
export function metadataFromDatName(
  name: string,
  catalogues: ReferenceCatalogues,
  datName = ''
): MetadataPatch {
  name = name.trim();
  // DAT names are untrusted; do not repeatedly traverse an arbitrarily large suffix.
  if (name.length > 8192) {
    return {};
  }
  let title = name;
  const tags: { value: string; start: number; square: boolean }[] = [];
  while (true) {
    const match = /\s*(?:\(([^()]*)\)|\[([^[\]]*)\])$/.exec(title);
    if (!match) {
      break;
    }
    tags.unshift({
      value: (match[1] ?? match[2]).trim(),
      start: match.index,
      square: match[2] !== undefined
    });
    title = title.slice(0, match.index).trimEnd();
  }
  const patch: MetadataPatch = { title: name.trim() };
  let first = -1;
  // TOSEC's date/publisher positions are identifiable by the catalogue name or adjacent tags.
  // A standalone year in an unrelated title is not sufficient evidence for either field.
  const dateIndex = tags.findIndex(
    ({ value, square }, index) =>
      !square &&
      /^(?:\d{4}|xxxx)(?:-(?:\d{2}|xx)){0,2}$/i.test(value) &&
      (/\bTOSEC\b/i.test(datName) ||
        (tags[index + 1] !== undefined && !tags[index + 1].square && name[tags[index + 1].start] === '('))
  );
  if (dateIndex >= 0) {
    first = dateIndex;
    const releaseDate = date(tags[dateIndex].value);
    if (releaseDate) {
      patch.releaseDate = releaseDate;
    }
    const publisher = tags[dateIndex + 1];
    if (
      publisher?.value &&
      !publisher.square &&
      !/^(?:-|unknown|none|\?)$/i.test(publisher.value) &&
      !regionCodes(publisher.value, catalogues) &&
      !languageCodes(publisher.value, catalogues) &&
      !version(publisher.value) &&
      !/^(?:M\d+|beta|demo|proto(?:type)?|unl(?:icensed)?|alt|sample|PD|public domain|freeware|shareware)\b/i.test(
        publisher.value
      )
    ) {
      patch.publishers = [publisher.value];
    }
  }
  const regions = new Set<string>();
  const languages = new Set<string>();
  const versions = new Set<string>();
  tags.forEach((tag, index) => {
    if (tag.square || (dateIndex >= 0 && index === dateIndex + 1 && patch.publishers)) {
      return;
    }
    const region = regionCodes(tag.value, catalogues);
    const language = region ? undefined : languageCodes(tag.value, catalogues);
    const revision = version(tag.value);
    if (
      region ||
      language ||
      revision ||
      /^(?:M\d+|beta\b|demo\b|proto(?:type)?\b|unlicensed\b)/i.test(tag.value)
    ) {
      first = first < 0 ? index : Math.min(first, index);
    }
    region?.forEach((code) => regions.add(code));
    language?.forEach((code) => languages.add(code));
    if (revision) {
      versions.add(revision);
    }
  });
  if (first >= 0) {
    patch.title = name.slice(0, tags[first].start).trim() || name.trim();
  }
  // TOSEC places a version immediately before the date, outside parentheses.
  if (dateIndex >= 0 && patch.title) {
    const suffix = /\s+(v(?:er(?:sion)?)?\s*\d[\w.+-]*)$/i.exec(patch.title);
    if (suffix) {
      versions.add(suffix[1]);
      patch.title = patch.title.slice(0, suffix.index);
    }
  }
  if (regions.size) {
    patch.regions = [...regions].sort();
  }
  if (languages.size) {
    patch.languages = [...languages].sort();
  }
  if (versions.size === 1) {
    patch.version = [...versions][0];
  }
  return patch;
}

/** Explicit fields override naming conventions only if their values can be represented in the existing model. */
export function metadataFromDatGame(
  game: Pick<DatGameComparisonInput, 'name' | 'metadata'> & Partial<Pick<DatGameComparisonInput, 'datName'>>,
  catalogues: ReferenceCatalogues
): MetadataPatch {
  const patch = metadataFromDatName(game.name, catalogues, game.datName);
  const fields = normalizeDatMetadata(game.metadata);
  if (fields.title) {
    patch.title = fields.title;
  } else if (fields.description) {
    patch.title = metadataFromDatName(fields.description, catalogues, game.datName).title;
  }
  if (fields.version) {
    patch.version = fields.version;
  }
  if (fields.synopsis) {
    patch.description = fields.synopsis;
  }
  const releaseDate = date(fields.releasedate ?? '') ?? date(fields.year ?? '');
  if (releaseDate) {
    patch.releaseDate = releaseDate;
  }
  if (fields.publisher) {
    patch.publishers = [fields.publisher];
  }
  if (fields.developer) {
    patch.developers = [fields.developer];
  }
  const regions = fields.region && regionCodes(fields.region, catalogues, true);
  const languages = fields.language && languageCodes(fields.language, catalogues, true);
  if (regions) {
    patch.regions = regions;
  }
  if (languages) {
    patch.languages = languages;
  }
  const genres =
    fields.genre &&
    allCodes(
      fields.genre.split(/\s*[,;/]\s*/),
      (token) =>
        catalogues.genres.find(
          ({ code, name }) => code === token || name.toLowerCase() === token.toLowerCase()
        )?.code
    );
  if (genres) {
    patch.genres = genres;
  }
  if (/^\d+$/.test(fields.players ?? '') && RomMetadata.isMaxPlayers(Number(fields.players))) {
    patch.maxPlayers = Number(fields.players);
  }
  return patch;
}

/** Every verified candidate must supply the same value; missing or conflicting evidence is not a consensus. */
export function agreedDatMetadata(
  games: readonly (Pick<DatGameComparisonInput, 'name' | 'metadata'> &
    Partial<Pick<DatGameComparisonInput, 'datName'>>)[],
  catalogues: ReferenceCatalogues
): MetadataPatch {
  const candidates = games.map((game) => metadataFromDatGame(game, catalogues));
  const first = candidates[0];
  if (!first) {
    return {};
  }
  return Object.fromEntries(
    METADATA_FIELDS.flatMap((field) => {
      const value = first[field];
      return value !== undefined &&
        candidates.every((candidate) => JSON.stringify(candidate[field]) === JSON.stringify(value))
        ? [[field, value]]
        : [];
    })
  );
}
