// Recognize conventional unlabelled region tags without treating arbitrary subtitles as regions.
const REGIONS = [
  'USA',
  'Europe',
  'Japan',
  'World',
  'Asia',
  'Australia',
  'Canada',
  'Brazil',
  'China',
  'Korea',
  'Taiwan',
  'Hong Kong',
  'UK',
  'France',
  'Germany',
  'Spain',
  'Italy',
  'Netherlands',
  'Sweden',
  'Russia',
  'Argentina',
  'Mexico',
  'India',
  'Scandinavia'
];
const REVISION = /^(?:Rev(?:ision)?\s+|Ver(?:sion)?\s+|v(?=\d))[^()[\]]+$/i;

function regionName(value: string): string | undefined {
  const key = value.trim().toLowerCase();
  switch (key) {
    case 'us':
      return 'USA';
    case 'eu':
      return 'Europe';
    case 'jp':
      return 'Japan';
    default:
      return REGIONS.find((region) => region.toLowerCase() === key);
  }
}

export function romTitleTags(value: string) {
  let title = value.trim().replace(/\s*\[!\]$/, '');
  let region: string | undefined;
  let revision: string | undefined;
  let tag = /\s*\(([^()]*)\)$/.exec(title);
  while (tag) {
    const value = tag[1].trim();
    const explicit = /^region\s*[:=]\s*(.+)$/i.exec(value)?.[1].trim();
    const regions = value.split(',').map(regionName);
    if (explicit) {
      region ??= explicit
        .split(',')
        .map((part) => regionName(part) ?? part.trim())
        .join(', ');
    } else if (regions.every((part) => part !== undefined)) {
      region ??= regions.join(', ');
    } else if (REVISION.test(value)) {
      revision ??= value;
    } else {
      break;
    }
    title = title.slice(0, tag.index).trim();
    tag = /\s*\(([^()]*)\)$/.exec(title);
  }
  return { title, region, revision };
}
