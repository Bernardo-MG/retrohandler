export interface ScanWarning {
  relativePath: string;
  message: string;
}
export interface ScanProgress {
  filesVisited: number;
  romsFound: number;
  directoriesVisited: number;
  ignored: number;
  warnings: number;
  currentPath: string;
}
