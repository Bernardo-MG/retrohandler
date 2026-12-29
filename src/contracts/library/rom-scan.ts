export interface ScanWarning {
  relativePath: string;
  message: string;
}
export interface ScanProgress {
  phase?: 'discovering' | 'preparing' | 'registering';
  inspected?: number;
  filesVisited: number;
  romsFound: number;
  directoriesVisited: number;
  ignored: number;
  warnings: number;
  currentPath: string;
}
