import { createDefaultSystemCatalogue, SystemResolver } from '../systems';

const defaultResolver = new SystemResolver(createDefaultSystemCatalogue());

/** Infer the platform from a uniquely configured file extension; this is not ROM identification. */
export function inferPlatform(relativePath: string, resolver = defaultResolver): string {
  return resolver.resolve(relativePath)?.name ?? 'Needs identification';
}
