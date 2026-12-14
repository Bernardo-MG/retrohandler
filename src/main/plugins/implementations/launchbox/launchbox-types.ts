export interface LaunchBoxGame {
  id: number;
  title: string;
  platform: string;
  released: string;
  description: string;
  developer: string;
  publisher: string;
  genre: string;
}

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
