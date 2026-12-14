export interface ZipEntry {
  start: number;
  compressed: number;
  size: number;
  crc: number;
  method: number;
}

export type DirectoryEntry = {
  name: string;
  flags: number;
  method: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
  zip64: boolean;
};
