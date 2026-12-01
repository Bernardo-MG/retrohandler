export type GithubEntry = { path: string; type: string; sha?: unknown };

/** Reject incomplete Git tree responses and ignore invalid entries. */
export function parseGithubTree(text: string): GithubEntry[] {
  const data: unknown = JSON.parse(text);
  if (
    !data ||
    typeof data !== 'object' ||
    ('truncated' in data && data.truncated) ||
    !('tree' in data) ||
    !Array.isArray(data.tree)
  ) {
    throw new Error('GitHub tree is incomplete.');
  }
  return data.tree.filter(isGithubEntry);
}

function isGithubEntry(entry: unknown): entry is GithubEntry {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  const value = entry as Record<string, unknown>;
  return typeof value.path === 'string' && typeof value.type === 'string';
}
