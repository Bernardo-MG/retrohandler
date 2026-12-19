/** Null is the only persisted representation of unknown optional text. */
export function optionalMetadataText(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new Error('Invalid metadata text.');
  }
  return value.trim() || null;
}

/** Validate calendar dates without silently converting an invalid day or losing precision. */
export function isReleaseDate(value: string): boolean {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  if (year === 0) {
    return false;
  }
  if (match[2] === undefined) {
    return true;
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return false;
  }
  if (match[3] === undefined) {
    return true;
  }
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const day = Number(match[3]);
  return day >= 1 && day <= days[month - 1];
}

export function isMaxPlayers(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Compare normalized Unicode spellings, keeping the display name of the first occurrence. */
export function companyName(value: string): string {
  const name = optionalMetadataText(value)?.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (!name) {
    throw new Error('Company name must not be empty.');
  }
  return name;
}

export function companyKey(name: string): string {
  return companyName(name).toLowerCase().normalize('NFKC');
}
