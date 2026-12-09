/** RetroPie system folders use a restricted lowercase identifier. */
export function isRetroPieFolder(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}
