export interface ScanWarning {
  relativePath: string;
  message: string;
}
export interface ScanProgress {
  phase?: 'registering';
  filesVisited: number;
  romsFound: number;
  directoriesVisited: number;
  ignored: number;
  warnings: number;
  currentPath: string;
}
