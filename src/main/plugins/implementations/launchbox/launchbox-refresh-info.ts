/** HTTP validators for the exact archive URL represented by the published catalogue. */
export interface LaunchBoxValidator {
  url: string;
  etag: string | null;
  lastModified: string | null;
}

export interface LaunchBoxRefreshInfo {
  count: number;
  validator: LaunchBoxValidator | null;
}
