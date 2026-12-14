/** A nonempty name, never a path or a parent/current-directory reference. */
export function isFilenameSegment(value: string): boolean {
  return value.length > 0 && value !== '.' && value !== '..' && !/[/\\\0]/.test(value);
}

/** A single filename portable across Windows, Linux and common removable media. */
export function isPortableFilename(value: string): boolean {
  const basename = value.split('.')[0].trimEnd();
  return (
    isFilenameSegment(value) &&
    !/[<>:"|?*\x01-\x1f]/.test(value) &&
    !/[. ]$/.test(value) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)$/i.test(basename)
  );
}
