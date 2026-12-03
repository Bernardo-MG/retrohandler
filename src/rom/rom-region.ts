/** Infer a region label from conventional filename tags without a region vocabulary. */
export function detectRomRegion(filename: string): string | undefined {
  const basename = filename.split(/[\\/]/).at(-1) ?? '';
  const tags = Array.from(basename.matchAll(/\(([^()]*)\)|\[([^\[\]]*)\]/g), (match) =>
    (match[1] ?? match[2]).trim()
  );
  for (const tag of tags) {
    const explicit = /^region\s*[:=]\s*(.+)$/i.exec(tag)?.[1].trim();
    if (explicit) {
      return explicit;
    }
  }
  // Legacy catalogues may use (year)(publisher)(region), rather than (region)(revision).
  const candidates = /^\d{4}$/.test(tags[0] ?? '') && tags.length >= 3 ? tags.slice(2) : tags;
  // Unlabelled tags are heuristic: skip common non-region metadata, but never whitelist regions.
  return candidates.find(
    (tag) =>
      /\p{L}/u.test(tag) &&
      !/^(?:rev(?:ision)?|ver(?:sion)?|beta|proto(?:type)?|demo|sample|unlicensed|hack)\b/i.test(tag) &&
      !/^v\d/i.test(tag)
  );
}
