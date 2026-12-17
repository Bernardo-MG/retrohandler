import type { CollectionDesktopApi } from '../desktop-api';
declare global {
  interface Window {
    retrohandler: CollectionDesktopApi;
  }
}
export {};
