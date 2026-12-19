/** Archive member identity is container-relative, never a host filesystem destination. */
export function archiveEntryPath(name: string): string {
  const normalized = name.replace(/\\/g, '/');
  if (
    /[\0\r\n]/.test(normalized) ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error(`Invalid archive member path: ${name}`);
  }
  return normalized;
}
