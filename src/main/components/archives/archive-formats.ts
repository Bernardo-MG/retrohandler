import path from 'node:path';

export const ARCHIVE_EXTENSIONS = {
  zip: '.zip',
  rar: '.rar',
  sevenZip: '.7z'
} as const;

const recognizedExtensions = new Set<string>(Object.values(ARCHIVE_EXTENSIONS));

export function archiveExtension(filename: string): string {
  return path.extname(filename).toLowerCase();
}

/** Recognize a container extension, independently of configured reader capabilities. */
export function isArchiveExtension(extension: string): boolean {
  return recognizedExtensions.has(extension.toLowerCase());
}
