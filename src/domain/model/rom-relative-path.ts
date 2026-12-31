/** A launch path is relative to the registered ROM folder, including archive boundaries. */
export function romRelativePath(value: string): string {
  const normalized = value.replace(/\\/g, '/');
  if (
    /[\0\r\n]/.test(normalized) ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    throw new Error('Invalid ROM relative path.');
  }
  return normalized;
}
