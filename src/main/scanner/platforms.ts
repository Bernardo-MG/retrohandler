import { createDefaultSystemCatalogue, SystemResolver } from '../systems';

const defaultResolver = new SystemResolver(createDefaultSystemCatalogue());

/** Infer the platform from ancestor aliases before file extensions; this is not ROM identification. */
export function inferPlatform(relativePath: string, resolver = defaultResolver): string {
  return resolver.resolve(relativePath)?.name ?? 'Needs identification';
}
